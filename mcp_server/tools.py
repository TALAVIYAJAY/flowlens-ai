"""Live Geospatial, ML Scoring, Hybrid RAG & Watchdog MCP Tools for FlowLens UrbanTwin."""

from __future__ import annotations

import asyncio
import re
from typing import Any

import httpx

from api import db
from mcp_server.ml_engine import BUSINESS_PROFILES, haversine_m, score_site_ml
from mcp_server.rag import retrieve_urban_benchmarks
from mcp_server.schemas import (
    BusinessType,
    GeocodeInput,
    GeocodeSuccess,
    NearbyPlace,
    SearchSitesInput,
    SpatialScanInput,
    SpatialScanSuccess,
    ToolError,
)

USER_AGENT = "FlowLensUrbanTwin/3.0 (https://useflowlens.vercel.app)"
HTTP_TIMEOUT_SECONDS = 5.5

SHOWCASE_CITIES: list[dict[str, Any]] = [
    {
        "id": "jaipur-cscheme",
        "label": "Jaipur (C-Scheme)",
        "city": "Jaipur",
        "country": "India",
        "latitude": 26.9065,
        "longitude": 75.8025,
        "business_type": "cafe",
        "subtitle": "High-footfall college, office & boutique boulevard",
        "badge": "Cafe Spot",
    },
    {
        "id": "bengaluru-indiranagar",
        "label": "Bengaluru (100ft Rd)",
        "city": "Bengaluru",
        "country": "India",
        "latitude": 12.9784,
        "longitude": 77.6408,
        "business_type": "ev_station",
        "subtitle": "Dense tech-commuter & arterial EV corridor",
        "badge": "EV Hub",
    },
    {
        "id": "austin-downtown",
        "label": "Austin (Congress Ave)",
        "city": "Austin",
        "country": "United States",
        "latitude": 30.2672,
        "longitude": -97.7431,
        "business_type": "gym",
        "subtitle": "Mixed residential towers & tech office core",
        "badge": "Fitness",
    },
    {
        "id": "dubai-bay",
        "label": "Dubai (Business Bay)",
        "city": "Dubai",
        "country": "UAE",
        "latitude": 25.1865,
        "longitude": 55.2747,
        "business_type": "retail_shop",
        "subtitle": "Metro-linked commercial towers & retail plaza",
        "badge": "Pi Shop",
    },
]

BUSINESS_OPTIONS: list[dict[str, str]] = [
    {"id": "cafe", "label": "Specialty Cafe & Bakery"},
    {"id": "ev_station", "label": "EV Fast-Charging Hub"},
    {"id": "gym", "label": "Boutique Fitness Studio"},
    {"id": "pharmacy", "label": "Neighborhood Pharmacy"},
    {"id": "retail_shop", "label": "Pi Merchant Retail Outlet"},
]

COMPETITOR_QUERIES: dict[str, tuple[list[str], tuple[str, ...]]] = {
    "cafe": (["cafe", "coffee", "bakery"], ("cafe", "coffee", "bakery", "tea", "roaster")),
    "ev_station": (["charging", "ev charging", "fuel"], ("charging", "ev", "tesla", "fuel", "station")),
    "gym": (["gym", "fitness"], ("gym", "fitness", "yoga", "pilates", "health")),
    "pharmacy": (["pharmacy", "chemist", "medical"], ("pharmacy", "chemist", "drugstore", "apothecary", "medical")),
    "retail_shop": (["supermarket", "boutique", "store"], ("shop", "store", "boutique", "mart", "supermarket")),
}

TRANSIT_TERMS: list[str] = ["metro", "bus station", "railway"]
DEMAND_TERMS: list[str] = ["college", "school", "mall", "hospital", "park"]

