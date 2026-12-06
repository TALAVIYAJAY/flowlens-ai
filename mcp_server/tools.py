from __future__ import annotations

import asyncio
import math
import re
from typing import Any

import httpx

from api import db
from mcp_server.guardrails import haversine_km, validate_route_deterministically
from mcp_server.schemas import (
    FetchPlacesInput,
    FetchPlacesSuccess,
    GeocodeInput,
    GeocodeSuccess,
    PlaceCandidate,
    ProposedStop,
    SearchTripsInput,
    ToolError,
    ValidateRouteSuccess,
    WeatherDay,
    WeatherInput,
    WeatherSuccess,
)

USER_AGENT = "FlowLensAI/2.0 (https://useflowlens.vercel.app)"
HTTP_TIMEOUT_SECONDS = 8.0

INTEREST_OPTIONS: list[str] = [
    "Culture & Landmarks",
    "Food & Cafes",
    "Nature & Views",
    "Museums & Art",
    "Nightlife & Streets",
    "Hidden Gems",
]

SHOWCASE_CITIES: list[dict[str, Any]] = [
    {
        "id": "jaipur-heritage",
        "label": "Jaipur in 3D",
        "city": "Jaipur",
        "country": "India",
        "days": 2,
        "interests": ["Culture & Landmarks", "Food & Cafes", "Hidden Gems"],
        "subtitle": "Pink City forts, stepwells & bazaar chai route",
        "badge": "Heritage Flow",
    },
    {
        "id": "tokyo-skyline",
        "label": "Tokyo Skyline",
        "city": "Tokyo",
        "country": "Japan",
        "days": 2,
        "interests": ["Nightlife & Streets", "Food & Cafes", "Nature & Views"],
        "subtitle": "Shrines, neon alleys & rooftop observation flow",
        "badge": "Urban Lens",
    },
    {
        "id": "dubai-creek",
        "label": "Dubai Creek & Frame",
        "city": "Dubai",
        "country": "UAE",
        "days": 2,
        "interests": ["Culture & Landmarks", "Nature & Views", "Nightlife & Streets"],
        "subtitle": "Old creek abra boats, souks & modern skyline",
        "badge": "Contrast Tour",
    },
    {
        "id": "paris-seine",
        "label": "Paris Left Bank",
        "city": "Paris",
        "country": "France",
        "days": 2,
        "interests": ["Museums & Art", "Food & Cafes", "Culture & Landmarks"],
        "subtitle": "Riverside museums, bookshops & cafe terraces",
        "badge": "Art Walk",
    },
]

CURATED_EXPERIENCES: dict[str, list[dict[str, Any]]] = {
    "jaipur": [
        {
            "id": "jpr-heritage-pass",
            "title": "Pink City Heritage & Stepwell Audio Pass",
            "provider": "FlowLens Verified Partner (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Includes Amber stepwell entry guide + artisan chai stop",
        },
        {
            "id": "jpr-bazaar-walk",
            "title": "Johari & Bapu Bazaar Street Food Lens Walk",
            "provider": "Jaipur Guild Collective (Testnet Demo)",
            "duration": "2.5 hrs",
            "price_pi": 0.05,
            "highlights": "Guided courtyard tasting + sunset rooftop viewpoint",
        },
    ],
    "tokyo": [
        {
            "id": "tyo-shibuya-pass",
            "title": "Asakusa Dawn & Shibuya Skyline Flow Pass",
            "provider": "Tokyo Lens Guides (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Priority observation slot + alley izakaya tasting map",
        },
        {
            "id": "tyo-museum-pass",
            "title": "Ueno Culture & Tea Pavilion Priority Pass",
            "provider": "Edo Heritage Circle (Testnet Demo)",
            "duration": "2.5 hrs",
            "price_pi": 0.05,
            "highlights": "Timed pavilion entry + matcha ceremony slot",
        },
    ],
    "dubai": [
        {
            "id": "dxb-creek-pass",
            "title": "Al Fahidi Heritage & Abra Sunset Crossing Pass",
            "provider": "Creek Culture Co. (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Museum courtyard entry + reserved creek boat crossing",
        },
        {
            "id": "dxb-frame-pass",
            "title": "Dubai Frame & Downtown Fountain View Pass",
            "provider": "Skyline Lens Pass (Testnet Demo)",
            "duration": "2 hrs",
            "price_pi": 0.05,
            "highlights": "Timed skybridge window + waterfront promenade guide",
        },
    ],
    "paris": [
        {
            "id": "par-seine-pass",
            "title": "Left Bank Art & Seine River Cruiser Pass",
            "provider": "Rive Gauche Guides (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Timed museum window + golden-hour Seine boarding",
        },
        {
            "id": "par-marais-pass",
            "title": "Le Marais Courtyard & Patisserie Lens Walk",
            "provider": "Paris Taste Lab (Testnet Demo)",
            "duration": "2.5 hrs",
            "price_pi": 0.05,
            "highlights": "Small-group artisan bakery route + hidden square map",
        },
    ],
}

