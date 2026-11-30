import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from api.agent_runner import run_sandbox_extractor, run_workflow_audit
from api.db import DB_SCHEMA, get_audit_by_id, get_conn, get_database_url, init_tables
from mcp_server.schemas import DecomposeInput, SearchBlueprintsInput
from mcp_server.server import mcp
from mcp_server.tools import (
    PRESET_SCENARIOS,
    ROLE_CATALOG,
    TOOL_OPTIONS,
    search_community_blueprints_tool,
)

app = FastAPI(
    title="FlowLens AI API",
    version="0.3.0",
    docs_url="/api/py/docs",
    openapi_url="/api/py/openapi.json",
)


class SandboxExtractRequest(BaseModel):
    sample_text: str = Field(min_length=1, max_length=1500)
    sheet_columns: list[str] = Field(min_length=1, max_length=20)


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
    """Return service, Gemini config flag, and database health status."""
    db_status = check_database_status()
    return {
        "status": "ok",
        "app": "FlowLens AI",
        "backend": "FastAPI (Python)",
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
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


@app.post("/api/py/sandbox-test")
def test_live_extractor(payload: SandboxExtractRequest) -> dict:
    """Run a live single-shot extraction test using the audit's tracking schema."""
    return run_sandbox_extractor(payload.sample_text, payload.sheet_columns)


@app.get("/api/py/library")
def list_library_blueprints(role: str = "all", query: str = "", limit: int = 10) -> dict:
    """Browse public community blueprints stored in Neon PostgreSQL."""
    return search_community_blueprints_tool(
        SearchBlueprintsInput(role=role, query=query, limit=limit)
    )


@app.get("/api/py/mcp-info")
def get_mcp_manifest() -> dict:
    """Expose available MCP tools metadata for developers and reviewers."""
    tools = [
        {"name": name, "description": (tool.description or "").strip()}
        for name, tool in mcp._tool_manager._tools.items()
    ]
    return {"ok": True, "server_name": "FlowLens AI", "transport": "stdio / mcp 2.x", "tools": tools}