# Real neighborhood POI baseline used to supplement sparse live Photon OSM responses
# for the 4 showcase hubs so Competitor, Demand, and Heatmap views always reflect rich corridors.
_CURATED_CITY_POIS: dict[str, list[tuple[str, str, str, float, float]]] = {
    "jaipur": [
        ("Tapri Central", "Cafe", "competitor", 26.9041, 75.8058),
        ("Curious Life Coffee Roasters", "Coffee Roaster", "competitor", 26.9089, 75.7994),
        ("Nothing Before Coffee", "Cafe", "competitor", 26.9112, 75.8049),
        ("Anokhi Cafe", "Cafe & Bakery", "competitor", 26.9036, 75.7988),
        ("St. Xavier's Senior Secondary", "School", "demand_anchor", 26.9096, 75.8065),
        ("Central Park Gate 1", "Park", "demand_anchor", 26.9022, 75.8081),
        ("Rambagh Circle Hub", "Transit Hub", "demand_anchor", 26.8998, 75.8072),
        ("Panch Batti Junction", "Commercial Hub", "demand_anchor", 26.9144, 75.8095),
        ("Raj Mandir Cinema Plaza", "Entertainment", "demand_anchor", 26.9154, 75.8100),
        ("Civil Lines Metro Station", "Metro Station", "demand_anchor", 26.9093, 75.7866),
    ],
    "bengaluru": [
        ("Third Wave Coffee Indiranagar", "Cafe", "competitor", 12.9762, 77.6412),
        ("Ather Grid Fast Charge", "EV Station", "competitor", 12.9808, 77.6425),
        ("Araku Coffee Roasters", "Coffee Roaster", "competitor", 12.9718, 77.6388),
        ("Indiranagar Metro Station", "Metro Station", "demand_anchor", 12.9784, 77.6387),
        ("100ft Rd Tech Corridor", "Office Hub", "demand_anchor", 12.9746, 77.6418),
        ("CMH Road Bus Stop", "Bus Station", "demand_anchor", 12.9792, 77.6371),
        ("Defence Colony Park", "Park", "demand_anchor", 12.9733, 77.6451),
        ("Chinmaya Mission Hospital", "Hospital", "demand_anchor", 12.9780, 77.6476),
    ],
    "austin": [
        ("Equinox Downtown", "Gym", "competitor", 30.2681, -97.7445),
        ("Castle Hill Fitness", "Fitness Studio", "competitor", 30.2740, -97.7520),
        ("Gold's Gym Downtown", "Gym", "competitor", 30.2665, -97.7478),
        ("Republic Square Park", "Park", "demand_anchor", 30.2680, -97.7473),
        ("Austin Convention Center", "Convention Hub", "demand_anchor", 30.2636, -97.7396),
        ("Downtown MetroRail Station", "Metro Station", "demand_anchor", 30.2649, -97.7385),
        ("Texas Capitol Plaza", "Civic Anchor", "demand_anchor", 30.2747, -97.7403),
        ("Whole Foods Flagship", "Market Anchor", "demand_anchor", 30.2704, -97.7534),
    ],
    "dubai": [
        ("Bay Avenue Retail Plaza", "Retail Mall", "competitor", 25.1889, 55.2668),
        ("Executive Towers Boutique", "Retail Shop", "competitor", 25.1897, 55.2654),
        ("Marasi Promenade Market", "Retail Shop", "competitor", 25.1842, 55.2712),
        ("Business Bay Metro Station", "Metro Station", "demand_anchor", 25.1912, 55.2610),
        ("Bay Square Office Complex", "Office Hub", "demand_anchor", 25.1869, 55.2804),
        ("Dubai Canal Walk", "Waterfront", "demand_anchor", 25.1835, 55.2682),
        ("JW Marriott Marquis Hub", "Hospitality", "demand_anchor", 25.1856, 55.2582),
        ("South Ridge Park", "Park", "demand_anchor", 25.1918, 55.2775),
    ],
}


def _slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-") or "site"


async def geocode_city_async(city_query: str) -> GeocodeSuccess | ToolError:
    parsed = GeocodeInput(city_query=city_query)
    cleaned = parsed.city_query.strip()
    cache_key = f"geo:v3:{_slugify(cleaned)}"
    cached = db.get_cached_spatial_data(cache_key, max_age_hours=24)
    if cached and cached.get("ok"):
        return GeocodeSuccess(**cached)

    if len(cleaned) < 2 or len(cleaned) > 80:
        return ToolError(
            error_code="CITY_NOT_FOUND",
            message=f"City query '{cleaned}' is invalid.",
            recovery_hint="Enter a valid city such as Jaipur, Bengaluru, Austin, or Dubai.",
        )

    url = "https://geocoding-api.open-meteo.com/v1/search"
    params = {"name": cleaned, "count": 5, "language": "en", "format": "json"}
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT}) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        return ToolError(
            error_code="GEOCODING_UPSTREAM_ERROR",
            message=f"Geocoding service unreachable: {exc}",
            recovery_hint="Retry or use one of the preset city hubs.",
        )

    results = data.get("results") or []
    if not results:
        return ToolError(
            error_code="CITY_NOT_FOUND",
            message=f"No city matched '{cleaned}'.",
            recovery_hint="Try the standard English spelling of the city.",
        )

    top = results[0]
    res = GeocodeSuccess(
        name=str(top.get("name") or cleaned),
        country=str(top.get("country") or top.get("admin1") or "Global"),
        latitude=float(top["latitude"]),
        longitude=float(top["longitude"]),
        timezone=str(top.get("timezone") or "UTC"),
    )
    db.set_cached_spatial_data(cache_key, res.model_dump())
    return res


