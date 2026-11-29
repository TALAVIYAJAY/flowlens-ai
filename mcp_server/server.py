"""MCPServer exposing FlowLens AI typed tools over Model Context Protocol."""

from __future__ import annotations

from typing import Any

from mcp.server.mcpserver import MCPServer

from mcp_server.schemas import (
    BuildBlueprintInput,
    ClassifiedStep,
    ClassifyRisksInput,
    DecomposeInput,
    RoleType,
    SearchBlueprintsInput,
    VolumeTier,
    WorkflowStep,
)
from mcp_server.tools import (
    build_automation_blueprint_tool,
    classify_step_risks_tool,
    decompose_workflow_tool,
    search_community_blueprints_tool,
)

mcp = MCPServer("FlowLens AI")


@mcp.tool()
def decompose_workflow(
    role: RoleType,
    selected_tasks: list[str] | None = None,
    volume_tier: VolumeTier = VolumeTier.MEDIUM_15_50,
    tools_used: list[str] | None = None,
    custom_note: str = "",
) -> dict[str, Any]:
    """Decompose 3-tap user choices and optional messy notes into normalized workflow steps.

    Returns a recoverable WORKFLOW_TOO_VAGUE error when fewer than 2 actionable steps exist.
    """
    payload = DecomposeInput(
        role=role,
        selected_tasks=selected_tasks or [],
        volume_tier=volume_tier,
        tools_used=tools_used or [],
        custom_note=custom_note,
    )
    return decompose_workflow_tool(payload).model_dump(mode="json")


@mcp.tool()
def classify_step_risks(
    steps: list[WorkflowStep],
    total_manual_hours_weekly: float,
) -> dict[str, Any]:
    """Classify steps into AUTO_FULL, AI_ASSIST_REVIEW, or HUMAN_GATE with bounded ROI math."""
    payload = ClassifyRisksInput(
        steps=steps,
        total_manual_hours_weekly=total_manual_hours_weekly,
    )
    return classify_step_risks_tool(payload).model_dump(mode="json")


@mcp.tool()
def build_automation_blueprint(
    role: RoleType,
    workflow_title: str,
    classified_steps: list[ClassifiedStep],
    tools_used: list[str] | None = None,
) -> dict[str, Any]:
    """Generate copy-paste prompts, sheet columns, n8n-compatible JSON, and Markdown SOP."""
    payload = BuildBlueprintInput(
        role=role,
        workflow_title=workflow_title,
        tools_used=tools_used or [],
        classified_steps=classified_steps,
    )
    return build_automation_blueprint_tool(payload).model_dump(mode="json")


@mcp.tool()
def search_community_blueprints(
    role: str = "all",
    query: str = "",
    limit: int = 10,
) -> dict[str, Any]:
    """Search public community-shared FlowLens automation blueprints in PostgreSQL."""
    payload = SearchBlueprintsInput(role=role, query=query, limit=limit)
    return search_community_blueprints_tool(payload)


if __name__ == "__main__":
    mcp.run()