WMO_WEATHER_LABELS: dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Foggy",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Slight snow",
    73: "Moderate snow",
    75: "Heavy snow",
    80: "Rain showers",
    81: "Moderate showers",
    82: "Violent showers",
    95: "Thunderstorm",
}

OUTDOOR_KEYWORDS = (
    "park",
    "garden",
    "fort",
    "square",
    "plaza",
    "beach",
    "bridge",
    "hill",
    "viewpoint",
    "lake",
    "river",
    "tower",
    "monument",
    "stepwell",
    "market",
    "bazaar",
    "street",
    "creek",
    "promenade",
)

INDOOR_KEYWORDS = (
    "museum",
    "gallery",
    "cafe",
    "coffee",
    "restaurant",
    "library",
    "mall",
    "aquarium",
    "observatory",
    "theatre",
    "theater",
    "opera",
)


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")
    return cleaned or "unknown"


def _infer_is_outdoor(name: str, category: str, summary: str) -> bool:
    blob = f"{name} {category} {summary}".lower()
    if any(word in blob for word in INDOOR_KEYWORDS):
        return False
    if any(word in blob for word in OUTDOOR_KEYWORDS):
        return True
    return True


def _infer_category(name: str, summary: str, osm_value: str | None = None) -> str:
    if osm_value:
        val = osm_value.replace("_", " ").strip().title()
        if val and val.lower() not in {"yes", "attraction", "tourism"}:
            return val
    blob = f"{name} {summary}".lower()
    if any(k in blob for k in ("museum", "gallery", "exhibition")):
        return "Museum & Art"
    if any(k in blob for k in ("fort", "palace", "castle", "monument", "temple", "shrine", "mosque", "cathedral")):
        return "Landmark & Heritage"
    if any(k in blob for k in ("park", "garden", "lake", "river", "mountain", "beach")):
        return "Nature & Viewpoint"
    if any(k in blob for k in ("market", "bazaar", "cafe", "restaurant", "street", "square")):
        return "Food & Street Life"
    return "City Landmark"


def _interest_score(place: PlaceCandidate, interests: list[str]) -> float:
    score = 0.0
    if place.photo_url:
        score += 3.0
    if place.source == "wikipedia":
        score += 2.0
    blob = f"{place.name} {place.category} {place.summary}".lower()
    for interest in interests:
        tokens = [tok for tok in re.split(r"[^a-z]+", interest.lower()) if len(tok) > 2]
        if any(tok in blob for tok in tokens):
            score += 2.5
        if "food" in interest.lower() and any(w in blob for w in ("market", "bazaar", "cafe", "food", "restaurant", "bakery")):
            score += 2.0
        if "museum" in interest.lower() and any(w in blob for w in ("museum", "gallery", "palace", "art")):
            score += 2.0
        if "nature" in interest.lower() and any(w in blob for w in ("park", "garden", "lake", "creek", "hill", "view")):
            score += 2.0
        if "nightlife" in interest.lower() and any(w in blob for w in ("square", "tower", "street", "crossing", "bridge", "marina")):
            score += 2.0
    return score


def get_curated_passes_for_city(city_name: str) -> list[dict[str, Any]]:
    slug = _slugify(city_name)
    for key, items in CURATED_EXPERIENCES.items():
        if key in slug:
            return items
    display_city = city_name.strip() or "City"
    return [
        {
            "id": f"{slug}-lens-pass",
            "title": f"{display_city} 3D Highlights & Local Guide Pass",
            "provider": "FlowLens Verified Partner (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": f"Curated walking map & local tea stop in {display_city}",
        },
        {
            "id": f"{slug}-food-walk",
            "title": f"{display_city} Neighborhood Taste & Photo Lens Pass",
            "provider": "Local Guild Collective (Testnet Demo)",
            "duration": "2.5 hrs",
            "price_pi": 0.05,
            "highlights": "Evening viewpoint route with artisan food tasting",
        },
    ]


