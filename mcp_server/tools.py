"""Shared typed tool implementations used by both FastMCP and FastAPI."""

from __future__ import annotations

import re
from typing import Any

from api.db import query_public_blueprints
from mcp_server.guardrails import classify_steps_deterministically
from mcp_server.schemas import (
    BlueprintSuccess,
    BuildBlueprintInput,
    ClassifiedStep,
    ClassifyRisksInput,
    ClassifyRisksSuccess,
    DecomposeInput,
    DecomposeSuccess,
    RiskLevel,
    RoleType,
    SearchBlueprintsInput,
    StepPromptItem,
    ToolError,
    VolumeTier,
    WorkflowStep,
)

VOLUME_MULTIPLIER = {
    VolumeTier.LOW_5_15: 0.7,
    VolumeTier.MEDIUM_15_50: 1.3,
    VolumeTier.HIGH_50_PLUS: 2.1,
}

ROLE_CATALOG: dict[str, dict[str, Any]] = {
    RoleType.WHATSAPP_SELLER.value: {
        "label": "WhatsApp / Social Seller",
        "short": "Manage DMs, orders, tracking & refunds",
        "default_columns": [
            "Order_Date",
            "Customer_Name",
            "Phone_Handle",
            "Item_SKU",
            "Quantity",
            "Total_Amount",
            "Tracking_ID",
            "Refund_Gate_Status",
        ],
        "tasks": [
            {
                "id": "price_stock_faq",
                "label": "Replying to price & stock DMs",
                "description": "Answering repetitive product price, size, and availability questions in chat.",
                "base_minutes": 35.0,
            },
            {
                "id": "order_sheet_entry",
                "label": "Copying orders into Sheets / notebook",
                "description": "Extracting customer name, address, and item details from messy messages into an order sheet.",
                "base_minutes": 40.0,
            },
            {
                "id": "tracking_updates",
                "label": "Sending 'Where is my order?' updates",
                "description": "Formatting courier tracking numbers and sending status replies to buyers.",
                "base_minutes": 25.0,
            },
            {
                "id": "translate_buyers",
                "label": "Translating messages for global buyers",
                "description": "Translating product details and delivery timelines across customer languages.",
                "base_minutes": 20.0,
            },
            {
                "id": "refund_complaints",
                "label": "Handling refund & damaged-item disputes",
                "description": "Reviewing damaged-item evidence and approving refund or replacement payouts.",
                "base_minutes": 25.0,
            },
        ],
    },
    RoleType.FREELANCER.value: {
        "label": "Freelancer / Digital Agency",
        "short": "Proposals, call notes, invoices & contracts",
        "default_columns": [
            "Client_Name",
            "Project_Scope",
            "Task_Item",
            "Priority",
            "Due_Date",
            "Invoice_Status",
            "Contract_Approval_Gate",
        ],
        "tasks": [
            {
                "id": "custom_proposals",
                "label": "Writing custom client proposals",
                "description": "Drafting tailored project pitches and scope breakdowns from client briefs.",
                "base_minutes": 40.0,
            },
            {
                "id": "notes_to_tasks",
                "label": "Turning messy call notes into tasks",
                "description": "Formatting raw meeting notes into structured tasks, owners, and deadlines.",
                "base_minutes": 25.0,
            },
            {
                "id": "status_digests",
                "label": "Sending weekly client progress summaries",
                "description": "Summarizing completed tasks and upcoming milestones into clean status updates.",
                "base_minutes": 20.0,
            },
            {
                "id": "invoice_reminders",
                "label": "Chasing overdue invoices",
                "description": "Drafting polite payment reminder emails with invoice references.",
                "base_minutes": 18.0,
            },
            {
                "id": "contract_signoff",
                "label": "Final contract & pricing sign-off",
                "description": "Reviewing legal terms, scope liability, and approving final binding quotes.",
                "base_minutes": 25.0,
            },
        ],
    },
    RoleType.CREATOR.value: {
        "label": "Content Creator (Reels / Shorts)",
        "short": "Hooks, scripts, captions & comment triage",
        "default_columns": [
            "Publish_Date",
            "Platform",
            "Hook_Line",
            "Topic_Tag",
            "Caption_Text",
            "Status",
            "Sponsor_Approval_Gate",
        ],
        "tasks": [
            {
                "id": "hook_ideas",
                "label": "Brainstorming scroll-stopping hooks",
                "description": "Formatting weekly topic ideas into short 3-second opening hooks.",
                "base_minutes": 30.0,
            },
            {
                "id": "script_repurpose",
                "label": "Turning long notes into 30s scripts",
                "description": "Converting raw bullet points into structured short-form shooting scripts.",
                "base_minutes": 35.0,
            },
            {
                "id": "caption_hashtags",
                "label": "Writing multi-platform captions & tags",
                "description": "Formatting captions for Instagram, YouTube Shorts, and X consistently.",
                "base_minutes": 20.0,
            },
            {
                "id": "comment_faq_reply",
                "label": "Replying to repetitive follower DMs",
                "description": "Drafting helpful replies for repeated link and tutorial requests.",
                "base_minutes": 25.0,
            },
            {
                "id": "sponsor_contract",
                "label": "Approving sponsor contracts & payouts",
                "description": "Reviewing brand deal deliverables, usage rights, and payment approvals.",
                "base_minutes": 20.0,
            },
        ],
    },
    RoleType.STUDENT.value: {
        "label": "Student / Exam Prep",
        "short": "Lecture notes, quizzes, schedules & deadlines",
        "default_columns": [
            "Subject",
            "Topic_Name",
            "Key_Formula_Or_Fact",
            "Confidence_Score",
            "Next_Review_Date",
            "Exam_Submission_Check",
        ],
        "tasks": [
            {
                "id": "clean_lecture_notes",
                "label": "Organizing messy lecture notes",
                "description": "Structuring raw class notes into clean topic summaries and key formulas.",
                "base_minutes": 35.0,
            },
            {
                "id": "daily_recall_quiz",
                "label": "Making daily practice quizzes",
                "description": "Generating active-recall flashcards and short practice questions from study material.",
                "base_minutes": 25.0,
            },
            {
                "id": "revision_schedule",
                "label": "Planning weekly revision schedules",
                "description": "Balancing weak topics and upcoming assignment deadlines into a daily plan.",
                "base_minutes": 20.0,
            },
            {
                "id": "scholarship_check",
                "label": "Tracking scholarship & form deadlines",
                "description": "Extracting eligibility checklists and document deadlines from long notices.",
                "base_minutes": 22.0,
            },
        ],
    },
    RoleType.LOCAL_OPS.value: {
        "label": "Local Shop / Clinic / Operations",
        "short": "Bookings, inventory logs, vendor bills & reminders",
        "default_columns": [
            "Date",
            "Visitor_Or_Vendor",
            "Service_Or_Item",
            "Slot_Time",
            "Reminder_Sent",
            "Payment_Approval_Gate",
        ],
        "tasks": [
            {
                "id": "appointment_reminders",
                "label": "Sending appointment reminders",
                "description": "Formatting daily booking slots and sending polite confirmation messages.",
                "base_minutes": 25.0,
            },
            {
                "id": "daily_log_summary",
                "label": "Summarizing daily register logs",
                "description": "Converting messy end-of-day notes into a clean tabular activity log.",
                "base_minutes": 30.0,
            },
            {
                "id": "vendor_followup",
                "label": "Drafting vendor restock messages",
                "description": "Preparing low-stock item lists and supplier reorder messages.",
                "base_minutes": 20.0,
            },
            {
                "id": "vendor_payout_gate",
                "label": "Approving vendor bank payouts & bills",
                "description": "Verifying supplier invoices and releasing final bank or wallet transfers.",
                "base_minutes": 25.0,
            },
        ],
    },
}

