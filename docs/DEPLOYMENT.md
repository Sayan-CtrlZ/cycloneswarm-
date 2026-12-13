# Deployment & Testing Guide

This guide covers local development, test execution, Standalone Vercel deployment, and Full-Stack deployment (Vercel Frontend + Hosted FastAPI Backend).

---

## 1. Environment Variables

### Root `.env` (for Local & Backend Container)
Copy `.env.example` to `.env` (never commit `.env`—it is ignored in `.gitignore`):

```env
# Optional Cyberwave 3D digital twin mirroring (Python backend only)
CYBERWAVE_API_KEY=cw_your_api_key_here
CYBERWAVE_ENVIRONMENT_ID=e5a14e25-75af-4c2c-9d16-1a20c0da1007

# Primary AI Gateway (Prune — vault your model key at app.withprune.com)
PRUNE_API_KEY=
PRUNE_MODEL=gemini-2.5-flash

# Optional OpenAI-compatible / Featherless fallback
# LLM_API_KEY=
# LLM_BASE_URL=https://api.featherless.ai/v1
# LLM_MODEL=Qwen/Qwen2.5-7B-Instruct

# Backend CORS (optional overrides)
# ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000
# ALLOWED_ORIGIN_REGEX=https://.*\.vercel\.app
```

### Frontend / Vercel Variables (`frontend/.env.example`)
| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | Build-time (`Config`) | Leave **unset** for Standalone Vercel mode (`BrowserSimulator`). Set to `https://your-backend-host` (no trailing slash) for Full-Stack mode, then **redeploy** so Next.js inlines it. |
| `PRUNE_API_KEY` | Server-only (`Sensitive`) | Enables live LLM phrasing on Vercel `/api/briefing`, `/api/ai/analyze`, `/api/ai/ask`. |
| `PRUNE_MODEL` | Server-only (`Plain`) | Model ID passed to Prune (defaults to `gemini-2.5-flash`). |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | Server-only | Optional OpenAI-compatible / Featherless fallback on Vercel `/api/*` routes. |

---

## 2. Deploying Standalone on Vercel

Vercel hosts the Next.js `frontend/` app, `BrowserSimulator`, and serverless `/api/*` AI routes without an external server. (Cyberwave MQTT mirroring and server-side SQLite are not active in this mode; saved runs use browser `localStorage`.)

### Dashboard Setup
1. Import your Git repository in [Vercel](https://vercel.com/new).
2. Set **Root Directory** to `frontend` (Framework Preset: **Next.js**).
3. Add optional `PRUNE_API_KEY` and `PRUNE_MODEL` under **Project Settings → Environment Variables**. Leave `NEXT_PUBLIC_API_URL` unset.
4. Click **Deploy**.

### Vercel CLI Setup
Run from `frontend/`:
```bash
cd frontend
npx vercel login
npx vercel
npx vercel --prod
```

### Deployment Protection Note
If your Vercel team enables **Vercel Authentication** (`ssoProtection`) by default, `*.vercel.app` URLs prompt visitors to sign in to Vercel. To allow public unauthenticated access, disable Vercel Authentication under **Project Settings → Deployment Protection** or attach a custom domain.

---

## 3. Deploying Full-Stack (Vercel Frontend + Hosted FastAPI Backend)

Use this architecture when you need live WebSocket `/stream`, server-side SQLite persistence (`backend/cycloneswarm.db`), and 30 Hz **Cyberwave TLS MQTT** digital twin mirroring.

1. **Deploy `backend/`** to Render, Railway, or Fly.io using:
   - [`backend/Dockerfile`](../backend/Dockerfile)
   - [`backend/Procfile`](../backend/Procfile)
   - [`backend/requirements.txt`](../backend/requirements.txt)
   - Start command: `uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}`
2. Configure backend env vars (`CYBERWAVE_API_KEY`, `CYBERWAVE_ENVIRONMENT_ID`, `PRUNE_API_KEY`, `PRUNE_MODEL`).
   - `ALLOWED_ORIGIN_REGEX=https://.*\.vercel\.app` is enabled by default in `backend/main.py`. If using a custom frontend domain, also set `ALLOWED_ORIGINS=https://your-domain.com`.
   - Mount a persistent volume if you want `backend/cycloneswarm.db` to survive container restarts.
3. In Vercel (**Project Settings → Environment Variables**), set `NEXT_PUBLIC_API_URL=https://your-backend-host.example.com` and **redeploy** `frontend/`.

---

## 4. Local Running & Test Suite

### Backend Tests
Run from `backend/` with `.venv` activated:
```powershell
..\.venv\Scripts\python.exe test_simulator.py
..\.venv\Scripts\python.exe test_full_app.py
..\.venv\Scripts\python.exe e2e_live_test.py
```
Optional Cyberwave connectivity smoke test (writes `backend/scene_twins_snapshot.json`, which is gitignored):
```powershell
..\.venv\Scripts\python.exe smoke_test_cyberwave.py
```

### Frontend Verification
Run from `frontend/`:
```bash
npx tsc --noEmit
npm run build
```
