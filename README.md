# FlowLens AI

**3-Tap AI Workflow Bottleneck Auditor, Safety Gate Classifier & Automation Blueprint Platform (MCP-First).**

Built for the **Pi Next Hackathon** using **Next.js (TypeScript + Tailwind CSS)**, **Python FastAPI**, **Model Context Protocol (MCP)**, **PostgreSQL**, **Google Gemini AI**, and **Pi Network SDK** — deployed 100% on **Vercel**.

## Architecture

- `src/app/` — Next.js App Router frontend (zero-typing 3-tap mobile UI for Pi Browser)
- `api/index.py` — Python FastAPI serverless backend (`/api/py/*`)
- `vercel.json` — Routes `/api/py/*` to FastAPI

## Local Development

```bash
npm install
pip install -r requirements.txt
vercel dev
```
