# FlowLens AI — 3D Visual City & Travel Flow Platform (MCP + Pi Network)

Live App: https://useflowlens.vercel.app

FlowLens AI lets travelers explore any city as an interactive **3D building fly-through** backed by a **real autonomous Gemini + Model Context Protocol (MCP) tool-calling pipeline**, live **Open-Meteo** geocoding and weather forecasts, real **Wikipedia GeoSearch** landmark photography (via direct URLs — zero binary image storage), **Photon OpenStreetMap** discovery, deterministic spatial guardrails, and **Pi Network Testnet Experience Passes**.

---

## Key Features

- **Interactive 3D City Map (`MapLibre GL JS` + `OpenFreeMap`)**: Smooth `flyTo` transitions across extruded 3D city buildings with numbered clickable stops, glowing route trails, and Play / Pause 3D Fly-Through tour controls.
- **Autonomous Gemini Function-Calling + Typed MCP Server**:
  - Local/stdio MCP Server (`mcp_server/server.py` using `mcp-2.3.0` `MCPServer`)
  - Stateless Remote HTTP JSON-RPC 2.0 MCP Server at `POST /api/py/mcp` (`initialize`, `tools/list`, `tools/call`)
  - Tools: `geocode_destination`, `fetch_real_places`, `get_live_weather`, `validate_route_flow`, `search_community_trips`
- **Deterministic Spatial & Weather Guardrails (`mcp_server/guardrails.py`)**:
  - Haversine great-circle distance & transit estimation
  - Coordinate snapping to verified POI candidates (`0%` out-of-bounds hallucinated coordinates)
  - Weather-aware `CAUTION` flags when Day 1 rain probability is `>= 50%` on outdoor stops
  - `HUMAN_CHECK` verification badges for museums, palaces, forts, and reservations
- **Zero-Image & Zero-Chat Storage**: No image files or chat logs are stored; only structured route JSON and short-lived external API metadata caches live in PostgreSQL (`fl_city_cache`, `fl_trips`, `fl_bookings`).
- **Pi Testnet Experience Passes**: Contextual local experience passes can be reserved immediately in Testnet Demo mode (`POST /api/py/bookings/preview`) with Pi Auth & live payment routes (`/api/py/auth/pi`, `/api/py/payments/approve`, `/api/py/payments/complete`) ready for `PI_API_KEY`.

---

## Local Development

```powershell
# 1. Start FastAPI backend
.venv\Scripts\python.exe -m uvicorn api.index:app --reload --port 8000

# 2. Start Next.js frontend
npm run dev
```

Run offline & Remote MCP evaluation suite:

```powershell
.venv\Scripts\python.exe -m evals.run_evals
# Optional live API + Gemini E2E suite:
.venv\Scripts\python.exe -m evals.run_evals --live
```
