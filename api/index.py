from __future__ import annotations

import json
import os
import secrets
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from api.agent_runner import build_seed_trips, explore_destination_async
from api.db import (
    DB_SCHEMA,
    create_booking_record,
    get_conn,
    get_database_url,
    get_trip_by_id,
    init_tables,
    publish_trip_to_library,
    record_payment_status,
    seed_public_trips_if_empty,
    upsert_pi_user,
    upvote_trip,
)
from api.pi_client import (
    approve_pi_payment,
    complete_pi_payment,
    get_pi_api_key,
    verify_pi_access_token,
)
from mcp_server.tools import (
    INTEREST_OPTIONS,
    MCP_TOOL_REGISTRY,
    SHOWCASE_CITIES,
    fetch_real_places_async,
    generate_landmark_3d_blueprint_tool,
    geocode_destination_async,
    get_live_weather_async,
    search_community_trips_tool,
    validate_route_flow_tool,
)

app = FastAPI(
    title="FlowLens AI — 3D Travel Lens & MCP API",
    version="2.0.0",
    docs_url="/api/py/docs",
    openapi_url="/api/py/openapi.json",
)


class ExploreRequest(BaseModel):
    destination: str = Field(min_length=2, max_length=80)
    days: int = Field(default=2, ge=1, le=5)
    interests: list[str] = Field(default_factory=lambda: ["Culture & Landmarks", "Food & Cafes"], max_length=6)
    pace: str = Field(default="balanced", max_length=24)
    user_id: int | None = None
    publish: bool = False
    skip_llm: bool = False


class BookingPreviewRequest(BaseModel):
    trip_id: int | None = None
    user_id: int | None = None
    experience_title: str = Field(min_length=2, max_length=160)
    city: str = Field(min_length=2, max_length=80)
    amount_pi: float = Field(default=0.05, gt=0)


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
        "service": "FlowLens AI",
        "version": "2.0.0",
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
            seed_public_trips_if_empty(build_seed_trips)
        except Exception:
            pass
    return {
        "ok": True,
        "showcase_cities": SHOWCASE_CITIES,
        "interests": INTEREST_OPTIONS,
        "pace_options": ["relaxed", "balanced", "packed"],
    }


@app.post("/api/py/init-db")
def initialize_database(force: bool = False) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    info = init_tables(force=force)
    seeded = seed_public_trips_if_empty(build_seed_trips)
    return {"ok": True, **info, "seeded_public_trips": seeded}


@app.post("/api/py/explore")
async def explore_city(req: ExploreRequest) -> Any:
    result = await explore_destination_async(
        destination=req.destination,
        days=req.days,
        interests=req.interests,
        pace=req.pace,
        user_id=req.user_id,
        publish=req.publish,
        skip_llm=req.skip_llm,
        save=True,
    )
    if not result.get("ok"):
        return JSONResponse(status_code=400, content=result)
    return result


@app.get("/api/py/trips/{trip_id}")
def get_trip(trip_id: int) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    row = get_trip_by_id(trip_id)
    if not row:
        raise HTTPException(status_code=404, detail="Trip not found.")
    return {"ok": True, "trip": row}


@app.post("/api/py/trips/{trip_id}/publish")
def publish_trip(trip_id: int, req: PublishRequest | None = None) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    updated = publish_trip_to_library(trip_id, req.user_id if req else None)
    if not updated:
        raise HTTPException(status_code=404, detail="Trip not found.")
    return {"ok": True, "trip": updated}


@app.post("/api/py/trips/{trip_id}/upvote")
def upvote_public_trip(trip_id: int, req: UpvoteRequest | None = None) -> dict[str, Any]:
    if not get_database_url():
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured.")
    result = upvote_trip(trip_id, req.user_id if req else None)
    return {"ok": True, **result}


@app.get("/api/py/library")
def get_community_library(q: str = "", limit: int = 12) -> dict[str, Any]:
    if not get_database_url():
        seeds = build_seed_trips()
        filtered = [
            {
                "id": idx + 1,
                "city": s["city"],
                "country": s["country"],
                "title": s["title"],
                "days": s["days"],
                "interests": s["interests"],
                "readiness_score": s["readiness_score"],
                "total_distance_km": s["total_distance_km"],
                "upvotes": 4 - idx,
                "trip_data": s["trip_data"],
                "author_username": "flowlens_curator",
            }
            for idx, s in enumerate(seeds)
            if not q.strip() or q.strip().lower() in (s["city"] + " " + s["title"]).lower()
        ]
        return {"ok": True, "items": filtered[:limit]}

    seed_public_trips_if_empty(build_seed_trips)
    data = search_community_trips_tool(query=q, limit=min(max(limit, 1), 30))
    return {"ok": True, "items": data["trips"]}


