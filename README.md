![FlowLens UrbanTwin Banner](public/banner.png)

# FlowLens UrbanTwin — AI Micro-Location, 3D Space Twin & LangGraph MCP Platform

- **Live App (Production):** https://flowlens-urbantwin.vercel.app
- **3D Space Twin Studio:** https://flowlens-urbantwin.vercel.app/studio
- **Watchdog & MLOps Observatory:** https://flowlens-urbantwin.vercel.app/mlops
- **Community Sites Library:** https://flowlens-urbantwin.vercel.app/library
- **Pi Browser (Mainnet):** https://flowlensai5604.pinet.com
- **Watch Demo (Loom):** https://www.loom.com/share/5865f870fef6444597c7a3ca7910dd42
- **Legal:** [Privacy Policy](https://flowlens-urbantwin.vercel.app/privacy) · [Terms of Service](https://flowlens-urbantwin.vercel.app/terms)

**FlowLens UrbanTwin** is a zero-paste AI micro-location & business feasibility platform built with **Next.js 14**, **FastAPI**, **Neon PostgreSQL (`pgvector`)**, **LangGraph**, **NumPy ML**, **Three.js**, **Typed MCP JSON-RPC**, **MLOps Watchdog**, **n8n**, and **Pi Network SDK v2**.

Users tap any city intersection on an interactive **MapLibre ESRI Street / Satellite Map** and select a business model (`Specialty Cafe`, `EV Charging Hub`, `Boutique Gym`, `Pharmacy`, `Pi Retail Outlet`) — **no link pasting or file uploads required** — compare up to 3 candidate sites side-by-side, and design the exact commercial interior in **3D** before signing a lease.

---

## Core Architecture

- **Pure-NumPy Machine Learning Engine (`mcp_server/ml_engine.py`):** Closed-form **Ridge Regression** (`R² 0.87–0.92`, `RMSE 5.87–6.85`, per-feature point attributions), **K-Means Catchment Clustering**, and **Population Stability Index (`PSI`)** drift monitoring + deterministic saturation guardrails.
- **Hybrid RAG (`Neon pgvector` + `tsvector` BM25 RRF in `api/db.py` & `mcp_server/rag.py`):** Reciprocal Rank Fusion over dense vector embeddings and PostgreSQL full-text search across indexed urban retail benchmarks.
- **LangGraph Cyclic State Machine (`api/agent_runner.py`):** `spatial_collector -> ml_site_scorer -> hybrid_pgvector_rag -> strategy_planner -> saturation_critic` with automatic retry loopback when high saturation lacks a differentiation wedge.
- **Interactive 3D Space Twin Designer (`/studio`, `src/components/SpaceTwin3D.tsx`):** Procedural PBR Three.js storefront & floor-plan studio (`wood`, `terrazzo`, `concrete`, `brick`, `asphalt` canvas textures, lighting & shadows) supporting all 5 business types, 4 architectural themes (*Japandi Minimalist*, *Industrial Roastery*, *Botanical Courtyard*, *Neon Night-Lounge*), 3 camera modes (`3D Orbit`, `Top-Down Blueprint`, `Eye-Level`), live `Width × Length × Height` capacity & break-even recalculation, and downloadable `.md` blueprints.
- **Always-On 24/7 Watchdog & MLOps Observatory (`/mlops`, `/api/py/agent/tick`):** Scheduled Vercel Cron & manual sweeps tracking competitor changes and data drift, pipeline telemetry strip, evaluation logs, and downloadable **`n8n` JSON workflows**.
- **Autonomous Spatial Optimizer (`POST /api/py/optimize`):** **`Auto-Find Top 3`** evaluates a 6-zone candidate grid around any city in parallel, ranks by Ridge viability minus saturation drag, and pins the top 3 intersections automatically onto the map.
- **1,000-Trial Monte Carlo Cashflow Simulator (`src/components/MonteCarloSimulator.tsx`):** Interactive Rent / Ticket / Daily Customers / OpEx sliders driving a client-side `P10` / `P50` / `P90` SVG fan chart, 12-month profit probability, expected payback, and top sensitivity driver.
- **Interactive Map Overlays & OSRM Walk Isochrones (`src/components/UrbanMap.tsx`, `GET /api/py/isochrone`):** `All` / `Competitors` / `Demand` / `Heatmap` toggles with live counts, `500m`/`1.2km` catchment rings, dashed nearest-rival distance line, real street-network **`Walk 5m`** OSRM polygons rendered below ArcGIS labels, rich POI hover/click popups, `Fit All` bounds control, and automatic `< 900m` cannibalization warnings.
- **Pioneer Demand Leaderboard & Investor Pitch PDF (`/library`, `PitchDossierModal.tsx`):** Crowdsourced **`Demand This Here (Pi)`** voting feeding the `/library` leaderboard, plus a printable 1-click **Investor & Landlord Pitch Dossier**.
- **Typed MCP Server (`mcp_server/server.py` + `POST /api/py/mcp`):** Exposes 5 typed JSON-RPC tools (`geocode_city`, `scan_urban_site`, `score_site_viability_ml`, `retrieve_hybrid_benchmarks`, `search_community_sites`).
- **Pi Network SDK v2 (`api/pi_client.py`, `src/components/PiProvider.tsx`):** Pi Authentication (with one-tap `Sign out` & non-Pi-Browser timeout fallback), `onIncompletePaymentFound` recovery, and User-to-App Mainnet/Testnet payments.

---

## LangGraph Cyclic Pipeline

```mermaid
flowchart LR
  User["Tap Street or Auto-Find Top 3"] --> Spatial["spatial_collector\n(OSM + Weather + POIs)"]
  Spatial --> ML["ml_site_scorer\n(NumPy Ridge + K-Means + PSI)"]
  ML --> RAG["hybrid_pgvector_rag\n(Neon pgvector + BM25 RRF)"]
  RAG --> Planner["strategy_planner\n(Gemini + Deterministic Fallback)"]
  Planner --> Critic{"saturation_critic\n(Sat >= 70% & generic?)"}
  Critic -->|Retry loopback| Planner
  Critic -->|Verified| Out["Scorecard · Monte Carlo · Pitch PDF\n3D Space Twin · 24/7 Watchdog"]
```

---

## Routes

| Route | Purpose |
| :--- | :--- |
| `/` | Interactive MapLibre 3-pin site comparison & ML/RAG/LangGraph panel |
| `/studio` | Interactive Three.js 3D Space Twin designer & ROI calculator |
| `/mlops` | 24/7 Watchdog, `pgvector` & MCP status, pipeline strip, eval logs |
| `/library` | Community business feasibility dossiers with search & upvotes |
| `/privacy` | Privacy & data retention policy |
| `/terms` | Terms of service |

---

## Verification

```powershell
# Run evaluation suite (Ridge ML, Haversine, LangGraph Critic, RAG, Remote MCP, Live E2E)
.venv\Scripts\python.exe -u -m evals.run_evals --live

# Production build check
node node_modules\next\dist\bin\next build
```

Latest automated eval result: **`18 passed, 0 failed`**.

| Metric | Verified Result |
| :--- | :--- |
| **Evaluation Harness (`evals.run_evals --live`)** | `18 passed, 0 failed` |
| **Ridge Regression Holdout** | `R² 0.870–0.923` · `RMSE 5.87–6.85` (5 business profiles) |
| **Hybrid `pgvector` + BM25 RAG** | `precision = 1.0` (`8` indexed benchmark docs) |
| **Remote MCP JSON-RPC (`/api/py/mcp`)** | `5` typed tools passing |
| **Live Production Sweep** | `14 / 14` endpoints & routes returning HTTP `200` |
| **On-Chain Pi Payment** | `0.05 Test-Pi` U2A flow verified end-to-end (`completed` + wallet ledger) |

---

## Environment Variables

Configure in `.env` (local) or Vercel Project Settings (production):
- `DATABASE_URL` — Neon PostgreSQL connection string (with `pgvector` enabled)
- `GEMINI_API_KEY` — Google Gemini API key (falls back cleanly to deterministic ML strategist if absent)
- `PI_API_KEY` — Pi Network Platform API v2 server key
- `NEXT_PUBLIC_PI_SANDBOX` — `false` for Production Mainnet, `true` (default) for Staging Testnet
