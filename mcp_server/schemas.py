"""Strict Pydantic schemas and recoverable error contracts for FlowLens AI tools."""

from __future__ import annotations

from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, Field


class RoleType(str, Enum):
    WHATSAPP_SELLER = "whatsapp_seller"
    FREELANCER = "freelancer"
    CREATOR = "creator"
    STUDENT = "student"
    LOCAL_OPS = "local_ops"


class VolumeTier(str, Enum):
    LOW_5_15 = "low_5_15"
    MEDIUM_15_50 = "medium_15_50"
    HIGH_50_PLUS = "high_50_plus"


class RiskLevel(str, Enum):
    AUTO_FULL = "AUTO_FULL"
    AI_ASSIST_REVIEW = "AI_ASSIST_REVIEW"
    HUMAN_GATE = "HUMAN_GATE"


class ToolError(BaseModel):
    """Structured error returned so AI agents can recover cleanly."""

    ok: Literal[False] = False
    error_code: str
    message: str
    recovery_hint: str


class DecomposeInput(BaseModel):
    role: RoleType = Field(description="Primary user persona or workflow domain.")
    selected_tasks: list[str] = Field(
        default_factory=list,
        description="Task chip IDs or labels tapped by the user.",
    )
    volume_tier: VolumeTier = Field(
        default=VolumeTier.MEDIUM_15_50,
        description="Daily repetition volume tier.",
    )
    tools_used: list[str] = Field(
        default_factory=list,
        description="Tools currently used (e.g., whatsapp, sheets, email, notion).",
    )
    custom_note: str = Field(
        default="",
        max_length=1500,
        description="Optional plain-text workflow description.",
    )


class WorkflowStep(BaseModel):
    step_id: str
    title: str
    description: str
    estimated_daily_minutes: float = Field(ge=1.0, le=480.0)
    source_tag: str = Field(default="custom")


class DecomposeSuccess(BaseModel):
    ok: Literal[True] = True
    role: RoleType
    workflow_title: str
    volume_tier: VolumeTier
    daily_multiplier: float
    total_manual_hours_weekly: float
    tools_used: list[str]
    steps: list[WorkflowStep]


class ClassifiedStep(BaseModel):
    step_id: str
    title: str
    description: str
    risk_level: RiskLevel
    guardrail_reason: str
    estimated_daily_minutes: float
    estimated_weekly_hours_saved: float
    recommended_action: str


class ClassifyRisksInput(BaseModel):
    steps: list[WorkflowStep] = Field(min_length=1)
    total_manual_hours_weekly: float = Field(gt=0.0)


class ClassifyRisksSuccess(BaseModel):
    ok: Literal[True] = True
    readiness_score: int = Field(ge=0, le=100)
    total_manual_hours_weekly: float
    hours_saved_weekly: float
    auto_full_count: int
    ai_assist_count: int
    human_gate_count: int
    classified_steps: list[ClassifiedStep]


class StepPromptItem(BaseModel):
    step_id: str
    step_title: str
    risk_level: RiskLevel
    prompt_text: str


class BuildBlueprintInput(BaseModel):
    role: RoleType
    workflow_title: str
    tools_used: list[str] = Field(default_factory=list)
    classified_steps: list[ClassifiedStep] = Field(min_length=1)


class BlueprintSuccess(BaseModel):
    ok: Literal[True] = True
    sheet_columns: list[str]
    step_prompts: list[StepPromptItem]
    n8n_workflow_json: dict[str, Any]
    markdown_sop: str


class SearchBlueprintsInput(BaseModel):
    role: str = Field(default="all", description="Filter by role or 'all'.")
    query: str = Field(default="", max_length=200, description="Keyword search query.")
    limit: int = Field(default=10, ge=1, le=50)
