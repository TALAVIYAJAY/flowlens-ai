"""Deterministic spatial, coordinate-grounding, and weather guardrails."""

from __future__ import annotations

import math

from mcp_server.schemas import (
    GuardrailStatus,
    PlaceCandidate,
    ProposedStop,
    ToolError,
    ValidatedStop,
    ValidateRouteSuccess,
)

MAX_CITY_RADIUS_KM = 40.0
LARGE_HOP_KM = 15.0
RAIN_CAUTION_PCT = 50


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute exact great-circle distance in kilometers between two coordinates."""
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def validate_route_deterministically(
    *,
    city_center_lat: float,
    city_center_lng: float,
    stops: list[ProposedStop],
    rain_probability_day1: int = 0,
    verified_places: list[PlaceCandidate] | None = None,
) -> ValidateRouteSuccess | ToolError:
    """Enforce coordinate grounding, realistic transit spacing, and weather guardrails."""
    if len(stops) < 2:
        return ToolError(
            error_code="ROUTE_TOO_SHORT",
            message="At least 2 verified stops are required to build a Trip Flow.",
            recovery_hint="Pass 3 to 6 verified places from fetch_real_places.",
        )

    verified_by_id = {p.place_id: p for p in (verified_places or [])}
    validated: list[ValidatedStop] = []
    total_km = 0.0
    total_transit_min = 0
    caution_count = 0

    for idx, stop in enumerate(stops):
        # Snap coordinates to verified candidate if place_id matches so LLM cannot drift coords.
        matched = verified_by_id.get(stop.place_id)
        lat = matched.latitude if matched else stop.latitude
        lng = matched.longitude if matched else stop.longitude
        photo = matched.photo_url if (matched and matched.photo_url) else stop.photo_url
        photos = matched.photos if (matched and matched.photos) else list(stop.photos)
        if photo and photo not in photos:
            photos.insert(0, photo)
        blueprint_3d = matched.blueprint_3d if (matched and matched.blueprint_3d) else stop.blueprint_3d
        is_premium = matched.is_premium if matched else stop.is_premium

        dist_from_city = haversine_km(city_center_lat, city_center_lng, lat, lng)
        if dist_from_city > MAX_CITY_RADIUS_KM:
            return ToolError(
                error_code="COORDINATE_OUT_OF_BOUNDS",
                message=(
                    f"Stop '{stop.name}' is {dist_from_city} km from city center "
                    f"(exceeds {MAX_CITY_RADIUS_KM} km safety bound)."
                ),
                recovery_hint="Only use verified coordinates returned by fetch_real_places.",
            )

        if idx == 0:
            hop_km = 0.0
            transit_min = 0
            transit_mode = "Start"
        else:
            prev = validated[-1]
            hop_km = haversine_km(prev.latitude, prev.longitude, lat, lng)
            total_km += hop_km
            if hop_km <= 1.8:
                transit_mode = "Walk"
                transit_min = max(4, int(round(hop_km * 13)))
            else:
                transit_mode = "Cab / Transit"
                transit_min = max(8, int(round(hop_km * 3.2)))
            total_transit_min += transit_min

        status = GuardrailStatus.CLEAR
        notes: list[str] = []

        if hop_km > LARGE_HOP_KM:
            status = GuardrailStatus.CAUTION
            notes.append(f"{hop_km} km hop — allow extra transit buffer")

        if stop.is_outdoor and stop.day == 1 and rain_probability_day1 >= RAIN_CAUTION_PCT:
            status = GuardrailStatus.CAUTION
            notes.append(f"{rain_probability_day1}% rain chance — carry umbrella or keep indoor backup")

        if any(k in stop.name.lower() or k in stop.category.lower() for k in ("museum", "palace", "fort", "temple", "stay", "hotel")):
            if status == GuardrailStatus.CLEAR:
                status = GuardrailStatus.HUMAN_CHECK
            notes.append("Verify local entry hours & tickets before arrival")

        if status == GuardrailStatus.CAUTION:
            caution_count += 1

        validated.append(
            ValidatedStop(
                order=idx + 1,
                place_id=stop.place_id or f"stop_{idx + 1}",
                name=stop.name,
                category=stop.category,
                day=stop.day,
                time_slot=stop.time_slot,
                latitude=lat,
                longitude=lng,
                why_visit=stop.why_visit,
                photo_url=photo,
                photos=photos,
                blueprint_3d=blueprint_3d,
                is_outdoor=stop.is_outdoor,
                is_premium=is_premium,
                distance_from_prev_km=hop_km,
                transit_minutes=transit_min,
                transit_mode=transit_mode,
                guardrail_status=status,
                guardrail_note="; ".join(notes) if notes else "Clear conditions & smooth proximity",
            )
        )

    score = max(55, min(98, 96 - (caution_count * 9)))
    return ValidateRouteSuccess(
        readiness_score=score,
        total_distance_km=round(total_km, 2),
        total_transit_minutes=total_transit_min,
        caution_count=caution_count,
        validated_stops=validated,
    )
