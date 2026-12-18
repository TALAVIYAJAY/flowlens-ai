"""Evaluation harness for FlowLens UrbanTwin ML, Hybrid RAG, LangGraph & Remote MCP."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from fastapi.testclient import TestClient

from api.agent_runner import _node_saturation_critic, analyze_site, build_seed_sites
from api.index import app
from mcp_server.ml_engine import BUSINESS_PROFILES, haversine_m, score_site_ml
from mcp_server.rag import retrieve_urban_benchmarks


def run_eval_suite(live: bool = False) -> tuple[int, int]:
    dataset_path = Path(__file__).parent / "dataset.json"
    cases = json.loads(dataset_path.read_text(encoding="utf-8"))

    passed = 0
    failed = 0

    def record(name: str, ok: bool, detail: str = "") -> None:
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"[PASS] {name}" + (f" — {detail}" if detail else ""))
        else:
            failed += 1
            print(f"[FAIL] {name}" + (f" — {detail}" if detail else ""))

    # 1. ML Ridge Regression + K-Means + Guardrails dataset assertions
    for case in cases:
        res = score_site_ml(
            business_type=case["business_type"],
            competitor_count=case["competitor_count"],
            nearest_competitor_m=case["nearest_competitor_m"],
            demand_anchor_count=case["demand_anchor_count"],
            transit_count=case["transit_count"],
            rain_probability_avg=case["rain_probability_avg"],
        )
        ok = res.rmse < 8.5 and res.r2 > 0.70 and len(res.feature_contributions) == 5
        if "min_score" in case:
            ok = ok and res.viability_score >= case["min_score"]
        if "max_score" in case:
            ok = ok and res.viability_score <= case["max_score"]
        if "min_saturation" in case:
            ok = ok and res.saturation_pct >= case["min_saturation"]
        if "expect_cluster" in case:
            ok = ok and res.cluster_label == case["expect_cluster"]
        if "expect_status" in case:
            ok = ok and res.guardrail_status.value == case["expect_status"]
        record(
            f"ml:{case['id']}",
            ok,
            f"score={res.viability_score} cluster={res.cluster_label} R2={res.r2} RMSE={res.rmse}",
        )

    # 2. All 5 business profiles calibrate cleanly
    all_bt_ok = all(
        score_site_ml(
            business_type=bt,
            competitor_count=2,
            nearest_competitor_m=350,
            demand_anchor_count=6,
            transit_count=3,
            rain_probability_avg=15,
        ).r2 > 0.70
        for bt in BUSINESS_PROFILES
    )
    record("ml:all_business_profiles", all_bt_ok, f"{len(BUSINESS_PROFILES)} profiles R2>0.70")

    # 3. Haversine meter accuracy
    d_m = haversine_m(26.9065, 75.8025, 26.9155, 75.8025)
    record("math:haversine_meters", 980 <= d_m <= 1020, f"{d_m} m")

    # 4. LangGraph cyclic Saturation Critic rejects generic high-saturation wedge & triggers retry
    critic_reject = _node_saturation_critic(
        {
            "ml_result": {"saturation_pct": 78},
            "strategy": {"executive_verdict": "Open cafe.", "positioning_wedge": "Serve coffee daily.", "cited_benchmarks": []},
            "rag_hits": [{"slug": "cafe-transit-spacing"}],
            "retry_count": 0,
            "node_trace": [],
        }
    )
    record(
        "langgraph:saturation_critic_triggers_retry",
        critic_reject["critic_passed"] is False and critic_reject["retry_count"] == 1,
        "loopback triggered for 78% saturation without differentiation",
    )

    # 5. Offline Hybrid RAG + Showcase seed completeness
    saved_db_url = os.environ.pop("DATABASE_URL", None) if not live else None
    try:
        hits, prec = retrieve_urban_benchmarks(
            business_type="cafe",
            cluster_label="Balanced Growth Hub",
            saturation_pct=45,
            rain_pct=15,
            limit=3,
        )
        record("rag:offline_benchmark_precision", len(hits) == 3 and prec >= 0.9, f"precision={prec}")

        seeds = build_seed_sites()
        record("seed:showcase_sites", len(seeds) == 4 and all(s["viability_score"] > 50 for s in seeds), "4 showcase sites")

        # 6. FastAPI & Remote MCP JSON-RPC suite
        client = TestClient(app)

        health = client.get("/api/py/health")
        hj = health.json()
        record(
            "api:health_v3",
            health.status_code == 200 and hj.get("version") == "3.0.0" and "score_site_viability_ml" in hj.get("mcp_tools", []),
            f"tools={len(hj.get('mcp_tools', []))}",
        )

        mcp_init = client.post("/api/py/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
        record("mcp_rpc:initialize", mcp_init.status_code == 200 and mcp_init.json().get("result", {}).get("protocolVersion") == "2024-11-05")

        mcp_list = client.post("/api/py/mcp", json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
        listed = [t["name"] for t in mcp_list.json().get("result", {}).get("tools", [])]
        record("mcp_rpc:tools_list", mcp_list.status_code == 200 and len(listed) == 5, f"{listed}")

        mcp_ml = client.post(
            "/api/py/mcp",
            json={
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {
                    "name": "score_site_viability_ml",
                    "arguments": {
                        "business_type": "cafe",
                        "competitor_count": 2,
                        "nearest_competitor_m": 400,
                        "demand_anchor_count": 7,
                        "transit_count": 3,
                        "rain_probability_avg": 10,
                    },
                },
            },
        )
        ml_sc = mcp_ml.json().get("result", {}).get("structuredContent", {})
        record("mcp_rpc:score_site_viability_ml", mcp_ml.status_code == 200 and ml_sc.get("ok") is True and ml_sc.get("viability_score", 0) > 65)

        mcp_rag = client.post(
            "/api/py/mcp",
            json={
                "jsonrpc": "2.0",
                "id": 4,
                "method": "tools/call",
                "params": {"name": "retrieve_hybrid_benchmarks", "arguments": {"business_type": "ev_station", "limit": 2}},
            },
        )
        record("mcp_rpc:retrieve_hybrid_benchmarks", mcp_rag.status_code == 200 and mcp_rag.json().get("result", {}).get("isError") is False)
    finally:
        if saved_db_url is not None:
            os.environ["DATABASE_URL"] = saved_db_url

    # 7. Live External API + Neon pgvector + LangGraph + Gemini E2E
    if live:
        res = analyze_site(city="Jaipur", business_type="cafe", latitude=26.9065, longitude=75.8025, save=False)
        ok_live = (
            res.get("ok") is True
            and res.get("ml_scoring", {}).get("viability_score", 0) > 0
            and len(res.get("node_trace", [])) >= 5
            and len(res.get("benchmarks", [])) >= 1
        )
        record(
            "live:urbantwin_jaipur_e2e",
            ok_live,
            f"model={res.get('planner_model')} score={res.get('ml_scoring', {}).get('viability_score')} nodes={len(res.get('node_trace', []))}",
        )

        bad = analyze_site(city="ZzzNonexistentCityQux99", business_type="cafe", save=False)
        record("live:invalid_city_recovery", bad.get("ok") is False and bad.get("error_code") == "CITY_NOT_FOUND")

    print(f"\nEval Summary: {passed} passed, {failed} failed.")
    return passed, failed


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Run live Neon pgvector + Photon OSM + Open-Meteo + Gemini E2E evals")
    args = parser.parse_args()
    _, fail_count = run_eval_suite(live=args.live)
    raise SystemExit(1 if fail_count else 0)
