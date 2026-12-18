"""FastAPI + Remote MCP JSON-RPC + LangGraph UrbanTwin Backend."""

from __future__ import annotations

import json
import os
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from api.agent_runner import analyze_site_async, build_seed_sites, run_watchdog_sweep_async
from api.db import (
    DB_SCHEMA,
    create_site_monitor,
    get_conn,
    get_database_url,
    get_mlops_summary,
    get_site_by_id,
    init_tables,
    list_monitors,
    list_recent_sweeps,
    publish_site_to_library,
    record_payment_status,
    seed_public_sites_if_empty,
    upsert_pi_user,
    upvote_site,
)
from api.pi_client import (
    approve_pi_payment,
    complete_pi_payment,
    get_pi_api_key,
    verify_pi_access_token,
)
from mcp_server.rag import ensure_benchmarks_seeded
from mcp_server.schemas import AnalyzeSiteRequest
from mcp_server.tools import (
    BUSINESS_OPTIONS,
    MCP_TOOL_REGISTRY,
    SHOWCASE_CITIES,
    geocode_city_async,
    retrieve_hybrid_benchmarks_tool,
    scan_urban_site_async,
    score_site_viability_tool,
    search_community_sites_tool,
)

app = FastAPI(
    title="FlowLens UrbanTwin — AI Micro-Location, ML & LangGraph MCP API",
    version="3.0.0",
    docs_url="/api/py/docs",
    openapi_url="/api/py/openapi.json",
)


class MonitorCreateRequest(BaseModel):
    site_id: int
    user_id: int | None = None
    last_competitor_count: int = 0
    last_score: int = 75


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


@app.get("/api/py/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "FlowLens UrbanTwin",
        "version": "3.0.0",
        "db_configured": bool(get_database_url()),
        "db_schema": DB_SCHEMA,
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
        "pi_api_configured": bool(get_pi_api_key()),
        "mcp_endpoint": "/api/py/mcp",
        "mcp_tools": [t["name"] for t in MCP_TOOL_REGISTRY],
    }


@app.get("/api/py/presets")
def get_presets() -> dict[str, Any]:
    if get_database_url():
        try:
            ensure_benchmarks_seeded()
            seed_public_sites_if_empty(build_seed_sites)
        except Exception:
            pass
    return {
        "ok": True,
        "showcase_cities": SHOWCASE_CITIES,
        "business_options": BUSINESS_OPTIONS,
        "monitors": list_monitors(limit=6),
        "mlops": get_mlops_summary(),
    }


@app.post("/api/py/init-db")
def initialize_database(force: bool = False) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    info = init_tables(force=force)
    vecs = ensure_benchmarks_seeded()
    seeded = seed_public_sites_if_empty(build_seed_sites)
    return {"ok": True, **info, "benchmark_docs": vecs, "seeded_public_sites": seeded}


@app.post("/api/py/analyze")
async def analyze_urban_location(req: AnalyzeSiteRequest) -> Any:
    result = await analyze_site_async(
        city=req.city,
        business_type=req.business_type.value,
        latitude=req.latitude,
        longitude=req.longitude,
        label=req.label,
        workspace_id=req.workspace_id,
        user_id=req.user_id,
        publish=req.publish,
        skip_llm=req.skip_llm,
        save=True,
    )
    if not result.get("ok"):
        return JSONResponse(status_code=400, content=result)
    return result


@app.get("/api/py/sites/{site_id}")
def get_site(site_id: int) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    row = get_site_by_id(site_id)
    if not row:
        raise HTTPException(status_code=404, detail="Site dossier not found.")
    return {"ok": True, "site": row}


@app.post("/api/py/sites/{site_id}/publish")
def publish_site(site_id: int, req: PublishRequest | None = None) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    updated = publish_site_to_library(site_id, req.user_id if req else None)
    if not updated:
        raise HTTPException(status_code=404, detail="Site dossier not found.")
    return {"ok": True, "site": updated}


@app.post("/api/py/sites/{site_id}/upvote")
def upvote_public_site(site_id: int, req: UpvoteRequest | None = None) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    result = upvote_site(site_id, req.user_id if req else None)
    return {"ok": True, **result}