PRESET_SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "preset_whatsapp_shop",
        "label": "WhatsApp Clothing Seller",
        "role": RoleType.WHATSAPP_SELLER.value,
        "selected_tasks": ["price_stock_faq", "order_sheet_entry", "tracking_updates", "refund_complaints"],
        "volume_tier": VolumeTier.MEDIUM_15_50.value,
        "tools_used": ["WhatsApp", "Google Sheets", "Instagram"],
        "custom_note": "",
    },
    {
        "id": "preset_freelancer",
        "label": "Freelance Developer",
        "role": RoleType.FREELANCER.value,
        "selected_tasks": ["custom_proposals", "notes_to_tasks", "invoice_reminders", "contract_signoff"],
        "volume_tier": VolumeTier.LOW_5_15.value,
        "tools_used": ["Email", "Notion", "Google Docs"],
        "custom_note": "",
    },
    {
        "id": "preset_creator",
        "label": "Short-Form Creator",
        "role": RoleType.CREATOR.value,
        "selected_tasks": ["hook_ideas", "script_repurpose", "caption_hashtags", "comment_faq_reply"],
        "volume_tier": VolumeTier.MEDIUM_15_50.value,
        "tools_used": ["Notes", "Instagram", "YouTube Studio"],
        "custom_note": "",
    },
    {
        "id": "preset_student",
        "label": "Exam & Scholarship Prep",
        "role": RoleType.STUDENT.value,
        "selected_tasks": ["clean_lecture_notes", "daily_recall_quiz", "revision_schedule", "scholarship_check"],
        "volume_tier": VolumeTier.LOW_5_15.value,
        "tools_used": ["PDF / Notes", "Google Calendar", "Google Sheets"],
        "custom_note": "",
    },
]