async def geocode_destination_async(city_query: str) -> GeocodeSuccess | ToolError:
    parsed = GeocodeInput(city_query=city_query)
    cleaned = parsed.city_query.strip()
    cache_key = f"geo:{_slugify(cleaned)}"
    cached = db.get_cached_city_data(cache_key, max_age_hours=24)
    if cached and cached.get("ok"):
        return GeocodeSuccess(**cached)

    # Handle obvious prompt-injection or gibberish early via clean query check
    if len(cleaned) < 2 or len(cleaned) > 80:
        return ToolError(
            error_code="DESTINATION_NOT_FOUND",
            message=f"Destination query '{cleaned}' is invalid.",
            recovery_hint="Provide a real city name such as Jaipur, Tokyo, Dubai, or Paris.",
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
            message=f"Could not reach geocoding service: {exc}",
            recovery_hint="Retry with a simpler city name or use one of the preset showcase cities.",
        )

    results = data.get("results") or []
    if not results:
        return ToolError(
            error_code="DESTINATION_NOT_FOUND",
            message=f"No city matched '{cleaned}'.",
            recovery_hint="Try the standard English spelling of the city or a major nearby city.",
        )

    top = results[0]
    result = GeocodeSuccess(
        name=str(top.get("name") or cleaned),
        country=str(top.get("country") or top.get("admin1") or "Global"),
        latitude=float(top["latitude"]),
        longitude=float(top["longitude"]),
        timezone=str(top.get("timezone") or "UTC"),
    )
    db.set_cached_city_data(cache_key, result.model_dump())
    return result


async def _fetch_wikipedia_places(
    client: httpx.AsyncClient,
    latitude: float,
    longitude: float,
) -> list[PlaceCandidate]:
    url = "https://en.wikipedia.org/w/api.php"
    params = {
        "action": "query",
        "generator": "geosearch",
        "ggscoord": f"{latitude}|{longitude}",
        "ggsradius": 10000,
        "ggslimit": 20,
        "prop": "pageimages|coordinates|extracts",
        "pithumbsize": 900,
        "exintro": 1,
        "explaintext": 1,
        "exsentences": 2,
        "format": "json",
    }
    try:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()
    except Exception:
        return []

    pages = (payload.get("query") or {}).get("pages") or {}
    candidates: list[PlaceCandidate] = []
    for page in pages.values():
        title = str(page.get("title") or "").strip()
        coords = (page.get("coordinates") or [{}])[0]
        lat = coords.get("lat")
        lon = coords.get("lon")
        if not title or lat is None or lon is None:
            continue
        summary = str(page.get("extract") or "").strip()
        if not summary:
            summary = f"Notable landmark near {title} verified via Wikipedia GeoSearch."
        thumb = (page.get("thumbnail") or {}).get("source")
        category = _infer_category(title, summary)
        candidates.append(
            PlaceCandidate(
                place_id=f"wiki-{page.get('pageid', _slugify(title))}",
                name=title,
                category=category,
                latitude=float(lat),
                longitude=float(lon),
                summary=summary[:260],
                photo_url=str(thumb) if thumb else None,
                source="wikipedia",
                is_outdoor=_infer_is_outdoor(title, category, summary),
            )
        )
    return candidates


