import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from api.agent_runner import run_sandbox_extractor, run_workflow_audit
from api.db import (
    DB_SCHEMA,
    get_audit_by_id,
    get_conn,
    get_database_url,
    init_tables,
    publish_audit_to_library,
    record_payment_status,
    seed_public_blueprints_if_empty,
    upsert_pi_user,
    upvote_blueprint,
)
from api.pi_client import (
    approve_pi_payment,
    complete_pi_payment,
    get_pi_api_key,
    verify_pi_access_token,
)
from mcp_server.schemas import DecomposeInput, RoleType, SearchBlueprintsInput, VolumeTier
from mcp_server.server import mcp
from mcp_server.tools import (
    PRESET_SCENARIOS,
    ROLE_CATALOG,
    TOOL_OPTIONS,
    search_community_blueprints_tool,
)

app = FastAPI(
    title="FlowLens AI API",
    version="1.0.0",
    docs_url="/api/py/docs",
    openapi_url="/api/py/openapi.json",
)


class SandboxExtractRequest(BaseModel):
    sample_text: str = Field(min_length=1, max_length=1500)
    sheet_columns: list[str] = Field(min_length=1, max_length=20)


class PiAuthRequest(BaseModel):
    access_token: str = Field(min_length=1)


class PublishRequest(BaseModel):
    user_id: int | None = None


class UpvoteRequest(BaseModel):
    user_id: int | None = None


class PaymentApproveRequest(BaseModel):
    payment_id: str = Field(min_length=1)
    audit_id: int | None = None
    user_id: int | None = None
    amount_pi: float = Field(default=0.05, gt=0)


class PaymentCompleteRequest(BaseModel):
    payment_id: str = Field(min_length=1)
    txid: str = Field(min_length=1)
    audit_id: int | None = None
    user_id: int | None = None


def _build_seed_blueprints() -> list[dict]:
    """Create deterministic public starter blueprints from presets without burning LLM quota."""
    seeds = []
    for preset in PRESET_SCENARIOS:
        payload = DecomposeInput(
            role=RoleType(preset["role"]),
            selected_tasks=preset["selected_tasks"],
            volume_tier=VolumeTier(preset["volume_tier"]),
            tools_used=preset["tools_used"],
            custom_note=preset["custom_note"],
        )
        # Run deterministic pipeline without calling external Gemini API during seed.
        from mcp_server.tools import (
            build_automation_blueprint_tool,
            classify_step_risks_tool,
            decompose_workflow_tool,
        )
        from mcp_server.schemas import BuildBlueprintInput, ClassifyRisksInput

        dec = decompose_workflow_tool(payload)
        cls = classify_step_risks_tool(
            ClassifyRisksInput(steps=dec.steps, total_manual_hours_weekly=dec.total_manual_hours_weekly)
        )
        bp = build_automation_blueprint_tool(
            BuildBlueprintInput(
                role=dec.role,
                workflow_title=dec.workflow_title,
                tools_used=dec.tools_used,
                classified_steps=cls.classified_steps,
            )
        )
        audit_result = {
            "workflow_title": dec.workflow_title,
            "role": dec.role.value,
            "volume_tier": dec.volume_tier.value,
            "tools_used": dec.tools_used,
            "readiness_score": cls.readiness_score,
            "total_manual_hours_weekly": cls.total_manual_hours_weekly,
            "hours_saved_weekly": cls.hours_saved_weekly,
            "counts": {
                "auto_full": cls.auto_full_count,
                "ai_assist": cls.ai_assist_count,
                "human_gate": cls.human_gate_count,
            },
            "executive_summary": (
                f"Community template for {preset['label']}: saves ~{cls.hours_saved_weekly} hrs/week "
                f"with {cls.human_gate_count} protected human approval gate(s)."
            ),
            "quick_win": f"Start by automating '{cls.classified_steps[0].title}'.",
            "sample_messy_input": f"Sample messy message for {preset['label']} workflow testing.",
            "classified_steps": [s.model_dump(mode="json") for s in cls.classified_steps],
            "sheet_columns": bp.sheet_columns,
            "step_prompts": [p.model_dump(mode="json") for p in bp.step_prompts],
        }
        seeds.append(
            {
                "role": dec.role.value,
                "title": preset["label"],
                "input_payload": payload.model_dump(mode="json"),
                "audit_result": audit_result,
                "pro_pack": {
                    "n8n_workflow_json": bp.n8n_workflow_json,
                    "markdown_sop": bp.markdown_sop,
                },
                "readiness_score": cls.readiness_score,
                "hours_saved_weekly": cls.hours_saved_weekly,
            }
        )
    return seeds


def check_database_status() -> dict:
    """Verify PostgreSQL connectivity when DATABASE_URL is configured."""
    if not get_database_url():
        return {
            "configured": False,
            "connected": False,
            "schema": DB_SCHEMA,
            "detail": "DATABASE_URL not set yet",
        }

    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1;")
                cur.fetchone()
        return {
            "configured": True,
            "connected": True,
            "schema": DB_SCHEMA,
            "detail": f"PostgreSQL connected ({DB_SCHEMA} schema)",
        }
    except Exception as exc:
        return {
            "configured": True,
            "connected": False,
            "schema": DB_SCHEMA,
            "detail": str(exc),
        }


