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
    Landmark3DBlueprintInput,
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
HTTP_TIMEOUT_SECONDS = 5.0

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
        "subtitle": "Hawa Mahal, Amber Fort, Jal Mahal & bazaar flow",
        "badge": "Heritage Flow",
    },
    {
        "id": "tokyo-skyline",
        "label": "Tokyo Skyline",
        "city": "Tokyo",
        "country": "Japan",
        "days": 2,
        "interests": ["Nightlife & Streets", "Food & Cafes", "Nature & Views"],
        "subtitle": "Sensō-ji, Tokyo Skytree, Meiji Shrine & Shibuya",
        "badge": "Urban Lens",
    },
    {
        "id": "dubai-creek",
        "label": "Dubai Creek & Frame",
        "city": "Dubai",
        "country": "UAE",
        "days": 2,
        "interests": ["Culture & Landmarks", "Nature & Views", "Nightlife & Streets"],
        "subtitle": "Al Fahidi Creek, Dubai Frame & Burj Khalifa",
        "badge": "Contrast Tour",
    },
    {
        "id": "paris-seine",
        "label": "Paris Left Bank",
        "city": "Paris",
        "country": "France",
        "days": 2,
        "interests": ["Museums & Art", "Food & Cafes", "Culture & Landmarks"],
        "subtitle": "Louvre Pyramid, Musée d'Orsay & Eiffel Tower",
        "badge": "Art Walk",
    },
]

CURATED_EXPERIENCES: dict[str, list[dict[str, Any]]] = {
    "jaipur": [
        {
            "id": "jpr-heritage-pass",
            "title": "Hawa Mahal & Amber Fort Heritage Entry Pass",
            "provider": "FlowLens Verified Partner (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Includes Hawa Mahal rooftop deck access + stepwell guide",
        },
        {
            "id": "jpr-bazaar-walk",
            "title": "Johari & Bapu Bazaar Street Food Lens Walk",
            "provider": "Jaipur Guild Collective (Testnet Demo)",
            "duration": "2.5 hrs",
            "price_pi": 0.05,
            "highlights": "Guided courtyard tasting + golden-hour terrace viewpoint",
        },
    ],
    "tokyo": [
        {
            "id": "tyo-shibuya-pass",
            "title": "Asakusa Dawn & Tokyo Skytree Horizon Pass",
            "provider": "Tokyo Lens Guides (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Observation deck window + alley izakaya tasting map",
        },
        {
            "id": "tyo-museum-pass",
            "title": "Meiji Forest & Harajuku Tea Pavilion Pass",
            "provider": "Edo Heritage Circle (Testnet Demo)",
            "duration": "2.5 hrs",
            "price_pi": 0.05,
            "highlights": "Timed tea pavilion seating + shrine walking guide",
        },
    ],
    "dubai": [
        {
            "id": "dxb-creek-pass",
            "title": "Al Fahidi Courtyard & Sunset Abra Crossing Pass",
            "provider": "Creek Culture Co. (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Museum courtyard entry + reserved creek boat crossing",
        },
        {
            "id": "dxb-frame-pass",
            "title": "Dubai Frame Skybridge & Fountain Flow Pass",
            "provider": "Skyline Lens Pass (Testnet Demo)",
            "duration": "2 hrs",
            "price_pi": 0.05,
            "highlights": "Glass floor skybridge slot + downtown waterfront route",
        },
    ],
    "paris": [
        {
            "id": "par-seine-pass",
            "title": "Louvre Courtyard & Seine River Cruiser Pass",
            "provider": "Rive Gauche Guides (Testnet Demo)",
            "duration": "3 hrs",
            "price_pi": 0.05,
            "highlights": "Timed museum window + golden-hour Seine boarding",
        },
        {
            "id": "par-eiffel-pass",
            "title": "Champ de Mars Sunset & Patisserie Lens Walk",
            "provider": "Paris Taste Lab (Testnet Demo)",
            "duration": "2.5 hrs",
            "price_pi": 0.05,
            "highlights": "Artisan bakery tasting + Eiffel sparkle viewpoint",
        },
    ],
}