async def _fetch_photon_places(
    client: httpx.AsyncClient,
    city_name: str,
    latitude: float,
    longitude: float,
    interests: list[str],
) -> list[PlaceCandidate]:
    query_term = "tourist attraction landmark"
    if interests:
        first = interests[0].lower()
        if "food" in first:
            query_term = "market cafe food street"
        elif "museum" in first:
            query_term = "museum art gallery"
        elif "nature" in first:
            query_term = "park garden viewpoint"
    url = "https://photon.komoot.io/api/"
    params = {
        "q": f"{city_name} {query_term}",
        "lat": round(latitude, 4),
        "lon": round(longitude, 4),
        "limit": 12,
    }
    try:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()
    except Exception:
        return []

    features = payload.get("features") or []
    candidates: list[PlaceCandidate] = []
    for idx, feat in enumerate(features):
        props = feat.get("properties") or {}
        coords = (feat.get("geometry") or {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        lon, lat = float(coords[0]), float(coords[1])
        if haversine_km(latitude, longitude, lat, lon) > 30.0:
            continue
        name = str(props.get("name") or "").strip()
        if not name or name.lower() == city_name.strip().lower():
            continue
        osm_value = str(props.get("osm_value") or "")
        district = str(props.get("district") or props.get("suburb") or props.get("street") or "").strip()
        category = _infer_category(name, district, osm_value)
        summary = f"{category} in {district}, {city_name}." if district else f"{category} in {city_name} verified via OpenStreetMap."
        candidates.append(
            PlaceCandidate(
                place_id=f"osm-{props.get('osm_id', idx)}-{_slugify(name)[:18]}",
                name=name,
                category=category,
                latitude=lat,
                longitude=lon,
                summary=summary,
                photo_url=None,
                source="photon_osm",
                is_outdoor=_infer_is_outdoor(name, category, summary),
            )
        )
    return candidates


async def fetch_real_places_async(
    city_name: str,
    latitude: float,
    longitude: float,
    interests: list[str] | None = None,
    limit: int = 10,
) -> FetchPlacesSuccess | ToolError:
    parsed = FetchPlacesInput(
        city_name=city_name,
        latitude=latitude,
        longitude=longitude,
        interests=interests or [],
        limit=limit,
    )
    interest_key = "-".join(_slugify(i) for i in sorted(parsed.interests)) or "general"
    cache_key = f"places:{_slugify(parsed.city_name)}:{parsed.latitude:.2f}:{parsed.longitude:.2f}:{interest_key}:{parsed.limit}"
    cached = db.get_cached_city_data(cache_key, max_age_hours=12)
    if cached and cached.get("ok"):
        return FetchPlacesSuccess(**cached)

    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT}) as client:
        wiki_places, photon_places = await asyncio.gather(
            _fetch_wikipedia_places(client, parsed.latitude, parsed.longitude),
            _fetch_photon_places(client, parsed.city_name, parsed.latitude, parsed.longitude, parsed.interests),
        )

    merged: list[PlaceCandidate] = []
    seen_names: set[str] = set()
    for candidate in wiki_places + photon_places:
        norm = re.sub(r"[^a-z0-9]", "", candidate.name.lower())
        if not norm or norm in seen_names:
            continue
        # Skip duplicates closer than 120m to an already chosen spot
        too_close = any(
            haversine_km(candidate.latitude, candidate.longitude, existing.latitude, existing.longitude) < 0.12
            for existing in merged
        )
        if too_close:
            continue
        seen_names.add(norm)
        merged.append(candidate)

    if not merged:
        return ToolError(
            error_code="PLACES_NOT_FOUND",
            message=f"No verified landmark coordinates found near {parsed.city_name}.",
            recovery_hint="Try broadening interests or selecting a nearby major city.",
        )

    merged.sort(key=lambda item: _interest_score(item, parsed.interests), reverse=True)
    selected = merged[: parsed.limit]
    result = FetchPlacesSuccess(city_name=parsed.city_name, places=selected)
    db.set_cached_city_data(cache_key, result.model_dump())
    return result


async def get_live_weather_async(latitude: float, longitude: float, days: int = 3) -> WeatherSuccess | ToolError:
    parsed = WeatherInput(latitude=latitude, longitude=longitude, days=days)
    cache_key = f"weather:{parsed.latitude:.2f}:{parsed.longitude:.2f}:{parsed.days}"
    cached = db.get_cached_city_data(cache_key, max_age_hours=2)
    if cached and cached.get("ok"):
        return WeatherSuccess(**cached)

    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": parsed.latitude,
        "longitude": parsed.longitude,
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        "forecast_days": parsed.days,
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT}) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            payload = resp.json()
    except Exception as exc:
        return ToolError(
            error_code="WEATHER_UPSTREAM_ERROR",
            message=f"Live weather lookup failed: {exc}",
            recovery_hint="Proceed with indoor/outdoor mix and verify forecast locally.",
        )

    daily = payload.get("daily") or {}
    dates = daily.get("time") or []
    codes = daily.get("weather_code") or []
    t_max = daily.get("temperature_2m_max") or []
    t_min = daily.get("temperature_2m_min") or []
    rain = daily.get("precipitation_probability_max") or []

    forecast: list[WeatherDay] = []
    for idx, dt in enumerate(dates):
        code = int(codes[idx]) if idx < len(codes) and codes[idx] is not None else 0
        rain_pct = int(rain[idx]) if idx < len(rain) and rain[idx] is not None else 0
        tmax_val = float(t_max[idx]) if idx < len(t_max) and t_max[idx] is not None else 25.0
        tmin_val = float(t_min[idx]) if idx < len(t_min) and t_min[idx] is not None else 18.0
        forecast.append(
            WeatherDay(
                date=str(dt),
                temp_max_c=round(tmax_val, 1),
                temp_min_c=round(tmin_val, 1),
                rain_probability=rain_pct,
                condition=WMO_WEATHER_LABELS.get(code, "Variable clouds"),
            )
        )

    if not forecast:
        return ToolError(
            error_code="WEATHER_EMPTY",
            message="Open-Meteo returned empty forecast rows.",
            recovery_hint="Retry with rounded coordinates.",
        )

    day1 = forecast[0]
    summary = (
        f"Day 1 ({day1.date}): {day1.condition}, "
        f"{math.floor(day1.temp_min_c)}–{math.ceil(day1.temp_max_c)}°C, "
        f"{day1.rain_probability}% rain probability."
    )
    result = WeatherSuccess(days=forecast, summary=summary)
    db.set_cached_city_data(cache_key, result.model_dump())
    return result