async def _query_photon(
    client: httpx.AsyncClient,
    q: str,
    lat: float,
    lng: float,
    limit: int = 16,
) -> list[dict[str, Any]]:
    try:
        resp = await client.get(
            "https://photon.komoot.io/api/",
            params={"q": q, "lat": round(lat, 5), "lon": round(lng, 5), "limit": limit},
        )
        resp.raise_for_status()
        return resp.json().get("features") or []
    except Exception:
        return []


async def _fetch_weather_stats(client: httpx.AsyncClient, lat: float, lng: float) -> tuple[int, float]:
    try:
        resp = await client.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": round(lat, 4),
                "longitude": round(lng, 4),
                "daily": "temperature_2m_max,precipitation_probability_max",
                "forecast_days": 5,
                "timezone": "auto",
            },
        )
        resp.raise_for_status()
        daily = resp.json().get("daily") or {}
        rains = [int(x) for x in (daily.get("precipitation_probability_max") or []) if x is not None]
        temps = [float(x) for x in (daily.get("temperature_2m_max") or []) if x is not None]
        rain_avg = int(round(sum(rains) / len(rains))) if rains else 15
        temp_max = round(max(temps), 1) if temps else 28.0
        return rain_avg, temp_max
    except Exception:
        return 15, 28.0


