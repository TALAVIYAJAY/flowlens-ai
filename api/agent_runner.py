"""Stateless multi-tool agent orchestrator powered by Gemini 3.5 Flash."""

from __future__ import annotations

import json
import os
import re
import time
from typing import Any

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from api.db import save_workflow_audit
from mcp_server.schemas import (
    BlueprintSuccess,
    ClassifyRisksInput,
    ClassifyRisksSuccess,
    DecomposeInput,
    DecomposeSuccess,
    RiskLevel,
    ToolError,
)
from mcp_server.tools import (
    build_automation_blueprint_tool,
    classify_step_risks_tool,
    decompose_workflow_tool,
)
from mcp_server.schemas import BuildBlueprintInput

MODEL_CANDIDATES = ("gemini-3-flash-preview", "gemini-3.1-flash-lite")


class StepEnhancement(BaseModel):
    step_id: str
    tailored_action: str = Field(description="Specific 1-sentence action tailored to the user's tools.")
    custom_prompt: str = Field(description="Copy-paste prompt tailored to this exact workflow step.")


class GeminiAuditEnrichment(BaseModel):
    executive_summary: str = Field(description="Concise 2-sentence summary of the biggest bottlenecks and time wins.")
    quick_win: str = Field(description="The #1 immediate automation change the user can make today.")
    sample_messy_input: str = Field(description="Realistic messy user message/note matching this workflow for live testing.")
    step_enhancements: list[StepEnhancement] = Field(default_factory=list)