@app.get("/api/py/library")
def get_community_library(q: str = "", limit: int = 12) -> dict[str, Any]:
    if not get_database_url():
        seeds = build_seed_sites()
        filtered = [
            {"id": idx + 1, "upvotes": 5 - idx, "author_username": "urbantwin_analyst", **s}
            for idx, s in enumerate(seeds)
            if not q.strip() or q.strip().lower() in (s["city"] + " " + s["label"] + " " + s["business_type"]).lower()
        ]
        return {"ok": True, "items": filtered[:limit]}

    ensure_benchmarks_seeded()
    seed_public_sites_if_empty(build_seed_sites)
    data = search_community_sites_tool(query=q, limit=min(max(limit, 1), 30))
    return {"ok": True, "items": data["sites"]}


@app.post("/api/py/monitors")
def register_watchdog_monitor(req: MonitorCreateRequest) -> dict[str, Any]:
    if not get_database_url():
        return {
            "ok": True,
            "monitor": {
                "id": 0,
                "site_id": req.site_id,
                "alert_status": "CLEAR",
                "last_alert_message": "Watchdog preview active (connect DATABASE_URL to persist).",
            },
        }
    mon = create_site_monitor(
        site_id=req.site_id,
        user_id=req.user_id,
        last_competitor_count=req.last_competitor_count,
        last_score=req.last_score,
    )
    return {"ok": True, "monitor": mon}


@app.get("/api/py/monitors")
def get_watchdog_monitors() -> dict[str, Any]:
    return {
        "ok": True,
        "monitors": list_monitors(limit=12),
        "recent_sweeps": list_recent_sweeps(limit=8),
    }


@app.get("/api/py/agent/tick")
@app.post("/api/py/agent/tick")
async def trigger_watchdog_sweep(source: str = "manual") -> dict[str, Any]:
    return await run_watchdog_sweep_async(trigger_source=source)


@app.get("/api/py/mlops")
def mlops_telemetry() -> dict[str, Any]:
    return {"ok": True, **get_mlops_summary()}


@app.post("/api/py/auth/pi")
async def authenticate_pi_user(req: PiAuthRequest) -> dict[str, Any]:
    if not get_pi_api_key():
        raise HTTPException(
            status_code=503,
            detail={
                "error_code": "PI_API_KEY_MISSING",
                "message": "Server PI_API_KEY is not configured.",
            },
        )
    pi_profile = await verify_pi_access_token(req.access_token)
    if not pi_profile.get("ok"):
        raise HTTPException(status_code=401, detail=pi_profile)
    user = upsert_pi_user(pi_profile["uid"], pi_profile["username"])
    return {"ok": True, "user": user}


@app.post("/api/py/payments/approve")
async def approve_payment_endpoint(req: PaymentApproveRequest) -> dict[str, Any]:
    if not get_pi_api_key():
        raise HTTPException(
            status_code=503,
            detail={"error_code": "PI_API_KEY_MISSING", "message": "Server PI_API_KEY is not configured."},
        )
    if get_database_url():
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    f"SELECT status FROM {DB_SCHEMA}.fl_payments WHERE payment_id = %s",
                    (req.payment_id,),
                )
                row = cur.fetchone()
                if row and row[0] in {"approved", "completed"}:
                    return {"ok": True, "already_processed": True, "status": row[0]}

    pi_resp = await approve_pi_payment(req.payment_id)
    if not pi_resp.get("ok"):
        raise HTTPException(status_code=502, detail=pi_resp)
    if get_database_url():
        record_payment_status(
            payment_id=req.payment_id,
            status="approved",
            amount_pi=req.amount_pi,
            user_id=req.user_id,
            audit_id=req.audit_id,
        )
    return {"ok": True, "pi": pi_resp}


