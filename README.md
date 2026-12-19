![FlowLens UrbanTwin Banner](public/banner.png)

# FlowLens UrbanTwin — AI Micro-Location, 3D Space Twin & LangGraph MCP Platform

- **Live App (Production):** https://flowlens-urbantwin.vercel.app
- **3D Space Twin Studio:** https://flowlens-urbantwin.vercel.app/studio
- **Watchdog & MLOps Observatory:** https://flowlens-urbantwin.vercel.app/mlops
- **Community Sites Library:** https://flowlens-urbantwin.vercel.app/library
- **Pi Browser (Mainnet):** https://flowlensai5604.pinet.com
- **Watch Demo (Loom):** https://www.loom.com/share/1021f7fdd5f94f238e9fcef0e0bf6107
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
- **Typed MCP Server (`mcp_server/server.py` + `POST /api/py/mcp`):** Exposes 5 typed JSON-RPC tools (`geocode_city`, `scan_urban_site`, `score_site_viability_ml`, `retrieve_hybrid_benchmarks`, `search_community_sites`).
- **Pi Network SDK v2 (`api/pi_client.py`, `src/components/PiProvider.tsx`):** Pi Authentication (with one-tap `Sign out` & non-Pi-Browser timeout fallback), `onIncompletePaymentFound` recovery, and User-to-App Mainnet/Testnet payments.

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

---

## Environment Variables

Configure in `.env` (local) or Vercel Project Settings (production):
- `DATABASE_URL` — Neon PostgreSQL connection string (with `pgvector` enabled)
- `GEMINI_API_KEY` — Google Gemini API key (falls back cleanly to deterministic ML strategist if absent)
- `PI_API_KEY` — Pi Network Platform API v2 server key
- `NEXT_PUBLIC_PI_SANDBOX` — `false` for Production Mainnet, `true` (default) for Staging Testnet
