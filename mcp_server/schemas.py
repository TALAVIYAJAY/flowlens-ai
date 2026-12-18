"""Strict Pydantic schemas and recoverable error contracts for FlowLens UrbanTwin MCP tools."""

from __future__ import annotations

from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, Field


class BusinessType(str, Enum):
    CAFE = "cafe"
    EV_STATION = "ev_station"
    GYM = "gym"
    PHARMACY = "pharmacy"
    RETAIL_SHOP = "retail_shop"


class GuardrailStatus(str, Enum):
    CLEAR = "CLEAR"
    CAUTION = "CAUTION"
    HUMAN_CHECK = "HUMAN_CHECK"


class ToolError(BaseModel):
    """Structured error returned so autonomous agents recover cleanly."""

    ok: Literal[False] = False
    error_code: str
    message: str
    recovery_hint: str


class GeocodeInput(BaseModel):
    city_query: str = Field(min_length=2, max_length=120)


class GeocodeSuccess(BaseModel):
    ok: Literal[True] = True
    name: str
    country: str
    latitude: float
    longitude: float
    timezone: str = "UTC"


class NearbyPlace(BaseModel):
    name: str
    kind: str
    role: Literal["competitor", "demand_anchor"]
    distance_m: int
    latitude: float
    longitude: float


class SpatialScanInput(BaseModel):
    city_name: str = Field(min_length=2, max_length=120)
    business_type: BusinessType = BusinessType.CAFE
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    radius_m: int = Field(default=1200, ge=300, le=5000)


class SpatialScanSuccess(BaseModel):
    ok: Literal[True] = True
    city_name: str
    business_type: BusinessType
    latitude: float
    longitude: float
    competitor_count: int
    nearest_competitor_m: int
    demand_anchor_count: int
    transit_count: int
    rain_probability_avg: int
    temp_max_c: float
    nearby_places: list[NearbyPlace]


class FeatureContribution(BaseModel):
    feature: str
    value: str
    impact_pts: float
    direction: Literal["positive", "negative", "neutral"]


class MLScoringSuccess(BaseModel):
    ok: Literal[True] = True
    viability_score: int = Field(ge=0, le=100)
    saturation_pct: int = Field(ge=0, le=100)
    break_even_months: int = Field(ge=3, le=36)
    cluster_label: str
    rmse: float
    r2: float
    drift_psi: float
    feature_contributions: list[FeatureContribution]
    guardrail_status: GuardrailStatus
    guardrail_notes: list[str]


class AnalyzeSiteRequest(BaseModel):
    city: str = Field(default="Jaipur", min_length=2, max_length=80)
    business_type: BusinessType = BusinessType.CAFE
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    label: str = Field(default="", max_length=160)
    workspace_id: int | None = None
    user_id: int | None = None
    publish: bool = False
    skip_llm: bool = False


class SearchSitesInput(BaseModel):
    query: str = Field(default="", max_length=120)
    limit: int = Field(default=12, ge=1, le=50)
