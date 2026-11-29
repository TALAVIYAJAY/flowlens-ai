import os
from fastapi import FastAPI

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from api.db import DB_SCHEMA, get_conn, get_database_url, init_tables
from mcp_server.tools import PRESET_SCENARIOS, ROLE_CATALOG, TOOL_OPTIONS

app = FastAPI(
    title="FlowLens AI API",
    version="0.2.0",
    docs_url="/api/py/docs",
    openapi_url="/api/py/openapi.json",
)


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
