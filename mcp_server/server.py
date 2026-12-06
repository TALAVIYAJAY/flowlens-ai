from __future__ import annotations

from typing import Any

from mcp.server.mcpserver import MCPServer

from mcp_server.tools import (
    fetch_real_places_async,
    generate_landmark_3d_blueprint_tool,
    geocode_destination_async,
    get_live_weather_async,
    search_community_trips_tool,
    validate_route_flow_tool,
)

mcp = MCPServer("FlowLens AI")


@mcp.tool()
async def geocode_destination(city_query: str) -> dict[str, Any]:
    """Resolve a destination city name to verified coordinates and timezone."""
    result = await geocode_destination_async(city_query)
    return result.model_dump()


@mcp.tool()
async def fetch_real_places(
    city_name: str,
    latitude: float,
    longitude: float,
    interests: list[str] | None = None,
    limit: int = 10,
) -> dict[str, Any]:
    """Fetch real landmarks, multi-angle Wikimedia Commons photos, and coordinates near a city."""
    result = await fetch_real_places_async(
        city_name=city_name,
        latitude=latitude,
        longitude=longitude,
        interests=interests,
        limit=limit,
    )
    return result.model_dump()


@mcp.tool()
async def get_live_weather(latitude: float, longitude: float, days: int = 3) -> dict[str, Any]:
    """Fetch live multi-day weather and precipitation probabilities for coordinates."""
    result = await get_live_weather_async(latitude=latitude, longitude=longitude, days=days)
    return result.model_dump()


@mcp.tool()
def validate_route_flow(
    city_center_lat: float,
    city_center_lng: float,
    stops: list[dict[str, Any]],
    rain_probability_day1: int = 0,
) -> dict[str, Any]:
    """Validate spatial flow, transit hops, bounds, and weather guardrails across stops."""
    result = validate_route_flow_tool(
        city_center_lat=city_center_lat,
        city_center_lng=city_center_lng,
        stops=stops,
        rain_probability_day1=rain_probability_day1,
    )
    return result.model_dump()


@mcp.tool()
def generate_landmark_3d_blueprint(
    name: str,
    category: str = "Landmark",
    city: str = "",
    summary: str = "",
) -> dict[str, Any]:
    """Synthesize a Three.js 360-degree rotating architectural model blueprint for a landmark."""
    return generate_landmark_3d_blueprint_tool(name=name, category=category, city=city, summary=summary)


@mcp.tool()
def search_community_trips(query: str = "", limit: int = 8) -> dict[str, Any]:
    """Search public community 3D travel flows from PostgreSQL."""
    return search_community_trips_tool(query=query, limit=limit)


if __name__ == "__main__":
    mcp.run()
