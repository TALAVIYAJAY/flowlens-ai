"""Deterministic safety guardrails and ROI bounds for FlowLens AI."""

from __future__ import annotations

import re

from mcp_server.schemas import ClassifiedStep, RiskLevel, WorkflowStep

# Any step matching these patterns MUST stay behind an explicit human approval gate.
HIGH_RISK_PATTERNS = [
    r"\brefund\b",
    r"\bpayout\b",
    r"\bdisburse\b",
    r"\bbank\b",
    r"\bwallet\b",
    r"\btransfer\b",
    r"\bpayment\s+approv",
    r"\blegal\b",
    r"\bcontract\b",
    r"\bsignature\b",
    r"\bprescription\b",
    r"\bdiagnosis\b",
    r"\bdiagnose\b",
    r"\bmedication\b",
    r"\bdosage\b",
    r"\bpassword\b",
    r"\bcredential\b",
    r"\bdelete\s+(account|database|production)\b",
    r"\bdispute\b",
]

MEDIUM_RISK_PATTERNS = [
    r"\bproposal\b",
    r"\bquote\b",
    r"\binvoice\b",
    r"\bchase\b",
    r"\bnegotiate\b",
    r"\breply\b",
    r"\btranslate\b",
    r"\bcustom\b",
    r"\bextract\b",
    r"\border\b",
    r"\bschedule\b",
    r"\bcomment\b",
]

SAVINGS_MULTIPLIER = {
    RiskLevel.AUTO_FULL: 0.85,
    RiskLevel.AI_ASSIST_REVIEW: 0.60,
    RiskLevel.HUMAN_GATE: 0.25,  # AI only summarizes context; human still decides.
}


def determine_risk_level(title: str, description: str, source_tag: str = "") -> tuple[RiskLevel, str]:
    """Classify a workflow step deterministically so high-risk actions never auto-execute."""
    combined = f"{title} {description} {source_tag}".lower()

    for pattern in HIGH_RISK_PATTERNS:
        if re.search(pattern, combined):
            return (
                RiskLevel.HUMAN_GATE,
                "Safety guardrail enforced: financial, legal, medical, or sensitive approval steps require human sign-off.",
            )

    for pattern in MEDIUM_RISK_PATTERNS:
        if re.search(pattern, combined):
            return (
                RiskLevel.AI_ASSIST_REVIEW,
                "AI prepares the structured draft or extraction; human performs a 1-click review before sending.",
            )

    return (
        RiskLevel.AUTO_FULL,
        "Low-risk repetitive formatting or lookup step safe for full automation.",
    )


def recommend_action_for_risk(risk_level: RiskLevel, title: str) -> str:
    """Return concrete execution guidance matching the risk tier."""
    if risk_level == RiskLevel.HUMAN_GATE:
        return f"Use AI only to summarize details for '{title}', then require manual human approval."
    if risk_level == RiskLevel.AI_ASSIST_REVIEW:
        return f"Auto-generate a clean draft for '{title}' and confirm once before final delivery."
    return f"Automate '{title}' end-to-end with structured validation and logging."


def classify_steps_deterministically(
    steps: list[WorkflowStep],
    total_manual_hours_weekly: float,
) -> tuple[list[ClassifiedStep], int, float]:
    """Apply guardrails to all steps and compute bounded ROI metrics."""
    classified: list[ClassifiedStep] = []
    raw_saved_weekly = 0.0

    for step in steps:
        risk_level, reason = determine_risk_level(step.title, step.description, step.source_tag)
        weekly_step_hours = (step.estimated_daily_minutes * 6.0) / 60.0
        saved = round(weekly_step_hours * SAVINGS_MULTIPLIER[risk_level], 2)
        raw_saved_weekly += saved

        classified.append(
            ClassifiedStep(
                step_id=step.step_id,
                title=step.title,
                description=step.description,
                risk_level=risk_level,
                guardrail_reason=reason,
                estimated_daily_minutes=step.estimated_daily_minutes,
                estimated_weekly_hours_saved=saved,
                recommended_action=recommend_action_for_risk(risk_level, step.title),
            )
        )

    # Hard ROI invariant: saved hours can never exceed 90% of manual hours or total hours.
    max_possible_saved = round(total_manual_hours_weekly * 0.90, 2)
    bounded_saved = round(min(raw_saved_weekly, max_possible_saved, total_manual_hours_weekly), 2)

    # Readiness score blends automation share and safe guardrail coverage.
    auto_ratio = sum(
        1.0 if s.risk_level == RiskLevel.AUTO_FULL else 0.65 if s.risk_level == RiskLevel.AI_ASSIST_REVIEW else 0.30
        for s in classified
    ) / max(len(classified), 1)
    readiness_score = max(25, min(95, int(round(auto_ratio * 95))))

    return classified, readiness_score, bounded_saved