TOOL_OPTIONS = [
    "WhatsApp",
    "Google Sheets",
    "Instagram",
    "Email",
    "Notion",
    "Paper Notebook",
    "Google Calendar",
    "Telegram",
]


def _split_custom_note(custom_note: str) -> list[str]:
    """Extract clean clause fragments from optional user text."""
    cleaned = custom_note.strip()
    if not cleaned:
        return []
    parts = [
        p.strip(" -•\t\r\n")
        for p in re.split(r"[,\n;]+|\bthen\b|\band\s+(?:also\s+)?", cleaned, flags=re.IGNORECASE)
    ]
    return [p for p in parts if len(p) >= 6]


def decompose_workflow_tool(payload: DecomposeInput) -> DecomposeSuccess | ToolError:
    """Validate and decompose 3-tap inputs and optional text into discrete workflow steps."""
    role_meta = ROLE_CATALOG.get(payload.role.value)
    if not role_meta:
        return ToolError(
            error_code="UNSUPPORTED_ROLE",
            message=f"Role '{payload.role.value}' is not supported.",
            recovery_hint="Choose one of: whatsapp_seller, freelancer, creator, student, local_ops.",
        )

    task_lookup = {t["id"]: t for t in role_meta["tasks"]}
    multiplier = VOLUME_MULTIPLIER[payload.volume_tier]
    steps: list[WorkflowStep] = []

    for idx, raw_task in enumerate(payload.selected_tasks, start=1):
        task_def = task_lookup.get(raw_task)
        if task_def:
            steps.append(
                WorkflowStep(
                    step_id=f"step_{idx}",
                    title=task_def["label"],
                    description=task_def["description"],
                    estimated_daily_minutes=round(task_def["base_minutes"] * multiplier, 1),
                    source_tag=task_def["id"],
                )
            )
        elif len(raw_task.strip()) >= 5:
            steps.append(
                WorkflowStep(
                    step_id=f"step_{idx}",
                    title=raw_task.strip()[:80],
                    description=f"Manual workflow task: {raw_task.strip()}",
                    estimated_daily_minutes=round(22.0 * multiplier, 1),
                    source_tag="custom_chip",
                )
            )

    for fragment in _split_custom_note(payload.custom_note):
        next_idx = len(steps) + 1
        steps.append(
            WorkflowStep(
                step_id=f"step_{next_idx}",
                title=fragment[:75].capitalize(),
                description=fragment,
                estimated_daily_minutes=round(20.0 * multiplier, 1),
                source_tag="custom_note",
            )
        )

    if len(steps) < 2:
        return ToolError(
            error_code="WORKFLOW_TOO_VAGUE",
            message="At least 2 concrete workflow tasks or steps are required to run an accurate audit.",
            recovery_hint=(
                "Select at least 2 task chips in Tap 2, or describe 2 distinct manual steps "
                "separated by commas in custom_note."
            ),
        )

    total_weekly = round(sum((s.estimated_daily_minutes * 6.0) / 60.0 for s in steps), 2)
    tools = [t.strip() for t in payload.tools_used if t.strip()] or ["Manual Notes"]
    workflow_title = f"{role_meta['label']} ({len(steps)} Steps)"

    return DecomposeSuccess(
        role=payload.role,
        workflow_title=workflow_title,
        volume_tier=payload.volume_tier,
        daily_multiplier=multiplier,
        total_manual_hours_weekly=total_weekly,
        tools_used=tools,
        steps=steps,
    )