@app.post("/api/py/payments/complete")
async def complete_payment_endpoint(req: PaymentCompleteRequest) -> dict[str, Any]:
    if not get_pi_api_key():
        raise HTTPException(
            status_code=503,
            detail={"error_code": "PI_API_KEY_MISSING", "message": "Server PI_API_KEY is not configured."},
        )
    pi_resp = await complete_pi_payment(req.payment_id, req.txid)
    if not pi_resp.get("ok"):
        raise HTTPException(status_code=502, detail=pi_resp)
    if get_database_url():
        record_payment_status(
            payment_id=req.payment_id,
            status="completed",
            txid=req.txid,
            user_id=req.user_id,
            audit_id=req.audit_id,
        )
    return {"ok": True, "pi": pi_resp}


@app.get("/api/py/mcp-info")
def mcp_info() -> dict[str, Any]:
    return {
        "ok": True,
        "protocol": "JSON-RPC 2.0 (Model Context Protocol)",
        "protocol_version": "2024-11-05",
        "endpoint": "/api/py/mcp",
        "transport": "Streamable HTTP JSON-RPC",
        "tools": MCP_TOOL_REGISTRY,
    }


@app.post("/api/py/mcp")
async def remote_mcp_jsonrpc(request: Request) -> JSONResponse:
    """Stateless Remote MCP JSON-RPC 2.0 endpoint."""
    try:
        body = await request.json()
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}},
        )

    req_id = body.get("id")
    method = str(body.get("method") or "")
    params = body.get("params") or {}

    if method == "initialize":
        return JSONResponse(
            content={
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {"name": "FlowLens UrbanTwin Remote MCP", "version": "3.0.0"},
                },
            }
        )

    if method == "notifications/initialized":
        return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "result": {}})

    if method == "tools/list":
        return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "result": {"tools": MCP_TOOL_REGISTRY}})

    if method == "tools/call":
        tool_name = str(params.get("name") or "")
        args = params.get("arguments") or {}
        try:
            if tool_name == "geocode_city":
                res = await geocode_city_async(str(args.get("city_query", "")))
                payload = res.model_dump()
            elif tool_name == "scan_urban_site":
                res = await scan_urban_site_async(
                    city_name=str(args.get("city_name", "")),
                    business_type=str(args.get("business_type", "cafe")),
                    latitude=float(args.get("latitude", 0.0)),
                    longitude=float(args.get("longitude", 0.0)),
                    radius_m=int(args.get("radius_m") or 1200),
                )
                payload = res.model_dump()
            elif tool_name == "score_site_viability_ml":
                payload = score_site_viability_tool(
                    business_type=str(args.get("business_type", "cafe")),
                    competitor_count=int(args.get("competitor_count", 0)),
                    nearest_competitor_m=int(args.get("nearest_competitor_m", 500)),
                    demand_anchor_count=int(args.get("demand_anchor_count", 0)),
                    transit_count=int(args.get("transit_count", 0)),
                    rain_probability_avg=int(args.get("rain_probability_avg", 15)),
                )
            elif tool_name == "retrieve_hybrid_benchmarks":
                payload = retrieve_hybrid_benchmarks_tool(
                    business_type=str(args.get("business_type", "cafe")),
                    cluster_label=str(args.get("cluster_label", "Balanced Growth Hub")),
                    saturation_pct=int(args.get("saturation_pct", 40)),
                    rain_pct=int(args.get("rain_pct", 15)),
                    limit=int(args.get("limit") or 3),
                )
            elif tool_name == "search_community_sites":
                payload = search_community_sites_tool(
                    query=str(args.get("query") or ""),
                    limit=int(args.get("limit") or 12),
                )
            else:
                return JSONResponse(
                    content={
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "error": {"code": -32601, "message": f"Unknown tool: {tool_name}"},
                    }
                )
        except Exception as exc:
            return JSONResponse(
                content={
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{"type": "text", "text": json.dumps({"ok": False, "error": str(exc)})}],
                        "isError": True,
                    },
                }
            )

        safe_payload = jsonable_encoder(payload)
        return JSONResponse(
            content={
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(safe_payload)}],
                    "structuredContent": safe_payload,
                    "isError": not bool(safe_payload.get("ok", True)),
                },
            }
        )

    return JSONResponse(
        content={"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}
    )
