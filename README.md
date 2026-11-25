# HarborChain AI

**Your AI-powered safe harbor for Pi Network wallets, lockups, and P2P trust.**

Built for the **Pi Next Hackathon** using **Next.js (TypeScript + Tailwind CSS)**, **Python FastAPI**, **PostgreSQL**, **Google Gemini AI**, and **Pi Network SDK** — deployed 100% on **Vercel**.

## Architecture

- `src/app/` — Next.js App Router frontend (mobile-first UI for Pi Browser)
- `api/index.py` — Python FastAPI serverless backend (`/api/py/*`)
- `vercel.json` — Routes `/api/py/*` to FastAPI

## Local Development

```bash
npm install
pip install -r requirements.txt
vercel dev
```
