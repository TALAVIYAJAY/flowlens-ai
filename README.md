# FlowLens AI

**3-Tap AI Workflow Bottleneck Auditor, Safety Gate Classifier & Automation Blueprint Platform (MCP-First).**

Live Demo: **[https://useflowlens.vercel.app](https://useflowlens.vercel.app)**

FlowLens AI helps everyday sellers, freelancers, creators, students, and local operations teams turn repetitive manual routines into safe, ready-to-run automation blueprints in 3 taps—without requiring typing on mobile inside Pi Browser. Every core capability ships **MCP-first** with typed Pydantic tools, recoverable error hints, deterministic safety guardrails, and a 20-case evaluation suite.

---

## Key Features

- **Zero-Typing 3-Tap Configurator + 4 Instant Presets:** Pick your role, tap painful tasks, choose volume & tools (plus an optional custom workflow note).
- **Deterministic Safety Gates (`HUMAN_GATE`):** Financial refunds, bank payouts, legal contracts, medical prescriptions, and credential actions are enforced behind human approval gates regardless of LLM output.
- **Actionable Artifacts:** Impact scorecard (`hours_saved_weekly`), color-coded step map, copy-paste AI prompts, Google Sheet / Notion column schemas, a **Live Gemini Extractor Sandbox**, and exportable **n8n-compatible Workflow JSON + Markdown SOP**.
- **Community Blueprint Library (`/library`):** Pre-seeded and community-published blueprints with role filters, keyword search, Pi-verified upvoting, and 1-tap loading.
- **Pi Network Integration:** `Pi.authenticate` + `Pi.createPayment` (`0.05 Testnet Pi` Pro Pack unlock) with server-side `/v2/me`, `/approve`, and `/complete` verification.

---

## Architecture

- `src/app/` — Next.js 14 (App Router, TypeScript, Tailwind CSS) mobile-first UI + Pi SDK Provider
- `api/index.py` — Python FastAPI serverless backend (`/api/py/*`)
- `api/agent_runner.py` — 4-step MCP tool orchestrator + Google Gemini (`gemini-3-flash-preview` with `gemini-3.1-flash-lite` & deterministic fallback)
- `api/db.py` — Schema-isolated Neon PostgreSQL persistence (`public` on Vercel, `dev` locally)
- `api/pi_client.py` — Pi Platform API v2 client
- `mcp_server/` — Typed Pydantic schemas, deterministic guardrails, shared tools, and `MCPServer` (`mcp 2.x`)
- `evals/` — 20-case automated evaluation suite (`safety_guardrail`, `prompt_injection`, `recoverable_error`, `roi_math_bounds`, `blueprint_schema`)

---

## Environment Variables

Configure these in `.env` locally and in Vercel Project Settings:

- `DATABASE_URL` — Neon PostgreSQL pooled connection string
- `GEMINI_API_KEY` — Google AI Studio API key
- `PI_API_KEY` — Pi Developer Portal Server API key (for Pi Payments `/approve` & `/complete`)
- `NEXT_PUBLIC_PI_SANDBOX` — `true` for Pi Testnet sandbox mode
- `LOCAL_FASTAPI_PROXY` — `true` locally when running Next.js + `uvicorn` separately (leave unset on Vercel)

---

## Running Locally

```bash
npm install
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt uvicorn

# Terminal 1: FastAPI backend
uvicorn api.index:app --reload --port 8000

# Terminal 2: Next.js frontend
npm run dev
```

---

## Running the MCP Server & Evals

### Run the Automated Eval Suite (20/20 cases)
```bash
python -m evals.run_evals
```

### Connect the Python MCP Server (Claude Desktop / Cursor)
Add to your MCP client configuration:
```json
{
  "mcpServers": {
    "flowlens-ai": {
      "command": "python",
      "args": ["-m", "mcp_server.server"],
      "cwd": "D:/Django/PI_NEXT"
    }
  }
}
```
Exposed MCP tools: `decompose_workflow`, `classify_step_risks`, `build_automation_blueprint`, `search_community_blueprints`.