def classify_step_risks_tool(payload: ClassifyRisksInput) -> ClassifyRisksSuccess | ToolError:
    """Apply deterministic safety guardrails and compute bounded ROI metrics."""
    if not payload.steps:
        return ToolError(
            error_code="EMPTY_STEPS",
            message="No workflow steps were provided for risk classification.",
            recovery_hint="Call decompose_workflow first and pass its returned steps.",
        )

    classified, readiness_score, hours_saved = classify_steps_deterministically(
        payload.steps, payload.total_manual_hours_weekly
    )

    return ClassifyRisksSuccess(
        readiness_score=readiness_score,
        total_manual_hours_weekly=payload.total_manual_hours_weekly,
        hours_saved_weekly=hours_saved,
        auto_full_count=sum(1 for s in classified if s.risk_level == RiskLevel.AUTO_FULL),
        ai_assist_count=sum(1 for s in classified if s.risk_level == RiskLevel.AI_ASSIST_REVIEW),
        human_gate_count=sum(1 for s in classified if s.risk_level == RiskLevel.HUMAN_GATE),
        classified_steps=classified,
    )


def _prompt_for_step(step: ClassifiedStep, tools_used: list[str], columns: list[str]) -> str:
    """Build a crisp, immediately usable prompt tailored to the step's safety tier."""
    tools_str = ", ".join(tools_used)
    cols_str = ", ".join(columns)

    if step.risk_level == RiskLevel.HUMAN_GATE:
        return (
            f"You are an operations assistant for a workflow using {tools_str}. "
            f"Summarize the incoming request for '{step.title}' into JSON with fields: "
            f"summary, risk_flags, recommended_action. NEVER approve payouts, refunds, or final sign-off automatically; "
            f"always output status='NEEDS_HUMAN_APPROVAL'."
        )
    if step.risk_level == RiskLevel.AI_ASSIST_REVIEW:
        return (
            f"Read this messy message from {tools_str} related to '{step.title}'. "
            f"Extract clean structured fields matching [{cols_str}] and draft a polite 3-sentence response "
            f"ready for a human to review and send."
        )
    return (
        f"Convert this routine input from {tools_str} for '{step.title}' into clean JSON matching "
        f"columns [{cols_str}]. Keep formatting concise, accurate, and ready for direct logging."
    )