def validate_route_flow_tool(
    city_center_lat: float,
    city_center_lng: float,
    stops: list[dict[str, Any]],
    rain_probability_day1: int = 0,
    verified_places: list[PlaceCandidate] | None = None,
) -> ValidateRouteSuccess | ToolError:
    parsed_stops = [ProposedStop(**stop) if isinstance(stop, dict) else stop for stop in stops]
    return validate_route_deterministically(
        city_center_lat=city_center_lat,
        city_center_lng=city_center_lng,
        stops=parsed_stops,
        rain_probability_day1=rain_probability_day1,
        verified_places=verified_places,
    )


def search_community_trips_tool(query: str = "", limit: int = 8) -> dict[str, Any]:
    parsed = SearchTripsInput(query=query, limit=limit)
    items = db.query_public_trips(query=parsed.query, limit=parsed.limit)
    return {
        "ok": True,
        "count": len(items),
        "trips": items,
    }


def _run_sync(coro: Any) -> Any:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)
    import concurrent.futures

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(asyncio.run, coro).result()


def geocode_destination_tool(city_query: str) -> GeocodeSuccess | ToolError:
    return _run_sync(geocode_destination_async(city_query))


def fetch_real_places_tool(
    city_name: str,
    latitude: float,
    longitude: float,
    interests: list[str] | None = None,
    limit: int = 10,
) -> FetchPlacesSuccess | ToolError:
    return _run_sync(fetch_real_places_async(city_name, latitude, longitude, interests, limit))


def get_live_weather_tool(latitude: float, longitude: float, days: int = 3) -> WeatherSuccess | ToolError:
    return _run_sync(get_live_weather_async(latitude, longitude, days))


MCP_TOOL_REGISTRY: list[dict[str, Any]] = [
    {
        "name": "geocode_destination",
        "description": "Resolve a city query into verified latitude, longitude, country, and timezone using Open-Meteo Geocoding.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "city_query": {"type": "string", "description": "Destination city name, e.g. 'Jaipur' or 'Tokyo'."}
            },
            "required": ["city_query"],
        },
    },
    {
        "name": "fetch_real_places",
        "description": "Fetch verified landmarks, neighborhoods, coordinates, summaries, and real Wikipedia photo URLs near a city.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "city_name": {"type": "string"},
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
                "interests": {"type": "array", "items": {"type": "string"}},
                "limit": {"type": "integer", "default": 10},
            },
            "required": ["city_name", "latitude", "longitude"],
        },
    },
    {
        "name": "get_live_weather",
        "description": "Retrieve multi-day live weather forecast and precipitation probabilities from Open-Meteo.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
                "days": {"type": "integer", "default": 3},
            },
            "required": ["latitude", "longitude"],
        },
    },
    {
        "name": "validate_route_flow",
        "description": "Run deterministic Haversine distance, city radius, rain-outdoor, and coordinate-snapping guardrails on ordered trip stops.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "city_center_lat": {"type": "number"},
                "city_center_lng": {"type": "number"},
                "rain_probability_day1": {"type": "integer", "default": 0},
                "stops": {
                    "type": "array",
                    "items": {"type": "object"},
                    "description": "Ordered stops with place_id, name, category, day, time_slot, latitude, longitude, why_visit.",
                },
            },
            "required": ["city_center_lat", "city_center_lng", "stops"],
        },
    },
    {
        "name": "search_community_trips",
        "description": "Search published 3D community trips stored in PostgreSQL.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "default": ""},
                "limit": {"type": "integer", "default": 8},
            },
        },
    },
]