def _get_gemini_client() -> genai.Client | None:
    """Create a Gemini client with a serverless-safe timeout when GEMINI_API_KEY is configured."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=10000),
    )


def _enrich_with_gemini(
    decomposed: DecomposeSuccess,
    classified: ClassifyRisksSuccess,
    blueprint: BlueprintSuccess,
) -> tuple[GeminiAuditEnrichment | None, dict[str, Any]]:
    """Enrich audit recommendations and prompts via Gemini 3.5 Flash structured JSON."""
    started = time.perf_counter()
    client = _get_gemini_client()
    if client is None:
        return None, {
            "step": 3,
            "tool": "gemini_enrich_audit",
            "status": "fallback",
            "duration_ms": 0,
            "detail": "GEMINI_API_KEY missing; used deterministic blueprint fallback.",
        }

    step_summary = [
        {
            "step_id": s.step_id,
            "title": s.title,
            "risk_level": s.risk_level.value,
            "description": s.description,
        }
        for s in classified.classified_steps
    ]

    prompt = (
        "You are an expert AI Workflow Solutions Architect (MCP-first, human-in-the-loop).\n"
        f"Role: {decomposed.role.value}\n"
        f"Tools used: {', '.join(decomposed.tools_used)}\n"
        f"Tracking columns: {', '.join(blueprint.sheet_columns)}\n"
        f"Classified steps (DO NOT change risk_level): {json.dumps(step_summary)}\n\n"
        "Generate:\n"
        "1. executive_summary: 2 crisp sentences highlighting bottlenecks and time saved.\n"
        "2. quick_win: 1 concrete action to start today.\n"
        "3. sample_messy_input: A short realistic messy input (e.g. a WhatsApp chat or raw note) "
        "so the user can test extracting those tracking columns live.\n"
        "4. step_enhancements: For each step_id, provide a practical tailored_action and a ready-to-copy custom_prompt. "
        "For HUMAN_GATE steps, the custom_prompt MUST instruct the AI to only summarize and require human approval."
    )

    last_exc: Exception | None = None
    for model_name in MODEL_CANDIDATES:
        try:
            config_kwargs: dict[str, Any] = {
                "response_mime_type": "application/json",
                "response_schema": GeminiAuditEnrichment,
                "temperature": 0.3,
            }
            if model_name == "gemini-3-flash-preview":
                config_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="MINIMAL")

            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(**config_kwargs),
            )
            parsed = GeminiAuditEnrichment.model_validate_json(response.text)
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return parsed, {
                "step": 3,
                "tool": "gemini_enrich_audit",
                "status": "ok",
                "duration_ms": elapsed_ms,
                "detail": f"Enriched {len(parsed.step_enhancements)} steps via {model_name}.",
            }
        except Exception as exc:
            last_exc = exc

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    return None, {
        "step": 3,
        "tool": "gemini_enrich_audit",
        "status": "recovered_fallback",
        "duration_ms": elapsed_ms,
        "detail": f"Gemini models unavailable ({type(last_exc).__name__}); recovered with deterministic blueprint.",
    }


def run_workflow_audit(payload: DecomposeInput, persist: bool = True) -> dict[str, Any]:
    """Execute the full 4-step MCP tool + guardrail + Gemini pipeline and optionally save to DB."""
    trace: list[dict[str, Any]] = []

    # Step 1: Decompose inputs via typed MCP tool
    t1 = time.perf_counter()
    decomposed = decompose_workflow_tool(payload)
    d1 = int((time.perf_counter() - t1) * 1000)
    if isinstance(decomposed, ToolError):
        trace.append(
            {
                "step": 1,
                "tool": "decompose_workflow",
                "status": "error_recoverable",
                "duration_ms": d1,
                "detail": decomposed.error_code,
            }
        )
        return {"ok": False, "error": decomposed.model_dump(mode="json"), "agent_trace": trace}

    trace.append(
        {
            "step": 1,
            "tool": "decompose_workflow",
            "status": "ok",
            "duration_ms": d1,
            "detail": f"Normalized {len(decomposed.steps)} steps ({decomposed.total_manual_hours_weekly} hrs/wk manual).",
        }
    )

    # Step 2: Deterministic risk & guardrail classification
    t2 = time.perf_counter()
    classified = classify_step_risks_tool(
        ClassifyRisksInput(
            steps=decomposed.steps,
            total_manual_hours_weekly=decomposed.total_manual_hours_weekly,
        )
    )
    d2 = int((time.perf_counter() - t2) * 1000)
    if isinstance(classified, ToolError):
        return {"ok": False, "error": classified.model_dump(mode="json"), "agent_trace": trace}

    trace.append(
        {
            "step": 2,
            "tool": "classify_step_risks",
            "status": "ok",
            "duration_ms": d2,
            "detail": (
                f"Score {classified.readiness_score}/100 | "
                f"AUTO={classified.auto_full_count}, REVIEW={classified.ai_assist_count}, HUMAN_GATE={classified.human_gate_count}"
            ),
        }
    )

    # Step 3a: Build deterministic baseline blueprint
    t_bp = time.perf_counter()
    blueprint = build_automation_blueprint_tool(
        BuildBlueprintInput(
            role=decomposed.role,
            workflow_title=decomposed.workflow_title,
            tools_used=decomposed.tools_used,
            classified_steps=classified.classified_steps,
        )
    )
    bp_ms = int((time.perf_counter() - t_bp) * 1000)
    if isinstance(blueprint, ToolError):
        return {"ok": False, "error": blueprint.model_dump(mode="json"), "agent_trace": trace}

    # Step 3b: Enrich with Gemini 3.5 Flash structured JSON (with deterministic fallback)
    enrichment, gemini_trace = _enrich_with_gemini(decomposed, classified, blueprint)
    trace.append(gemini_trace)

    t_merge = time.perf_counter()

    classified_dicts = [s.model_dump(mode="json") for s in classified.classified_steps]
    prompt_dicts = [p.model_dump(mode="json") for p in blueprint.step_prompts]
    executive_summary = (
        f"Audited {len(classified_dicts)} steps for {decomposed.workflow_title}. "
        f"You can reclaim ~{classified.hours_saved_weekly} hrs/week while keeping "
        f"{classified.human_gate_count} sensitive step(s) behind human approval."
    )
    quick_win = f"Start by automating '{classified_dicts[0]['title']}' using the ready-to-copy prompt and tracking columns."
    sample_messy_input = (
        "Hi, need 2 blue M shirts delivered to Surat tomorrow! Name: Priya Shah, "
        "Phone: 9876501234, address Ring Road Surat. Already paid 1200."
        if decomposed.role.value == "whatsapp_seller"
        else f"Quick messy note for {decomposed.workflow_title}: follow up by Friday 5pm, priority high, owner Jay."
    )

    if enrichment is not None:
        executive_summary = enrichment.executive_summary
        quick_win = enrichment.quick_win
        sample_messy_input = enrichment.sample_messy_input

        enhancement_map = {e.step_id: e for e in enrichment.step_enhancements}
        for step_item in classified_dicts:
            enh = enhancement_map.get(step_item["step_id"])
            if enh:
                # Never allow LLM text to override deterministic HUMAN_GATE safety labeling.
                if step_item["risk_level"] != RiskLevel.HUMAN_GATE.value:
                    step_item["recommended_action"] = enh.tailored_action
        for prompt_item in prompt_dicts:
            enh = enhancement_map.get(prompt_item["step_id"])
            if enh and prompt_item["risk_level"] != RiskLevel.HUMAN_GATE.value:
                prompt_item["prompt_text"] = enh.custom_prompt

    d4 = bp_ms + int((time.perf_counter() - t_merge) * 1000)
    trace.append(
        {
            "step": 4,
            "tool": "build_automation_blueprint",
            "status": "ok",
            "duration_ms": d4,
            "detail": f"Generated {len(blueprint.sheet_columns)} columns, {len(prompt_dicts)} prompts & n8n JSON.",
        }
    )

    audit_result = {
        "workflow_title": decomposed.workflow_title,
        "role": decomposed.role.value,
        "volume_tier": decomposed.volume_tier.value,
        "tools_used": decomposed.tools_used,
        "readiness_score": classified.readiness_score,
        "total_manual_hours_weekly": classified.total_manual_hours_weekly,
        "hours_saved_weekly": classified.hours_saved_weekly,
        "counts": {
            "auto_full": classified.auto_full_count,
            "ai_assist": classified.ai_assist_count,
            "human_gate": classified.human_gate_count,
        },
        "executive_summary": executive_summary,
        "quick_win": quick_win,
        "sample_messy_input": sample_messy_input,
        "classified_steps": classified_dicts,
        "sheet_columns": blueprint.sheet_columns,
        "step_prompts": prompt_dicts,
    }

    pro_pack = {
        "n8n_workflow_json": blueprint.n8n_workflow_json,
        "markdown_sop": blueprint.markdown_sop,
    }

    audit_id: int | None = None
    db_saved = False
    if persist:
        try:
            audit_id = save_workflow_audit(
                role=decomposed.role.value,
                title=decomposed.workflow_title,
                input_payload=payload.model_dump(mode="json"),
                audit_result=audit_result,
                pro_pack=pro_pack,
                readiness_score=classified.readiness_score,
                hours_saved_weekly=classified.hours_saved_weekly,
                is_public=False,
            )
            db_saved = True
        except Exception:
            db_saved = False

    return {
        "ok": True,
        "audit_id": audit_id,
        "db_saved": db_saved,
        "audit": audit_result,
        "pro_pack": pro_pack,
        "agent_trace": trace,
    }


def _heuristic_extract(sample_text: str, sheet_columns: list[str]) -> dict[str, Any]:
    """Extract basic phone, numeric, and text signals when LLM endpoints are unreachable."""
    phone_match = re.search(r"(\+?\d[\d\s\-]{7,14}\d)", sample_text)
    qty_match = re.search(r"\b(\d{1,3})\b", sample_text)
    row: dict[str, Any] = {}
    for idx, col in enumerate(sheet_columns):
        low = col.lower()
        if "phone" in low or "whatsapp" in low:
            row[col] = phone_match.group(1) if phone_match else "Needs review"
        elif "qty" in low or "quantity" in low:
            row[col] = int(qty_match.group(1)) if qty_match else 1
        elif "gate" in low or "status" in low:
            row[col] = "NEEDS_REVIEW"
        elif idx == 0:
            row[col] = "Today"
        elif idx == 1:
            row[col] = sample_text[:48]
        else:
            row[col] = "Extracted (fallback)"
    return row


def run_sandbox_extractor(sample_text: str, sheet_columns: list[str]) -> dict[str, Any]:
    """Run a fast live extraction demo turning messy text into the audit's tracking columns."""
    cleaned = sample_text.strip()
    if len(cleaned) < 8:
        return {
            "ok": False,
            "error_code": "SAMPLE_TOO_SHORT",
            "message": "Enter at least 8 characters to test live extraction.",
        }

    client = _get_gemini_client()
    if client is None:
        return {
            "ok": True,
            "mode": "deterministic_fallback",
            "extracted_row": _heuristic_extract(cleaned, sheet_columns),
        }

    prompt = (
        f"Extract structured values from the messy message below into a single JSON object "
        f"with ONLY these exact keys: {json.dumps(sheet_columns)}.\n"
        "Use null or 'N/A' for missing fields, and never invent phone numbers or tracking IDs.\n\n"
        f"Message:\n{cleaned}"
    )
    for model_name in MODEL_CANDIDATES:
        try:
            config_kwargs: dict[str, Any] = {
                "response_mime_type": "application/json",
                "temperature": 0.1,
            }
            if model_name == "gemini-3-flash-preview":
                config_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="MINIMAL")

            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(**config_kwargs),
            )
            extracted = json.loads(response.text)
            return {"ok": True, "mode": model_name, "extracted_row": extracted}
        except Exception:
            continue

    return {
        "ok": True,
        "mode": "recovered_fallback",
        "extracted_row": _heuristic_extract(cleaned, sheet_columns),
    }