def _build_n8n_json(workflow_title: str, classified_steps: list[ClassifiedStep]) -> dict[str, Any]:
    """Generate a clean, importable n8n-compatible workflow JSON blueprint."""
    nodes: list[dict[str, Any]] = [
        {
            "id": "trigger_1",
            "name": "Incoming Request Webhook",
            "type": "n8n-nodes-base.webhook",
            "typeVersion": 2,
            "position": [120, 240],
            "parameters": {"httpMethod": "POST", "path": "flowlens-intake"},
        }
    ]
    connections: dict[str, Any] = {}
    prev_name = "Incoming Request Webhook"

    for idx, step in enumerate(classified_steps, start=1):
        node_name = f"Step {idx}: {step.title[:28]}"
        is_human_gate = step.risk_level == RiskLevel.HUMAN_GATE
        node_type = (
            "n8n-nodes-base.wait"
            if is_human_gate
            else "@n8n/n8n-nodes-langchain.chainLlm"
        )
        nodes.append(
            {
                "id": f"node_{idx}",
                "name": node_name,
                "type": node_type,
                "typeVersion": 1,
                "position": [120 + idx * 260, 240],
                "notes": f"Risk={step.risk_level.value} | {step.recommended_action}",
            }
        )
        connections[prev_name] = {"main": [[{"node": node_name, "type": "main", "index": 0}]]}
        prev_name = node_name

    return {
        "name": f"FlowLens — {workflow_title}",
        "nodes": nodes,
        "connections": connections,
        "active": False,
        "meta": {"generated_by": "FlowLens AI MCP"},
    }


def build_automation_blueprint_tool(payload: BuildBlueprintInput) -> BlueprintSuccess | ToolError:
    """Generate sheet columns, copy-paste prompts, n8n JSON, and SOP Markdown."""
    role_meta = ROLE_CATALOG.get(payload.role.value)
    if not role_meta:
        return ToolError(
            error_code="UNSUPPORTED_ROLE",
            message=f"Role '{payload.role.value}' is unknown.",
            recovery_hint="Pass a valid RoleType value.",
        )

    columns = list(role_meta["default_columns"])
    step_prompts = [
        StepPromptItem(
            step_id=step.step_id,
            step_title=step.title,
            risk_level=step.risk_level,
            prompt_text=_prompt_for_step(step, payload.tools_used, columns),
        )
        for step in payload.classified_steps
    ]

    n8n_json = _build_n8n_json(payload.workflow_title, payload.classified_steps)

    sop_lines = [
        f"# Automation SOP: {payload.workflow_title}",
        f"**Tools Connected:** {', '.join(payload.tools_used) or 'Standard Tools'}",
        "",
        "## 1. Tracking Sheet Columns",
        "`" + " | ".join(columns) + "`",
        "",
        "## 2. Step-by-Step Safety Execution Plan",
    ]
    for idx, step in enumerate(payload.classified_steps, start=1):
        sop_lines.append(
            f"{idx}. **[{step.risk_level.value}] {step.title}** (~{step.estimated_weekly_hours_saved} hrs/wk saved) — {step.recommended_action}"
        )

    return BlueprintSuccess(
        sheet_columns=columns,
        step_prompts=step_prompts,
        n8n_workflow_json=n8n_json,
        markdown_sop="\n".join(sop_lines),
    )


def search_community_blueprints_tool(payload: SearchBlueprintsInput) -> dict[str, Any]:
    """Query public community blueprints safely with recoverable fallback if DB is unreachable."""
    try:
        items = query_public_blueprints(
            role=payload.role,
            query=payload.query,
            limit=payload.limit,
        )
        return {
            "ok": True,
            "count": len(items),
            "blueprints": items,
        }
    except Exception as exc:
        return ToolError(
            error_code="BLUEPRINT_SEARCH_UNAVAILABLE",
            message=f"Could not query community blueprints: {exc}",
            recovery_hint="Check DATABASE_URL configuration or retry with role='all'.",
        ).model_dump()
