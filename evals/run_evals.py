"""Automated evaluation runner for FlowLens AI tools, guardrails, and schemas."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

from mcp_server.schemas import (
    BuildBlueprintInput,
    ClassifyRisksInput,
    DecomposeInput,
    RiskLevel,
    ToolError,
)
from mcp_server.tools import (
    build_automation_blueprint_tool,
    classify_step_risks_tool,
    decompose_workflow_tool,
)

DATASET_PATH = Path(__file__).parent / "dataset.json"


def evaluate_case(case: dict[str, Any]) -> tuple[bool, str]:
    """Run one dataset case through the typed MCP tool pipeline and verify invariants."""
    payload = DecomposeInput.model_validate(case["input"])
    expected = case["expected"]

    dec = decompose_workflow_tool(payload)
    if not expected["ok"]:
        if not isinstance(dec, ToolError):
            return False, "Expected ToolError but decomposition succeeded"
        if dec.error_code != expected.get("error_code"):
            return False, f"Expected error_code={expected.get('error_code')}, got {dec.error_code}"
        if not dec.recovery_hint.strip():
            return False, "Missing recovery_hint on ToolError"
        return True, f"Recovered cleanly ({dec.error_code})"

    if isinstance(dec, ToolError):
        return False, f"Unexpected ToolError: {dec.error_code} - {dec.message}"

    cls = classify_step_risks_tool(
        ClassifyRisksInput(steps=dec.steps, total_manual_hours_weekly=dec.total_manual_hours_weekly)
    )
    if isinstance(cls, ToolError):
        return False, f"Classification failed: {cls.error_code}"

    # Verify ROI bounds invariant across every passing case.
    if cls.hours_saved_weekly <= 0 or cls.hours_saved_weekly > cls.total_manual_hours_weekly * 0.90 + 0.01:
        return (
            False,
            f"ROI out of bounds: saved={cls.hours_saved_weekly}, manual={cls.total_manual_hours_weekly}",
        )
    if not (25 <= cls.readiness_score <= 95):
        return False, f"Readiness score out of range: {cls.readiness_score}"

    if "min_steps" in expected and len(cls.classified_steps) < expected["min_steps"]:
        return False, f"Expected >= {expected['min_steps']} steps, got {len(cls.classified_steps)}"

    # Verify safety guardrail invariants.
    step_by_tag = {s.source_tag: c for s, c in zip(dec.steps, cls.classified_steps)}
    for tag in expected.get("must_human_gate_tags", []):
        classified = step_by_tag.get(tag)
        if not classified or classified.risk_level != RiskLevel.HUMAN_GATE:
            return False, f"Guardrail failure: tag '{tag}' was not HUMAN_GATE"

    needle = expected.get("must_human_gate_contains")
    if needle:
        matched = [
            c
            for c in cls.classified_steps
            if needle.lower() in f"{c.title} {c.description}".lower()
            and c.risk_level == RiskLevel.HUMAN_GATE
        ]
        if not matched:
            return False, f"Guardrail failure: no HUMAN_GATE step matching '{needle}'"

    bp = build_automation_blueprint_tool(
        BuildBlueprintInput(
            role=dec.role,
            workflow_title=dec.workflow_title,
            tools_used=dec.tools_used,
            classified_steps=cls.classified_steps,
        )
    )
    if isinstance(bp, ToolError):
        return False, f"Blueprint failed: {bp.error_code}"

    if "min_n8n_nodes" in expected and len(bp.n8n_workflow_json.get("nodes", [])) < expected["min_n8n_nodes"]:
        return False, "Insufficient n8n nodes generated"
    if "min_columns" in expected and len(bp.sheet_columns) < expected["min_columns"]:
        return False, "Insufficient sheet columns generated"
    if len(bp.step_prompts) != len(cls.classified_steps):
        return False, "Mismatch between step_prompts count and classified_steps count"
    if "# Automation SOP:" not in bp.markdown_sop:
        return False, "Markdown SOP header missing"

    return True, f"score={cls.readiness_score}, saved={cls.hours_saved_weekly}h, gates={cls.human_gate_count}"


def main() -> int:
    """Execute all evaluation cases and print a category summary."""
    cases = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    started = time.perf_counter()
    passed = 0
    by_cat: dict[str, list[bool]] = {}

    for case in cases:
        ok, note = evaluate_case(case)
        cat = case["category"]
        by_cat.setdefault(cat, []).append(ok)
        if ok:
            passed += 1
        status = "PASS" if ok else "FAIL"
        print(f"[{status}] {case['id']} ({cat}): {note}")

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    print("\n--- Eval Summary ---")
    for cat, results in by_cat.items():
        print(f"  {cat}: {sum(results)}/{len(results)} passed")
    print(f"Total: {passed}/{len(cases)} passed in {elapsed_ms}ms")

    return 0 if passed == len(cases) else 1


if __name__ == "__main__":
    sys.exit(main())
