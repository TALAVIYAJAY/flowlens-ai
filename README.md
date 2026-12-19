# FlowLens UrbanTwin — AI Micro-Location, ML & LangGraph MCP Platform

- **Live App:** https://flowlens-urbantwin.vercel.app
- **Pi Browser (Mainnet):** https://flowlensai5604.pinet.com
- **Watch Demo (Loom):** https://www.loom.com/share/1021f7fdd5f94f238e9fcef0e0bf6107

**FlowLens UrbanTwin** is an AI-powered micro-location & local business feasibility platform built for **Pi Network**, **Neon PostgreSQL (`pgvector`)**, **LangGraph**, **NumPy ML**, **MCP**, **MLOps**, and **n8n**.

Users tap any city intersection on an interactive **ESRI Street / Satellite Map** and select a business model (`Specialty Cafe`, `EV Charging Hub`, `Boutique Gym`, `Pharmacy`, `Pi Retail Outlet`) — **zero link pasting or file uploads required** — to compare up to 3 candidate sites side-by-side.

---

## Core AI / ML / MLOps Architecture

- **Pure-NumPy Machine Learning Engine (`mcp_server/ml_engine.py`):** Closed-form **Ridge Regression** (`RMSE`, `R²`, Feature Importance attributions), **K-Means Catchment Clustering**, and **Population Stability Index (`PSI`)** data-drift monitoring + deterministic saturation guardrails.
- **Hybrid RAG (`Neon pgvector` + `tsvector` BM25 RRF in `api/db.py` & `mcp_server/rag.py`):** Reciprocal Rank Fusion over dense vector embeddings and full-text lexical search across urban retail benchmarks.
- **LangGraph Cyclic State Machine (`api/agent_runner.py`):** `spatial_collector -> ml_site_scorer -> hybrid_rag -> strategy_planner -> saturation_critic` with automatic loopback when competitor saturation lacks differentiation.
- **Always-On 24/7 Watchdog & MLOps Observatory (`/mlops`, `/api/py/agent/tick`):** Scheduled Vercel Cron & manual sweeps tracking competitor changes and model/data drift, paired with downloadable **`n8n` JSON workflows**.
- **Interactive 3D Space Twin Designer (`/studio`, `src/components/SpaceTwin3D.tsx`):** Procedural PBR Three.js storefront & floor-plan studio (`wood`, `terrazzo`, `concrete`, `brick`, `asphalt` canvas textures + shadows & lighting) supporting all 5 business types, 4 architectural themes (*Japandi Minimalist*, *Industrial Roastery*, *Botanical Courtyard*, *Neon Night-Lounge*), 3 camera modes (`3D Orbit`, `Top-Down Blueprint`, `Eye-Level`), live `Width × Length × Height` capacity & break-even recalculation, and downloadable `.md` blueprints.
- **Typed MCP Server (`mcp_server/server.py` + `POST /api/py/mcp`)** & **Pi Network Auth / Mainnet Payments (`api/pi_client.py`, `src/components/PiProvider.tsx`)**.