@app.get("/api/py/health")
def health_check() -> dict:
    """Return service, Gemini/Pi config flags, and database health status."""
    db_status = check_database_status()
    return {
        "status": "ok",
        "app": "FlowLens AI",
        "version": "1.0.0",
        "backend": "FastAPI (Python)",
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
        "pi_api_configured": bool(get_pi_api_key()),
        "database": db_status,
    }


@app.get("/api/py/presets")
def get_presets() -> dict:
    """Return the 3-tap configurator catalog and 1-tap instant presets."""
    return {
        "ok": True,
        "roles": ROLE_CATALOG,
        "tools": TOOL_OPTIONS,
        "presets": PRESET_SCENARIOS,
    }


@app.post("/api/py/init-db")
def bootstrap_database() -> dict:
    """Idempotently create the active schema and fl_* tables."""
    result = init_tables(force=True)
    return {"ok": True, **result}


@app.post("/api/py/audit")
def create_workflow_audit(payload: DecomposeInput) -> dict:
    """Run the 4-step MCP tool + guardrail + Gemini pipeline and persist the audit."""
    result = run_workflow_audit(payload, persist=True)
    if not result.get("ok"):
        raise HTTPException(status_code=400, detail=result)
    return result


@app.get("/api/py/audits/{audit_id}")
def fetch_workflow_audit(audit_id: int) -> dict:
    """Retrieve a saved workflow audit by ID."""
    record = get_audit_by_id(audit_id)
    if not record:
        raise HTTPException(status_code=404, detail={"ok": False, "message": "Audit not found"})
    return {"ok": True, "record": record}


@app.post("/api/py/audits/{audit_id}/publish")
def publish_audit(audit_id: int, payload: PublishRequest | None = None) -> dict:
    """Publish a workflow audit to the public Community Blueprint Library."""
    updated = publish_audit_to_library(audit_id, user_id=payload.user_id if payload else None)
    if not updated:
        raise HTTPException(status_code=404, detail={"ok": False, "message": "Audit not found"})
    return {"ok": True, **updated}


@app.post("/api/py/audits/{audit_id}/upvote")
def upvote_audit(audit_id: int, payload: UpvoteRequest | None = None) -> dict:
    """Upvote a public community blueprint."""
    result = upvote_blueprint(audit_id, user_id=payload.user_id if payload else None)
    return result


@app.post("/api/py/sandbox-test")
def test_live_extractor(payload: SandboxExtractRequest) -> dict:
    """Run a live single-shot extraction test using the audit's tracking schema."""
    return run_sandbox_extractor(payload.sample_text, payload.sheet_columns)


@app.get("/api/py/library")
def list_library_blueprints(role: str = "all", query: str = "", limit: int = 12) -> dict:
    """Browse public community blueprints stored in Neon PostgreSQL."""
    try:
        seed_public_blueprints_if_empty(_build_seed_blueprints)
    except Exception:
        pass
    return search_community_blueprints_tool(
        SearchBlueprintsInput(role=role, query=query, limit=limit)
    )


@app.post("/api/py/auth/pi")
async def pi_authenticate(payload: PiAuthRequest) -> dict:
    """Verify Pi Browser accessToken with /v2/me and upsert Pioneer in PostgreSQL."""
    verified = await verify_pi_access_token(payload.access_token)
    if not verified.get("ok"):
        raise HTTPException(status_code=401, detail=verified)

    user = upsert_pi_user(verified["uid"], verified["username"])
    return {"ok": True, "user": user}


@app.post("/api/py/payments/approve")
async def pi_payment_approve(payload: PaymentApproveRequest) -> dict:
    """Approve a Pi U2A payment on the server before the user signs in Pi Wallet."""
    res = await approve_pi_payment(payload.payment_id)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res)

    record = record_payment_status(
        payment_id=payload.payment_id,
        status="approved",
        amount_pi=payload.amount_pi,
        user_id=payload.user_id,
        audit_id=payload.audit_id,
    )
    return {"ok": True, "record": record}


@app.post("/api/py/payments/complete")
async def pi_payment_complete(payload: PaymentCompleteRequest) -> dict:
    """Complete a signed Pi U2A payment on the server and unlock the Pro Pack."""
    res = await complete_pi_payment(payload.payment_id, payload.txid)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res)

    record = record_payment_status(
        payment_id=payload.payment_id,
        status="completed",
        user_id=payload.user_id,
        audit_id=payload.audit_id,
        txid=payload.txid,
    )
    return {"ok": True, "record": record}


@app.get("/api/py/mcp-info")
def get_mcp_manifest() -> dict:
    """Expose available MCP tools metadata for developers and reviewers."""
    tools = [
        {"name": name, "description": (tool.description or "").strip()}
        for name, tool in mcp._tool_manager._tools.items()
    ]
    return {"ok": True, "server_name": "FlowLens AI", "transport": "stdio / mcp 2.x", "tools": tools}