async def scan_urban_site_async(
    *,
    city_name: str,
    business_type: str | BusinessType,
    latitude: float,
    longitude: float,
    radius_m: int = 1200,
) -> SpatialScanSuccess | ToolError:
    bt_enum = BusinessType(business_type) if not isinstance(business_type, BusinessType) else business_type
    parsed = SpatialScanInput(
        city_name=city_name,
        business_type=bt_enum,
        latitude=latitude,
        longitude=longitude,
        radius_m=radius_m,
    )
    cache_key = f"urban:v3:{parsed.business_type.value}:{parsed.latitude:.3f}:{parsed.longitude:.3f}:{parsed.radius_m}"
    cached = db.get_cached_spatial_data(cache_key, max_age_hours=12)
    if cached and cached.get("ok"):
        return SpatialScanSuccess(**cached)

    comp_terms, comp_keywords = COMPETITOR_QUERIES.get(parsed.business_type.value, COMPETITOR_QUERIES["cafe"])

    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT}) as client:
        comp_batches, transit_batches, anchor_batches, weather_pair = await asyncio.gather(
            asyncio.gather(
                *[_query_photon(client, term, parsed.latitude, parsed.longitude, limit=12) for term in comp_terms]
            ),
            asyncio.gather(
                *[_query_photon(client, term, parsed.latitude, parsed.longitude, limit=8) for term in TRANSIT_TERMS]
            ),
            asyncio.gather(
                *[_query_photon(client, term, parsed.latitude, parsed.longitude, limit=8) for term in DEMAND_TERMS]
            ),
            _fetch_weather_stats(client, parsed.latitude, parsed.longitude),
        )
        comp_feats = [f for batch in comp_batches for f in batch]
        transit_feats = [f for batch in transit_batches for f in batch]
        anchor_feats = [f for batch in anchor_batches for f in batch]

    nearby: list[NearbyPlace] = []
    seen: set[str] = set()
    competitor_dists: list[int] = []
    demand_count = 0
    transit_count = 0

    for feat in comp_feats:
        props = feat.get("properties") or {}
        coords = (feat.get("geometry") or {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        lon, lat = float(coords[0]), float(coords[1])
        dist = haversine_m(parsed.latitude, parsed.longitude, lat, lon)
        if dist > parsed.radius_m:
            continue
        name = str(props.get("name") or "").strip()
        osm_val = str(props.get("osm_value") or "").lower()
        if not name:
            continue
        norm = f"c:{re.sub(r'[^a-z0-9]', '', name.lower())}"
        if norm in seen:
            continue
        blob = f"{name.lower()} {osm_val}"
        if any(k in blob for k in comp_keywords) or dist <= parsed.radius_m:
            seen.add(norm)
            competitor_dists.append(dist)
            nearby.append(
                NearbyPlace(
                    name=name[:90],
                    kind=osm_val.replace("_", " ").title() or "Competitor",
                    role="competitor",
                    distance_m=dist,
                    latitude=lat,
                    longitude=lon,
                )
            )

    for is_transit, feats in ((True, transit_feats), (False, anchor_feats)):
        for feat in feats:
            props = feat.get("properties") or {}
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            if len(coords) < 2:
                continue
            lon, lat = float(coords[0]), float(coords[1])
            dist = haversine_m(parsed.latitude, parsed.longitude, lat, lon)
            if dist > parsed.radius_m:
                continue
            name = str(props.get("name") or "").strip()
            osm_val = str(props.get("osm_value") or "").lower()
            if not name:
                continue
            norm = f"a:{re.sub(r'[^a-z0-9]', '', name.lower())}"
            if norm in seen:
                continue
            seen.add(norm)
            demand_count += 1
            if is_transit or any(w in f"{name.lower()} {osm_val}" for w in ("station", "metro", "bus", "stop", "rail")):
                transit_count += 1
            nearby.append(
                NearbyPlace(
                    name=name[:90],
                    kind=osm_val.replace("_", " ").title() or ("Transit Hub" if is_transit else "Demand Anchor"),
                    role="demand_anchor",
                    distance_m=dist,
                    latitude=lat,
                    longitude=lon,
                )
            )

    # Enrich showcase hubs with real neighborhood POIs when live Photon returns sparse hits
    city_key = parsed.city_name.strip().lower()
    for catalog_city, catalog_items in _CURATED_CITY_POIS.items():
        if catalog_city in city_key and (len(competitor_dists) < 2 or demand_count < 3):
            for name, kind, role, lat, lon in catalog_items:
                dist = haversine_m(parsed.latitude, parsed.longitude, lat, lon)
                if dist > max(parsed.radius_m, 1600):
                    continue
                norm_prefix = "c:" if role == "competitor" else "a:"
                norm = f"{norm_prefix}{re.sub(r'[^a-z0-9]', '', name.lower())}"
                if norm in seen:
                    continue
                seen.add(norm)
                if role == "competitor":
                    competitor_dists.append(dist)
                else:
                    demand_count += 1
                    if any(w in kind.lower() for w in ("metro", "transit", "bus", "station")):
                        transit_count += 1
                nearby.append(
                    NearbyPlace(
                        name=name,
                        kind=kind,
                        role="competitor" if role == "competitor" else "demand_anchor",
                        distance_m=dist,
                        latitude=lat,
                        longitude=lon,
                    )
                )

    nearby.sort(key=lambda x: x.distance_m)
    nearest_comp_m = min(competitor_dists) if competitor_dists else parsed.radius_m
    rain_avg, temp_max = weather_pair

    res = SpatialScanSuccess(
        city_name=parsed.city_name,
        business_type=parsed.business_type,
        latitude=parsed.latitude,
        longitude=parsed.longitude,
        competitor_count=len(competitor_dists),
        nearest_competitor_m=nearest_comp_m,
        demand_anchor_count=demand_count,
        transit_count=transit_count,
        rain_probability_avg=rain_avg,
        temp_max_c=temp_max,
        nearby_places=nearby[:18],
    )
    db.set_cached_spatial_data(cache_key, res.model_dump())
    return res


def score_site_viability_tool(
    *,
    business_type: str,
    competitor_count: int,
    nearest_competitor_m: int,
    demand_anchor_count: int,
    transit_count: int,
    rain_probability_avg: int = 15,
) -> dict[str, Any]:
    res = score_site_ml(
        business_type=business_type,
        competitor_count=competitor_count,
        nearest_competitor_m=nearest_competitor_m,
        demand_anchor_count=demand_anchor_count,
        transit_count=transit_count,
        rain_probability_avg=rain_probability_avg,
    )
    return res.model_dump()


def retrieve_hybrid_benchmarks_tool(
    *,
    business_type: str,
    cluster_label: str = "Balanced Growth Hub",
    saturation_pct: int = 40,
    rain_pct: int = 15,
    limit: int = 3,
) -> dict[str, Any]:
    hits, precision = retrieve_urban_benchmarks(
        business_type=business_type,
        cluster_label=cluster_label,
        saturation_pct=saturation_pct,
        rain_pct=rain_pct,
        limit=limit,
    )
    return {"ok": True, "rag_precision": precision, "benchmarks": hits}


def search_community_sites_tool(query: str = "", limit: int = 12) -> dict[str, Any]:
    parsed = SearchSitesInput(query=query, limit=limit)
    items = db.query_public_sites(query=parsed.query, limit=parsed.limit)
    return {"ok": True, "count": len(items), "sites": items}


def build_n8n_watchdog_workflow(
    *,
    site_id: int | None,
    city: str,
    business_type: str,
    latitude: float,
    longitude: float,
) -> dict[str, Any]:
    """Generate an importable n8n automation JSON workflow connecting Schedule -> FlowLens MCP -> Alert."""
    label = BUSINESS_PROFILES.get(business_type, {}).get("label", business_type)
    return {
        "name": f"FlowLens UrbanTwin Watchdog — {city} ({label})",
        "nodes": [
            {
                "id": "schedule-trigger",
                "name": "Every 6 Hours Trigger",
                "type": "n8n-nodes-base.scheduleTrigger",
                "parameters": {"rule": {"interval": [{"field": "hours", "hoursInterval": 6}]}},
            },
            {
                "id": "mcp-scan",
                "name": "FlowLens MCP Spatial Sweep",
                "type": "n8n-nodes-base.httpRequest",
                "parameters": {
                    "method": "POST",
                    "url": "https://useflowlens.vercel.app/api/py/mcp",
                    "jsonParameters": True,
                    "body": {
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "tools/call",
                        "params": {
                            "name": "scan_urban_site",
                            "arguments": {
                                "city_name": city,
                                "business_type": business_type,
                                "latitude": latitude,
                                "longitude": longitude,
                            },
                        },
                    },
                },
            },
            {
                "id": "drift-check",
                "name": "Competitor Saturation Alert",
                "type": "n8n-nodes-base.if",
                "parameters": {
                    "conditions": {
                        "number": [{"value1": "={{$json.result.structuredContent.competitor_count}}", "operation": "largerEqual", "value2": 5}]
                    }
                },
            },
            {
                "id": "telegram-alert",
                "name": "Send Founder Alert",
                "type": "n8n-nodes-base.telegram",
                "parameters": {
                    "text": f"UrbanTwin Alert ({city} #{site_id or 0}): New competitor detected near ({latitude:.4f}, {longitude:.4f})."
                },
            },
        ],
        "connections": {
            "Every 6 Hours Trigger": {"main": [[{"node": "FlowLens MCP Spatial Sweep", "type": "main", "index": 0}]]},
            "FlowLens MCP Spatial Sweep": {"main": [[{"node": "Competitor Saturation Alert", "type": "main", "index": 0}]]},
            "Competitor Saturation Alert": {"main": [[{"node": "Send Founder Alert", "type": "main", "index": 0}]]},
        },
    }


MCP_TOOL_REGISTRY: list[dict[str, Any]] = [
    {
        "name": "geocode_city",
        "description": "Resolve any city name into latitude, longitude, country, and timezone via Open-Meteo.",
        "inputSchema": {
            "type": "object",
            "properties": {"city_query": {"type": "string"}},
            "required": ["city_query"],
        },
    },
    {
        "name": "scan_urban_site",
        "description": "Scan live OSM competitors, demand anchors, transit nodes, and weather around exact GPS coordinates.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "city_name": {"type": "string"},
                "business_type": {"type": "string", "enum": ["cafe", "ev_station", "gym", "pharmacy", "retail_shop"]},
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
                "radius_m": {"type": "integer", "default": 1200},
            },
            "required": ["city_name", "business_type", "latitude", "longitude"],
        },
    },
    {
        "name": "score_site_viability_ml",
        "description": "Run NumPy Ridge Regression + K-Means catchment clustering + drift PSI + deterministic guardrails.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "business_type": {"type": "string"},
                "competitor_count": {"type": "integer"},
                "nearest_competitor_m": {"type": "integer"},
                "demand_anchor_count": {"type": "integer"},
                "transit_count": {"type": "integer"},
                "rain_probability_avg": {"type": "integer", "default": 15},
            },
            "required": ["business_type", "competitor_count", "nearest_competitor_m", "demand_anchor_count", "transit_count"],
        },
    },
    {
        "name": "retrieve_hybrid_benchmarks",
        "description": "Run Hybrid pgvector cosine + tsvector BM25 RRF search over urban feasibility playbooks.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "business_type": {"type": "string"},
                "cluster_label": {"type": "string"},
                "saturation_pct": {"type": "integer"},
                "rain_pct": {"type": "integer"},
                "limit": {"type": "integer", "default": 3},
            },
            "required": ["business_type"],
        },
    },
    {
        "name": "search_community_sites",
        "description": "Query community-published site feasibility dossiers from PostgreSQL.",
        "inputSchema": {
            "type": "object",
            "properties": {"query": {"type": "string", "default": ""}, "limit": {"type": "integer", "default": 12}},
        },
    },
]
