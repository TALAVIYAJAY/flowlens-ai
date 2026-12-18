"""Stdio/Async MCP Server exposing FlowLens UrbanTwin Geospatial, ML & Hybrid RAG tools."""

from __future__ import annotations

from typing import Any

from mcp.server.mcpserver import MCPServer

from mcp_server.tools import (
    geocode_city_async,
    retrieve_hybrid_benchmarks_tool,
    scan_urban_site_async,
    score_site_viability_tool,
    search_community_sites_tool,
)

mcp = MCPServer("FlowLens UrbanTwin")


@mcp.tool()
async def geocode_city(city_query: str) -> dict[str, Any]:
    """Resolve city coordinates and timezone via Open-Meteo."""
    res = await geocode_city_async(city_query)
    return res.model_dump()


@mcp.tool()
async def scan_urban_site(
    city_name: str,
    business_type: str,
    latitude: float,
    longitude: float,
    radius_m: int = 1200,
) -> dict[str, Any]:
    """Scan live OSM competitors, demand anchors, transit hubs, and weather around coordinates."""
    res = await scan_urban_site_async(
        city_name=city_name,
        business_type=business_type,
        latitude=latitude,
        longitude=longitude,
        radius_m=radius_m,
    )
    return res.model_dump()


@mcp.tool()
def score_site_viability_ml(
    business_type: str,
    competitor_count: int,
    nearest_competitor_m: int,
    demand_anchor_count: int,
    transit_count: int,
    rain_probability_avg: int = 15,
) -> dict[str, Any]:
    """Run Ridge Regression + K-Means catchment clustering + drift PSI + guardrails."""
    return score_site_viability_tool(
        business_type=business_type,
        competitor_count=competitor_count,
        nearest_competitor_m=nearest_competitor_m,
        demand_anchor_count=demand_anchor_count,
        transit_count=transit_count,
        rain_probability_avg=rain_probability_avg,
    )


@mcp.tool()
def retrieve_hybrid_benchmarks(
    business_type: str,
    cluster_label: str = "Balanced Growth Hub",
    saturation_pct: int = 40,
    rain_pct: int = 15,
    limit: int = 3,
) -> dict[str, Any]:
    """Run Hybrid pgvector + BM25 Reciprocal Rank Fusion search over retail benchmarks."""
    return retrieve_hybrid_benchmarks_tool(
        business_type=business_type,
        cluster_label=cluster_label,
        saturation_pct=saturation_pct,
        rain_pct=rain_pct,
        limit=limit,
    )


@mcp.tool()
def search_community_sites(query: str = "", limit: int = 12) -> dict[str, Any]:
    """Search public community site analyses from PostgreSQL."""
    return search_community_sites_tool(query=query, limit=limit)


if __name__ == "__main__":
    mcp.run()
