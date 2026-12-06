# FlowLens AI — Technical Architecture & MCP Specification

## 1. System Overview

FlowLens AI separates **conversational/reasoning orchestration** from **deterministic spatial verification**:

1. **Frontend (`src/app/page.tsx`, `src/app/library/page.tsx`, `src/components/CityMap3D.tsx`, `src/components/TripResults.tsx`)**
   - Built on Next.js 14 (App Router), Tailwind CSS, and `maplibre-gl` rendering OpenFreeMap Liberty vector tiles with `fill-extrusion` 3D buildings.
   - Communicates exclusively with `/api/py/*` FastAPI endpoints (proxied locally via `next.config.mjs` when `LOCAL_FASTAPI_PROXY=true`, and natively on Vercel Python Serverless Functions in production).

2. **Autonomous Gemini + MCP Agent Loop (`api/agent_runner.py`)**
   - Uses `google-genai` (`gemini-3-flash-preview` primary, `gemini-3.1-flash-lite` fallback, deterministic MCP fallback if quota/timeout occurs).
   - Executes a multi-turn function-calling loop (`geocode_destination` -> parallel `fetch_real_places` + `get_live_weather` -> `validate_route_flow`) and records full step timing in `agent_trace`.

3. **Model Context Protocol (MCP) Layer (`mcp_server/`)**
   - `mcp_server/schemas.py`: Strictly typed Pydantic I/O contracts (`GeocodeSuccess`, `FetchPlacesSuccess`, `WeatherSuccess`, `ValidateRouteSuccess`, `ToolError`).
   - `mcp_server/tools.py`: External integrations (`geocoding-api.open-meteo.com`, `api.open-meteo.com`, `en.wikipedia.org/w/api.php`, `photon.komoot.io`) cached in PostgreSQL `fl_city_cache`.
   - `mcp_server/guardrails.py`: Deterministic bounds enforcement (`MAX_CITY_RADIUS_KM = 40.0`), hop distance alerts (`LARGE_HOP_KM = 15.0`), rain advisories (`RAIN_CAUTION_PCT = 50`), and coordinate snapping.
   - `mcp_server/server.py`: Standard MCP `MCPServer("FlowLens AI")` entry point.
   - `POST /api/py/mcp`: Stateless Remote MCP JSON-RPC 2.0 endpoint on Vercel.

4. **Database Schema (`api/db.py`)**
   - Uses schema isolation (`dev` locally vs `public` on Vercel):
     - `fl_users`
     - `fl_city_cache`
     - `fl_trips`
     - `fl_trip_votes`
     - `fl_bookings`
     - `fl_payments`
