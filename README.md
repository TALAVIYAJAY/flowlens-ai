# FlowLens UrbanTwin — AI Micro-Location, ML & LangGraph MCP Platform

Live App: https://useflowlens.vercel.app

**FlowLens UrbanTwin** is an AI-powered micro-location & local business feasibility platform built for **Pi Network**, **Neon PostgreSQL (`pgvector`)**, **LangGraph**, **NumPy ML**, **MCP**, **MLOps**, and **n8n**.

Users tap any city intersection on an interactive **ESRI Street / Satellite Map** and select a business model (`Specialty Cafe`, `EV Charging Hub`, `Boutique Gym`, `Pharmacy`, `Pi Retail Outlet`) — **zero link pasting or file uploads required** — to compare up to 3 candidate sites side-by-side.

---

## Core AI / ML / MLOps Architecture

- **Pure-NumPy Machine Learning Engine (`mcp_server/ml_engine.py`):** Closed-form **Ridge Regression** (`RMSE`, `R²`, Feature Importance attributions), **K-Means Catchment Clustering**, and **Population Stability Index (`PSI`)** data-drift monitoring + deterministic saturation guardrails.
- **Hybrid RAG (`Neon pgvector` + `tsvector` BM25 RRF in `api/db.py` & `mcp_server/rag.py`):** Reciprocal Rank Fusion over dense vector embeddings and full-text lexical search across urban retail benchmarks.
- **LangGraph Cyclic State Machine (`api/agent_runner.py`):** `spatial_collector -> ml_site_scorer -> hybrid_rag -> strategy_planner -> saturation_critic` with automatic loopback when competitor saturation lacks differentiation.
- **Always-On 24/7 Watchdog & MLOps Observatory (`/mlops`, `/api/py/agent/tick`):** Scheduled Vercel Cron & manual sweeps tracking competitor changes and model/data drift, paired with downloadable **`n8n` JSON workflows**.
- **Typed MCP Server (`mcp_server/server.py` + `POST /api/py/mcp`)** & **Pi Network Auth / Testnet Payments (`api/pi_client.py`, `src/components/PiProvider.tsx`)**.