# Verified flagship city landmarks matched directly against Wikipedia page titles for genuine multi-angle photos
FLAGSHIP_CITY_LANDMARKS: dict[str, list[dict[str, Any]]] = {
    "jaipur": [
        {"wiki": "Hawa Mahal", "name": "Hawa Mahal", "category": "Landmark & Heritage", "lat": 26.9239, "lng": 75.8267, "outdoor": True},
        {"wiki": "Amber Fort", "name": "Amber Fort", "category": "Landmark & Heritage", "lat": 26.9855, "lng": 75.8513, "outdoor": True},
        {"wiki": "City Palace, Jaipur", "name": "City Palace, Jaipur", "category": "Landmark & Heritage", "lat": 26.9255, "lng": 75.8236, "outdoor": False},
        {"wiki": "Jantar Mantar, Jaipur", "name": "Jantar Mantar, Jaipur", "category": "Museum & Art", "lat": 26.9247, "lng": 75.8245, "outdoor": True},
        {"wiki": "Jal Mahal", "name": "Jal Mahal", "category": "Nature & Viewpoint", "lat": 26.9530, "lng": 75.8462, "outdoor": True},
        {"wiki": "Nahargarh Fort", "name": "Nahargarh Fort", "category": "Nature & Viewpoint", "lat": 26.9373, "lng": 75.8155, "outdoor": True},
        {"wiki": "Albert Hall Museum", "name": "Albert Hall Museum", "category": "Museum & Art", "lat": 26.9116, "lng": 75.8194, "outdoor": False},
        {"wiki": "Patrika Gate", "name": "Patrika Gate", "category": "Landmark & Heritage", "lat": 26.8439, "lng": 75.8005, "outdoor": True},
    ],
    "tokyo": [
        {"wiki": "Sensō-ji", "name": "Sensō-ji", "category": "Landmark & Heritage", "lat": 35.7148, "lng": 139.7967, "outdoor": True},
        {"wiki": "Tokyo Skytree", "name": "Tokyo Skytree", "category": "Nature & Viewpoint", "lat": 35.7101, "lng": 139.8107, "outdoor": False},
        {"wiki": "Meiji Jingu", "name": "Meiji Jingu", "category": "Nature & Viewpoint", "lat": 35.6764, "lng": 139.6993, "outdoor": True},
        {"wiki": "Shibuya Crossing", "name": "Shibuya Crossing", "category": "Food & Street Life", "lat": 35.6595, "lng": 139.7004, "outdoor": True},
        {"wiki": "Tokyo Tower", "name": "Tokyo Tower", "category": "Landmark & Heritage", "lat": 35.6586, "lng": 139.7454, "outdoor": False},
        {"wiki": "Imperial Palace, Tokyo", "name": "Tokyo Imperial Palace", "category": "Landmark & Heritage", "lat": 35.6852, "lng": 139.7528, "outdoor": True},
    ],
    "dubai": [
        {"wiki": "Burj Khalifa", "name": "Burj Khalifa", "category": "Landmark & Heritage", "lat": 25.1972, "lng": 55.2744, "outdoor": False},
        {"wiki": "Dubai Frame", "name": "Dubai Frame", "category": "Nature & Viewpoint", "lat": 25.2355, "lng": 55.3003, "outdoor": False},
        {"wiki": "Al Fahidi Historical Neighbourhood", "name": "Al Fahidi Historical Neighbourhood", "category": "Landmark & Heritage", "lat": 25.2637, "lng": 55.2972, "outdoor": True},
        {"wiki": "Museum of the Future", "name": "Museum of the Future", "category": "Museum & Art", "lat": 25.2192, "lng": 55.2819, "outdoor": False},
        {"wiki": "Burj Al Arab", "name": "Burj Al Arab", "category": "Nature & Viewpoint", "lat": 25.1412, "lng": 55.1852, "outdoor": True},
    ],
    "paris": [
        {"wiki": "Eiffel Tower", "name": "Eiffel Tower", "category": "Landmark & Heritage", "lat": 48.8584, "lng": 2.2945, "outdoor": True},
        {"wiki": "Louvre", "name": "Louvre Museum", "category": "Museum & Art", "lat": 48.8606, "lng": 2.3376, "outdoor": False},
        {"wiki": "Musée d'Orsay", "name": "Musée d'Orsay", "category": "Museum & Art", "lat": 48.8600, "lng": 2.3266, "outdoor": False},
        {"wiki": "Notre-Dame de Paris", "name": "Notre-Dame de Paris", "category": "Landmark & Heritage", "lat": 48.8530, "lng": 2.3499, "outdoor": True},
        {"wiki": "Arc de Triomphe", "name": "Arc de Triomphe", "category": "Landmark & Heritage", "lat": 48.8738, "lng": 2.2950, "outdoor": True},
        {"wiki": "Sacré-Cœur, Paris", "name": "Sacré-Cœur Basilica", "category": "Nature & Viewpoint", "lat": 48.8867, "lng": 2.3431, "outdoor": True},
    ],
    "agra": [
        {"wiki": "Taj Mahal", "name": "Taj Mahal", "category": "Landmark & Heritage", "lat": 27.1751, "lng": 78.0421, "outdoor": True},
        {"wiki": "Agra Fort", "name": "Agra Fort", "category": "Landmark & Heritage", "lat": 27.1795, "lng": 78.0211, "outdoor": True},
        {"wiki": "Mehtab Bagh", "name": "Mehtab Bagh", "category": "Nature & Viewpoint", "lat": 27.1801, "lng": 78.0421, "outdoor": True},
        {"wiki": "Itmad-ud-Daulah", "name": "Tomb of I'timād-ud-Daulah", "category": "Landmark & Heritage", "lat": 27.1929, "lng": 78.0309, "outdoor": True},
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

BLOCKED_POI_TERMS = (
    "lok sabha",
    "vidhan sabha",
    "constituency",
    "electoral",
    "parliamentary",
    "assembly segment",
    "tehsil",
    "taluka",
    "district",
    "census",
    "municipality",
    "municipal corporation",
    "railway division",
    "postal division",
    "list of",
    "demographics",
    "economy of",
    "geography of",
    "history of",
    "hospital",
    "university",
    "school",
    "pincode",
)

BLOCKED_IMAGE_TERMS = (
    ".svg",
    ".pdf",
    "locator",
    "election",
    "constituency",
    "district",
    "blank_map",
    "flag_of",
    "coat_of_arms",
    "emblem",
    "seal_of",
    "map_of",
    "_map.",
    "india_",
    "commons-logo",
    "question_book",
    "ambox",
    "crystal_clear",
)

VERIFIED_SKETCHFAB_UIDS: dict[str, str] = {
    "taj mahal": "f5f69f1d7e764eecb2dafd948d6b9fde",
    "eiffel tower": "8def3a38e528489b8aedbcff7307d065",
    "louvre": "6130243bcfda400ebb4475358cd73a5d",
    "notre-dame": "10fd888a98c249bd926d60e60c8266d2",
    "notre dame": "10fd888a98c249bd926d60e60c8266d2",
    "burj khalifa": "844f0c072a8e449aaa88c2e977a139e2",
    "sensō-ji": "954b2ac9c2304d7f86b93f9a39bf7a59",
    "senso-ji": "954b2ac9c2304d7f86b93f9a39bf7a59",
    "tokyo tower": "3d956fc7f6964b5ea685cab9e6f4797a",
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
    "gate",
    "mahal",
)

INDOOR_KEYWORDS = (
    "museum",
    "gallery",
    "exhibition",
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


def _is_valid_poi_title(title: str) -> bool:
    low = (title or "").strip().lower()
    if len(low) < 3:
        return False
    return not any(term in low for term in BLOCKED_POI_TERMS)


def _is_valid_photo_url(url: str | None) -> bool:
    if not url:
        return False
    low = url.lower()
    if not low.startswith(("https://", "http://")):
        return False
    return not any(term in low for term in BLOCKED_IMAGE_TERMS)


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
    if any(k in blob for k in ("fort", "palace", "mahal", "castle", "monument", "temple", "shrine", "mosque", "cathedral", "gate")):
        return "Landmark & Heritage"
    if any(k in blob for k in ("park", "garden", "lake", "river", "mountain", "beach", "viewpoint", "tower")):
        return "Nature & Viewpoint"
    if any(k in blob for k in ("market", "bazaar", "cafe", "restaurant", "street", "square", "crossing")):
        return "Food & Street Life"
    return "City Landmark"


def _compute_base_blueprint(name: str, category: str, city: str, summary: str) -> dict[str, Any]:
    blob = f"{name} {category} {city} {summary}".lower()

    if "hawa mahal" in blob:
        return {
            "archetype": "stepped_sandstone_palace",
            "primary_color": "#d9736a",
            "accent_color": "#f6c28b",
            "trim_color": "#f8ede3",
            "glow_color": "#fbbf24",
            "stories": 5,
            "width_m": 18,
            "depth_m": 9,
            "height_m": 15,
            "bays_cols": 9,
            "mood": "golden_hour",
            "hotspots": [
                {"label": "953 Jharokha Windows", "detail": "Honeycomb lattice bays engineered to channel cool Venturi breezes.", "x": 0.0, "y": 2.4, "z": 1.65},
                {"label": "Sharad Mandir Top Crown", "detail": "Five-story pyramidal upper pavilion overlooking Jantar Mantar.", "x": 0.0, "y": 4.2, "z": 0.6},
                {"label": "Curved Bangla Roof Domes", "detail": "Rajasthani fluted cupolas and overhanging stone chhajjas.", "x": -1.4, "y": 3.2, "z": 1.1},
                {"label": "Rear Imperial Courtyard", "detail": "Main visitor entrance opposite Sireh Deori Bazaar.", "x": 0.0, "y": 1.0, "z": -1.55},
            ],
        }

    if "amber" in blob or "nahargarh" in blob or "fort" in blob or "castle" in blob:
        return {
            "archetype": "hilltop_fort",
            "primary_color": "#c9966b",
            "accent_color": "#e5b887",
            "trim_color": "#fef3c7",
            "glow_color": "#f59e0b",
            "stories": 3,
            "width_m": 16,
            "depth_m": 14,
            "height_m": 12,
            "bays_cols": 6,
            "mood": "amber_dusk",
            "hotspots": [
                {"label": "Battlement Ramparts", "detail": "Fortified stone perimeter with elevated corner watchtowers.", "x": 1.8, "y": 2.2, "z": 1.6},
                {"label": "Sheesh Courtyard Hall", "detail": "Central open-air colonnade pavilion and step fountain.", "x": 0.0, "y": 1.7, "z": 0.0},
                {"label": "Suraj Pol Gatehouse", "detail": "Arched monumental entrance facing sunrise cliffs.", "x": 0.0, "y": 1.3, "z": 1.9},
            ],
        }

    if "eiffel" in blob or "skytree" in blob or "tokyo tower" in blob:
        is_skytree = "skytree" in blob
        return {
            "archetype": "lattice_tower",
            "primary_color": "#7dd3fc" if is_skytree else "#94a3b8",
            "accent_color": "#38bdf8" if is_skytree else "#fbbf24",
            "trim_color": "#e2e8f0",
            "glow_color": "#38bdf8" if is_skytree else "#f59e0b",
            "stories": 4,
            "width_m": 10,
            "depth_m": 10,
            "height_m": 22,
            "bays_cols": 4,
            "mood": "neon_night",
            "hotspots": [
                {"label": "Four-Pier Steel Legs", "detail": "Sweeping tapered lattice foundation framing the promenade.", "x": 1.1, "y": 0.9, "z": 1.1},
                {"label": "Mid Observation Deck", "detail": "360-degree glass panorama ring suspended above the city.", "x": 0.0, "y": 2.6, "z": 0.85},
                {"label": "Upper Spire Needle", "detail": "Broadcast & illumination crown visible miles across the skyline.", "x": 0.0, "y": 4.9, "z": 0.2},
            ],
        }

    if "burj" in blob or "skyscraper" in blob:
        return {
            "archetype": "spire_skyscraper",
            "primary_color": "#38bdf8",
            "accent_color": "#bae6fd",
            "trim_color": "#e0f2fe",
            "glow_color": "#60a5fa",
            "stories": 6,
            "width_m": 9,
            "depth_m": 9,
            "height_m": 24,
            "bays_cols": 8,
            "mood": "neon_night",
            "hotspots": [
                {"label": "Y-Plan Tripartite Base", "detail": "Three setback wings stabilizing ultra-tall wind loads.", "x": 1.2, "y": 1.1, "z": 1.0},
                {"label": "At the Top Terrace", "detail": "Stepped glass observatory tier overlooking waterfront fountains.", "x": 0.0, "y": 3.5, "z": 0.55},
                {"label": "Telescopic Pinnacle Spire", "detail": "Slender central steel spire soaring into the upper tier.", "x": 0.0, "y": 5.3, "z": 0.15},
            ],
        }

    if "frame" in blob or "patrika" in blob or "arc de" in blob or "gate" in blob:
        is_patrika = "patrika" in blob
        return {
            "archetype": "modern_frame",
            "primary_color": "#e07a5f" if is_patrika else "#eab308",
            "accent_color": "#f4d35e" if is_patrika else "#fde047",
            "trim_color": "#fef3c7",
            "glow_color": "#fbbf24",
            "stories": 4,
            "width_m": 14,
            "depth_m": 7,
            "height_m": 17,
            "bays_cols": 5,
            "mood": "golden_hour",
            "hotspots": [
                {"label": "Twin Monumental Pillars", "detail": "Symmetrical towers framing the city horizon axis.", "x": -1.35, "y": 2.3, "z": 0.5},
                {"label": "Skybridge Crown Span", "detail": "Panoramic top crossing connecting north and south views.", "x": 0.0, "y": 4.2, "z": 0.5},
                {"label": "Plinth Plaza Pool", "detail": "Reflecting walkway centering photos along the grand arch.", "x": 0.0, "y": 0.4, "z": 1.4},
            ],
        }

    if "louvre" in blob or "pyramid" in blob:
        return {
            "archetype": "glass_pyramid_museum",
            "primary_color": "#d6c7b2",
            "accent_color": "#38bdf8",
            "trim_color": "#f8fafc",
            "glow_color": "#7dd3fc",
            "stories": 3,
            "width_m": 17,
            "depth_m": 13,
            "height_m": 12,
            "bays_cols": 7,
            "mood": "amber_dusk",
            "hotspots": [
                {"label": "Central Glass Pyramid", "detail": "Illuminated triangular steel-and-glass museum lobby.", "x": 0.0, "y": 1.8, "z": 0.4},
                {"label": "U-Wing Classical Gallery", "detail": "Symmetrical limestone Renaissance museum wings.", "x": -1.8, "y": 1.6, "z": -0.7},
                {"label": "Cour Napoléon Terrace", "detail": "Pedestrian stone plaza with twin reflecting pools.", "x": 1.1, "y": 0.4, "z": 1.2},
            ],
        }

    if "sensō" in blob or "senso" in blob or "meiji" in blob or "temple" in blob or "shrine" in blob or "pagoda" in blob:
        return {
            "archetype": "pagoda_shrine",
            "primary_color": "#dc2626",
            "accent_color": "#f59e0b",
            "trim_color": "#fef2f2",
            "glow_color": "#fbbf24",
            "stories": 3,
            "width_m": 13,
            "depth_m": 11,
            "height_m": 14,
            "bays_cols": 5,
            "mood": "amber_dusk",
            "hotspots": [
                {"label": "Sweeping Upturned Eaves", "detail": "Layered timber roof tiers sheltering painted sacred beams.", "x": 0.0, "y": 2.8, "z": 1.2},
                {"label": "Main Entrance Portal", "detail": "Lantern approach walkway flanked by cedar pillars.", "x": 0.0, "y": 1.1, "z": 1.6},
                {"label": "Finial Spire Crown", "detail": "Bronze sacred spire rising from the top sanctuary roof.", "x": 0.0, "y": 4.2, "z": 0.2},
            ],
        }

    if "museum" in blob or "orsay" in blob or "albert" in blob or "palace" in blob:
        return {
            "archetype": "classical_colonade",
            "primary_color": "#d6be9c",
            "accent_color": "#38bdf8",
            "trim_color": "#f8fafc",
            "glow_color": "#fbbf24",
            "stories": 3,
            "width_m": 16,
            "depth_m": 11,
            "height_m": 12,
            "bays_cols": 7,
            "mood": "golden_hour",
            "hotspots": [
                {"label": "Grand Colonnade Porch", "detail": "Fluted exterior columns and carved stone arches.", "x": 0.0, "y": 1.7, "z": 1.5},
                {"label": "Vaulted Exhibition Dome", "detail": "Central rotunda bringing zenith daylight into main galleries.", "x": 0.0, "y": 3.1, "z": 0.0},
                {"label": "Forecourt Promenade", "detail": "Pedestrian steps linking neighboring cultural stops.", "x": 1.2, "y": 0.5, "z": 1.6},
            ],
        }

    # Default contemporary pavilion / neighborhood focal landmark
    return {
        "archetype": "modern_pavilion",
        "primary_color": "#475569",
        "accent_color": "#10b981",
        "trim_color": "#e2e8f0",
        "glow_color": "#38bdf8",
        "stories": 3,
        "width_m": 13,
        "depth_m": 10,
        "height_m": 11,
        "bays_cols": 5,
        "mood": "golden_hour",
        "hotspots": [
            {"label": "Primary Street Facade", "detail": f"Street-level entry & pedestrian gathering plaza at {name}.", "x": 0.0, "y": 1.3, "z": 1.4},
            {"label": "Elevated Viewing Terrace", "detail": "360-degree sightline terrace framing the surrounding district.", "x": 1.0, "y": 2.4, "z": 0.4},
        ],
    }


def synthesize_landmark_3d_blueprint(
    name: str,
    category: str = "Landmark",
    city: str = "",
    summary: str = "",
    panorama_url: str | None = None,
) -> dict[str, Any]:
    """Build AR/VR spatial metadata + hotspots + verified Sketchfab UID if matched."""
    bp = _compute_base_blueprint(name, category, city, summary)
    blob = f"{name} {category} {city} {summary}".lower()
    sketchfab_uid = next((uid for key, uid in VERIFIED_SKETCHFAB_UIDS.items() if key in blob), None)
    if sketchfab_uid:
        bp["sketchfab_uid"] = sketchfab_uid
    if panorama_url:
        bp["panorama_url"] = panorama_url
    return bp


def _interest_score(place: PlaceCandidate, interests: list[str]) -> float:
    score = 0.0
    if place.is_premium:
        score += 4.0
    if place.photo_url:
        score += 3.0
    if len(place.photos) > 1:
        score += 1.5
    if place.source == "wikipedia":
        score += 1.5
    blob = f"{place.name} {place.category} {place.summary}".lower()
    for interest in interests:
        tokens = [tok for tok in re.split(r"[^a-z]+", interest.lower()) if len(tok) > 2]
        if any(tok in blob for tok in tokens):
            score += 2.5
        if "food" in interest.lower() and any(w in blob for w in ("market", "bazaar", "cafe", "food", "restaurant", "bakery")):
            score += 2.0
        if "museum" in interest.lower() and any(w in blob for w in ("museum", "gallery", "palace", "art")):
            score += 2.0
        if "nature" in interest.lower() and any(w in blob for w in ("park", "garden", "lake", "creek", "hill", "view", "jal mahal")):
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
    cache_key = f"geo:v2:{_slugify(cleaned)}"
    cached = db.get_cached_city_data(cache_key, max_age_hours=24)
    if cached and cached.get("ok"):
        return GeocodeSuccess(**cached)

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


async def _fetch_commons_photos_for_landmark(
    client: httpx.AsyncClient,
    landmark_name: str,
    city_name: str,
    limit: int = 4,
) -> list[str]:
    """Fetch 2-4 verified Wikimedia Commons JPEG photographs for a landmark."""
    url = "https://commons.wikimedia.org/w/api.php"
    params = {
        "action": "query",
        "generator": "search",
        "gsrnamespace": 6,
        "gsrsearch": f"{landmark_name} {city_name}",
        "gsrlimit": 6,
        "prop": "imageinfo",
        "iiprop": "url|size",
        "iiurlwidth": 1600,
        "format": "json",
    }
    try:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()
    except Exception:
        return []

    pages = (payload.get("query") or {}).get("pages") or {}
    urls: list[str] = []
    for page in pages.values():
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        candidate_url = str(infos[0].get("thumburl") or infos[0].get("url") or "")
        if _is_valid_photo_url(candidate_url) and candidate_url not in urls:
            urls.append(candidate_url)
            if len(urls) >= limit:
                break
    return urls


async def _fetch_flagship_places(
    client: httpx.AsyncClient,
    city_name: str,
) -> list[PlaceCandidate]:
    """Resolve curated flagship city landmarks with real Wikipedia extracts + photos."""
    city_key = next((k for k in FLAGSHIP_CITY_LANDMARKS if k in city_name.lower()), None)
    if not city_key:
        return []

    specs = FLAGSHIP_CITY_LANDMARKS[city_key]
    titles = "|".join(item["wiki"] for item in specs)
    url = "https://en.wikipedia.org/w/api.php"
    params = {
        "action": "query",
        "titles": titles,
        "prop": "pageimages|extracts",
        "pithumbsize": 960,
        "exintro": 1,
        "explaintext": 1,
        "exsentences": 2,
        "format": "json",
    }
    wiki_by_title: dict[str, dict[str, Any]] = {}
    try:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        pages = ((resp.json().get("query") or {}).get("pages")) or {}
        for page in pages.values():
            t = str(page.get("title") or "").strip().lower()
            if t:
                wiki_by_title[t] = page
    except Exception:
        pass

    results: list[PlaceCandidate] = []
    for idx, spec in enumerate(specs):
        page = wiki_by_title.get(spec["wiki"].lower()) or wiki_by_title.get(spec["name"].lower()) or {}
        thumb = (page.get("thumbnail") or {}).get("source")
        primary_photo = str(thumb) if _is_valid_photo_url(thumb) else None
        summary = str(page.get("extract") or "").strip()
        if not summary:
            summary = f"Premier {spec['category'].lower()} destination in {city_name}."
        bp = synthesize_landmark_3d_blueprint(
            "Hawa Mahal",
            "Landmark & Heritage",
            "Jaipur",
            summary=summary,
            panorama_url="https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Hawa_Mahal_in_Jaipur_in_2016_01.jpg/1920px-Hawa_Mahal_in_Jaipur_in_2016_01.jpg",
        ) if spec["name"] == "Hawa Mahal" else synthesize_landmark_3d_blueprint(spec["name"], spec["category"], city_name, summary)
        results.append(
            PlaceCandidate(
                place_id=f"flag-{city_key}-{idx + 1}",
                name=spec["name"],
                category=spec["category"],
                latitude=float(spec["lat"]),
                longitude=float(spec["lng"]),
                summary=summary[:260],
                photo_url=primary_photo,
                photos=[primary_photo] if primary_photo else [],
                blueprint_3d=bp,
                source="wikipedia",
                is_outdoor=bool(spec["outdoor"]),
                is_premium=True,
            )
        )
    return results


async def _fetch_wikipedia_places(
    client: httpx.AsyncClient,
    city_name: str,
    latitude: float,
    longitude: float,
) -> list[PlaceCandidate]:
    url = "https://en.wikipedia.org/w/api.php"
    params = {
        "action": "query",
        "generator": "geosearch",
        "ggscoord": f"{latitude}|{longitude}",
        "ggsradius": 10000,
        "ggslimit": 24,
        "prop": "pageimages|coordinates|extracts",
        "pithumbsize": 960,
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
        if not _is_valid_poi_title(title):
            continue
        coords = (page.get("coordinates") or [{}])[0]
        lat = coords.get("lat")
        lon = coords.get("lon")
        if lat is None or lon is None:
            continue
        summary = str(page.get("extract") or "").strip()
        if not summary:
            summary = f"Verified landmark in {city_name}."
        thumb = (page.get("thumbnail") or {}).get("source")
        primary_photo = str(thumb) if _is_valid_photo_url(thumb) else None
        category = _infer_category(title, summary)
        bp = synthesize_landmark_3d_blueprint(title, category, city_name, summary)
        candidates.append(
            PlaceCandidate(
                place_id=f"wiki-{page.get('pageid', _slugify(title))}",
                name=title,
                category=category,
                latitude=float(lat),
                longitude=float(lon),
                summary=summary[:260],
                photo_url=primary_photo,
                photos=[primary_photo] if primary_photo else [],
                blueprint_3d=bp,
                source="wikipedia",
                is_outdoor=_infer_is_outdoor(title, category, summary),
                is_premium=bool(primary_photo),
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
    query_term = "landmark monument palace"
    if interests:
        first = interests[0].lower()
        if "food" in first:
            query_term = "market bazaar food square"
        elif "museum" in first:
            query_term = "museum art gallery"
        elif "nature" in first:
            query_term = "park garden lake viewpoint"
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
        if not name or name.lower() == city_name.strip().lower() or not _is_valid_poi_title(name):
            continue
        osm_value = str(props.get("osm_value") or "")
        district = str(props.get("district") or props.get("suburb") or props.get("street") or "").strip()
        category = _infer_category(name, district, osm_value)
        summary = f"{category} in {district}, {city_name}." if district else f"{category} in {city_name} verified via OpenStreetMap."
        bp = synthesize_landmark_3d_blueprint(name, category, city_name, summary)
        candidates.append(
            PlaceCandidate(
                place_id=f"osm-{props.get('osm_id', idx)}-{_slugify(name)[:18]}",
                name=name,
                category=category,
                latitude=lat,
                longitude=lon,
                summary=summary,
                photo_url=None,
                photos=[],
                blueprint_3d=bp,
                source="photon_osm",
                is_outdoor=_infer_is_outdoor(name, category, summary),
                is_premium=False,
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
    cache_key = f"places:v4:{_slugify(parsed.city_name)}:{parsed.latitude:.2f}:{parsed.longitude:.2f}:{interest_key}:{parsed.limit}"
    cached = db.get_cached_city_data(cache_key, max_age_hours=12)
    if cached and cached.get("ok"):
        return FetchPlacesSuccess(**cached)

    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT}) as client:
        flagship_places, wiki_places, photon_places = await asyncio.gather(
            _fetch_flagship_places(client, parsed.city_name),
            _fetch_wikipedia_places(client, parsed.city_name, parsed.latitude, parsed.longitude),
            _fetch_photon_places(client, parsed.city_name, parsed.latitude, parsed.longitude, parsed.interests),
        )

        merged: list[PlaceCandidate] = []
        seen_names: set[str] = set()
        for candidate in flagship_places + wiki_places + photon_places:
            norm = re.sub(r"[^a-z0-9]", "", candidate.name.lower())
            if not norm or norm in seen_names:
                continue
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

        # Enrich top 4 selected landmarks with multi-angle Wikimedia Commons photos within a strict 4s budget
        gallery_targets = selected[:4]
        try:
            gallery_lists = await asyncio.wait_for(
                asyncio.gather(
                    *[
                        _fetch_commons_photos_for_landmark(client, item.name, parsed.city_name, limit=4)
                        for item in gallery_targets
                    ],
                    return_exceptions=True,
                ),
                timeout=4.0,
            )
            for item, extras in zip(gallery_targets, gallery_lists):
                if not isinstance(extras, list):
                    continue
                combined = list(item.photos)
                for url in extras:
                    if url not in combined:
                        combined.append(url)
                item.photos = combined[:5]
                if not item.photo_url and item.photos:
                    item.photo_url = item.photos[0]
        except Exception:
            pass

    result = FetchPlacesSuccess(city_name=parsed.city_name, places=selected)
    db.set_cached_city_data(cache_key, result.model_dump())
    return result


async def get_live_weather_async(latitude: float, longitude: float, days: int = 3) -> WeatherSuccess | ToolError:
    parsed = WeatherInput(latitude=latitude, longitude=longitude, days=days)
    cache_key = f"weather:v2:{parsed.latitude:.2f}:{parsed.longitude:.2f}:{parsed.days}"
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


def generate_landmark_3d_blueprint_tool(
    name: str,
    category: str = "Landmark",
    city: str = "",
    summary: str = "",
) -> dict[str, Any]:
    parsed = Landmark3DBlueprintInput(name=name, category=category, city=city, summary=summary)
    bp = synthesize_landmark_3d_blueprint(parsed.name, parsed.category, parsed.city, parsed.summary)
    return {
        "ok": True,
        "name": parsed.name,
        "blueprint_3d": bp,
    }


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
        "description": "Fetch verified landmarks, multi-angle Wikimedia Commons photos, coordinates, and 3D architectural specs.",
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
                "stops": {"type": "array", "items": {"type": "object"}},
            },
            "required": ["city_center_lat", "city_center_lng", "stops"],
        },
    },
    {
        "name": "generate_landmark_3d_blueprint",
        "description": "Synthesize a Three.js 360-degree rotating architectural blueprint and 3D hotspots for a landmark.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string"},
                "category": {"type": "string"},
                "city": {"type": "string"},
                "summary": {"type": "string"},
            },
            "required": ["name"],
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
