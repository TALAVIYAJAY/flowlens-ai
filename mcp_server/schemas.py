"""Strict Pydantic schemas and recoverable error contracts for FlowLens 3D Travel MCP tools."""

from __future__ import annotations

from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, Field


class GuardrailStatus(str, Enum):
    CLEAR = "CLEAR"
    CAUTION = "CAUTION"
    HUMAN_CHECK = "HUMAN_CHECK"


class ToolError(BaseModel):
    """Structured error returned so AI agents can recover cleanly."""

    ok: Literal[False] = False
    error_code: str
    message: str
    recovery_hint: str


class GeocodeInput(BaseModel):
    city_query: str = Field(
        min_length=2,
        max_length=120,
        description="City or destination name to geocode (e.g. 'Jaipur', 'Tokyo', 'Paris').",
    )


class GeocodeSuccess(BaseModel):
    ok: Literal[True] = True
    name: str
    country: str
    latitude: float
    longitude: float
    timezone: str = "UTC"


class FetchPlacesInput(BaseModel):
    city_name: str = Field(min_length=2, max_length=120)
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    interests: list[str] = Field(
        default_factory=lambda: ["landmarks", "food"],
        description="Categories like landmarks, food, culture, nature, stays.",
    )
    limit: int = Field(default=10, ge=3, le=20)


class PlaceCandidate(BaseModel):
    place_id: str
    name: str
    category: str
    latitude: float
    longitude: float
    summary: str
    photo_url: str | None = None
    photos: list[str] = Field(default_factory=list)
    blueprint_3d: dict[str, Any] | None = None
    source: Literal["wikipedia", "openstreetmap", "photon_osm", "curated"]
    is_outdoor: bool = False
    is_premium: bool = True


class FetchPlacesSuccess(BaseModel):
    ok: Literal[True] = True
    city_name: str
    places: list[PlaceCandidate]


class WeatherInput(BaseModel):
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    days: int = Field(default=3, ge=1, le=5)


class WeatherDay(BaseModel):
    date: str
    temp_max_c: float
    temp_min_c: float
    rain_probability: int
    condition: str


class WeatherSuccess(BaseModel):
    ok: Literal[True] = True
    days: list[WeatherDay]
    summary: str


class ProposedStop(BaseModel):
    place_id: str = ""
    name: str
    category: str = "landmark"
    day: int = Field(default=1, ge=1, le=5)
    time_slot: str = Field(default="Morning")
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    why_visit: str
    photo_url: str | None = None
    photos: list[str] = Field(default_factory=list)
    blueprint_3d: dict[str, Any] | None = None
    is_outdoor: bool = False
    is_premium: bool = True


class ValidatedStop(BaseModel):
    order: int
    place_id: str
    name: str
    category: str
    day: int
    time_slot: str
    latitude: float
    longitude: float
    why_visit: str
    photo_url: str | None = None
    photos: list[str] = Field(default_factory=list)
    blueprint_3d: dict[str, Any] | None = None
    is_outdoor: bool
    is_premium: bool = True
    distance_from_prev_km: float
    transit_minutes: int
    transit_mode: str
    guardrail_status: GuardrailStatus
    guardrail_note: str


class Landmark3DBlueprintInput(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    category: str = Field(default="Landmark", max_length=80)
    city: str = Field(default="", max_length=80)
    summary: str = Field(default="", max_length=400)


class ValidateRouteInput(BaseModel):
    city_center_lat: float = Field(ge=-90.0, le=90.0)
    city_center_lng: float = Field(ge=-180.0, le=180.0)
    stops: list[ProposedStop] = Field(min_length=1, max_length=12)
    rain_probability_day1: int = Field(default=0, ge=0, le=100)


class ValidateRouteSuccess(BaseModel):
    ok: Literal[True] = True
    readiness_score: int = Field(ge=0, le=100)
    total_distance_km: float
    total_transit_minutes: int
    caution_count: int
    validated_stops: list[ValidatedStop]


class SearchTripsInput(BaseModel):
    query: str = Field(default="", max_length=120)
    limit: int = Field(default=12, ge=1, le=50)
