# FlowLens UrbanTwin — Technical & MLOps Architecture

1. **Geospatial Ingestion (`mcp_server/tools.py`):** Queries Open-Meteo Geocoding, Photon OSM (nearby competitors, transit stops, schools/offices/malls), and Open-Meteo 5-day weather, cached in `{schema}.fl_spatial_cache`.
2. **ML Site Scorer (`mcp_server/ml_engine.py`):** Fits standardized Ridge Regression on 240 urban retail cohorts (192/48 holdout split for live `RMSE` and `R²`), extracts exact per-feature point attributions, classifies K-Means catchment regimes, and measures PSI drift.
3. **Hybrid RAG (`mcp_server/rag.py`, `api/db.py`):** Stores benchmark vectors in Neon `pgvector` (`VECTOR(768)`) + PostgreSQL `tsvector` GIN index and merges rankings via Reciprocal Rank Fusion (`1/(60+rank)`).
4. **LangGraph Orchestrator (`api/agent_runner.py`):** Compiles a cyclic `StateGraph` (`spatial_collector -> ml_site_scorer -> hybrid_rag -> strategy_planner -> saturation_critic`) using Gemini (`gemini-3-flash-preview` -> `gemini-3.1-flash-lite` -> deterministic fallback).
5. **Always-On Watchdog & `n8n` Compiler:** `/api/py/agent/tick` sweeps `fl_site_monitors`, updates competitor/score deltas, logs sweep heartbeats in `fl_monitor_runs`, and generates importable `n8n` alert workflows.
6. **Pi Network SDK v2:** `PiProvider.tsx` initializes `window.Pi`, verifies identity via `/api/py/auth/pi`, handles `onIncompletePaymentFound` recovery, and settles Testnet/Mainnet payments via `/api/py/payments/approve` and `/api/py/payments/complete`.