@app.post("/api/py/bookings/preview")
def create_demo_booking(req: BookingPreviewRequest) -> dict[str, Any]:
    code = f"FL-{secrets.token_hex(3).upper()}"
    if get_database_url():
        booking = create_booking_record(
            booking_code=code,
            trip_id=req.trip_id,
            user_id=req.user_id,
            experience_title=req.experience_title,
            city=req.city,
            amount_pi=req.amount_pi,
            status="reserved_demo",
        )
    else:
        booking = {
            "id": 0,
            "booking_code": code,
            "experience_title": req.experience_title,
            "city": req.city,
            "amount_pi": req.amount_pi,
            "status": "reserved_demo",
        }
    return {
        "ok": True,
        "booking": booking,
        "mode": "testnet_demo",
        "note": "Testnet Experience Pass reserved. Live Pi wallet settlement activates when PI_API_KEY is configured.",
    }


@app.post("/api/py/auth/pi")
async def authenticate_pi_user(req: PiAuthRequest) -> dict[str, Any]:
    if not get_pi_api_key():
        raise HTTPException(
            status_code=503,
            detail={
                "error_code": "PI_API_KEY_MISSING",
                "message": "Server PI_API_KEY is not configured yet. Testnet Demo mode works without Pi Developer Portal credentials.",
            },
        )
    pi_profile = await verify_pi_access_token(req.access_token)
    user = upsert_pi_user(pi_profile["uid"], pi_profile["username"])
    return {"ok": True, "user": user}


@app.post("/api/py/payments/approve")
async def approve_payment_endpoint(req: PaymentApproveRequest) -> dict[str, Any]:
    if not get_pi_api_key():
        raise HTTPException(
            status_code=503,
            detail={
                "error_code": "PI_API_KEY_MISSING",
                "message": "Server PI_API_KEY is not configured yet. Real Pi approval activates in Phase 2.",
            },
        )
    if get_database_url():
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT status FROM fl_payments WHERE payment_id = %s",
                    (req.payment_id,),
                )
                row = cur.fetchone()
                if row and row[0] in {"approved", "completed"}:
                    return {"ok": True, "already_processed": True, "status": row[0]}

    pi_resp = await approve_pi_payment(req.payment_id)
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
            detail={
                "error_code": "PI_API_KEY_MISSING",
                "message": "Server PI_API_KEY is not configured yet. Real Pi settlement activates in Phase 2.",
            },
        )
    pi_resp = await complete_pi_payment(req.payment_id, req.txid)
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
    """Stateless Remote MCP JSON-RPC 2.0 server endpoint."""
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
                    "serverInfo": {"name": "FlowLens AI Remote MCP", "version": "2.0.0"},
                },
            }
        )

    if method == "notifications/initialized":
        return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "result": {}})

    if method == "tools/list":
        return JSONResponse(
            content={
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {"tools": MCP_TOOL_REGISTRY},
            }
        )

    if method == "tools/call":
        tool_name = str(params.get("name") or "")
        args = params.get("arguments") or {}
        try:
            if tool_name == "geocode_destination":
                res = await geocode_destination_async(str(args.get("city_query", "")))
                payload = res.model_dump()
            elif tool_name == "fetch_real_places":
                res = await fetch_real_places_async(
                    city_name=str(args.get("city_name", "")),
                    latitude=float(args.get("latitude", 0.0)),
                    longitude=float(args.get("longitude", 0.0)),
                    interests=args.get("interests") or [],
                    limit=int(args.get("limit") or 10),
                )
                payload = res.model_dump()
            elif tool_name == "get_live_weather":
                res = await get_live_weather_async(
                    latitude=float(args.get("latitude", 0.0)),
                    longitude=float(args.get("longitude", 0.0)),
                    days=int(args.get("days") or 3),
                )
                payload = res.model_dump()
            elif tool_name == "validate_route_flow":
                res = validate_route_flow_tool(
                    city_center_lat=float(args.get("city_center_lat", 0.0)),
                    city_center_lng=float(args.get("city_center_lng", 0.0)),
                    stops=args.get("stops") or [],
                    rain_probability_day1=int(args.get("rain_probability_day1") or 0),
                )
                payload = res.model_dump()
            elif tool_name == "generate_landmark_3d_blueprint":
                payload = generate_landmark_3d_blueprint_tool(
                    name=str(args.get("name") or ""),
                    category=str(args.get("category") or "Landmark"),
                    city=str(args.get("city") or ""),
                    summary=str(args.get("summary") or ""),
                )
            elif tool_name == "search_community_trips":
                payload = search_community_trips_tool(
                    query=str(args.get("query") or ""),
                    limit=int(args.get("limit") or 8),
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

        return JSONResponse(
            content={
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(payload)}],
                    "structuredContent": payload,
                    "isError": not bool(payload.get("ok", True)),
                },
            }
        )

    return JSONResponse(
        content={
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"},
        }
    )
