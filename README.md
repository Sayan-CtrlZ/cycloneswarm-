# CycloneSwarm

**An autonomous post-cyclone multi-drone survey simulator, 3D digital twin mirror, dynamic relief corridor router, and guardrailed multilingual operations platform.**

![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.167-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Pydantic](https://img.shields.io/badge/Pydantic-v2-E92063?style=for-the-badge&logo=pydantic&logoColor=white)
![WebSockets](https://img.shields.io/badge/WebSockets-Realtime-121212?style=for-the-badge&logo=socketdotio&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Persistence-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![Cyberwave](https://img.shields.io/badge/Cyberwave-Digital_Twin-3ECF8E?style=for-the-badge)

> **Simulation Notice:** All coastal maps, drone telemetry, and damage reports in this project are synthetic simulation data created for emergency survey rehearsal (Odisha Coast scenario, inspired by Cyclone Dana). No real drones are controlled and no real detection accuracy is claimed for v1.

---

## Table of Contents

1. [Overview](#overview)
2. [Screenshots](#screenshots)
3. [Problem Statement](#problem-statement)
4. [Core Engineering Capabilities](#core-engineering-capabilities)
5. [System Architecture & Middleware](#system-architecture--middleware)
6. [Core Technologies & Platform Integrations](#core-technologies--platform-integrations)
7. [Tech Stack](#tech-stack)
8. [Project Structure](#project-structure)
9. [Prerequisites](#prerequisites)
10. [Installation and Configuration](#installation-and-configuration)
11. [Running the Application](#running-the-application)
12. [Running Tests](#running-tests)
13. [API and WebSocket Reference](#api-and-websocket-reference)
14. [Deploying to Vercel](#deploying-to-vercel)
15. [Post-Hackathon Roadmap](#post-hackathon-roadmap)

---

## Overview

Built for **HackOdisha 6.0**, CycloneSwarm models the critical window immediately after a tropical cyclone makes landfall along the Odisha coast (`100m x 80m` sector). A configurable fleet of **1 to 5 autonomous survey drones** partitions the coastal landmass into contiguous strips, executes smooth Bezier lawnmower sweeps, detects cause-attributed infrastructure damage inside each drone's live sensor footprint, computes live ground relief corridors around blockages, mirrors 3D poses to a **Cyberwave digital twin**, and delivers guardrailed crew dispatch triage and **English (EN)**, **Hindi (HI)**, and **Odia (OR)** officer briefings via **CycloneSwarm AI**.

---

## Screenshots

### 2D Autonomous Fleet Sweep & Coverage Grid
5-drone strip sweep in progress showing live fleet telemetry, surveyed vs. unsurveyed coastal cells, and clear shelter relief routes from the staging hub.

![2D Autonomous Fleet Sweep](frontend/public/survey.png)

### Real-Time Cause-Attributed Issue Feed & Dynamic Routing
Detected hazards (`Bridge damaged F4`, `Road blocked F3`, `Embankment breach G7`) streamed live with physical causes, priority pills, and blocked corridor indicators.

![Live Issue Feed and Relief Corridors](frontend/public/survey_with_isuues.png)

### Interactive 3D Coastal Twin Viewport
Three.js 3D twin view featuring quadcopter scan cones, flooded Odisha coastal terrain, cyclone shelters, broken bridge spans, and 3D hazard beacons.

![Interactive 3D Coastal Twin](frontend/public/3D%20view.png)

### Cyberwave 100m × 80m Digital Twin Environment
Mirrored Cyberwave 3D scene populated with coastal shelters, village clusters, power-line hazards, damaged embankments, rescue boats, and relief trucks.

**Public Live Digital Twin Workspace:** [https://cyberwave.com/sayans-workspace/envs/cycloneswarm-mega-odisha-coast-100x80m](https://cyberwave.com/sayans-workspace/envs/cycloneswarm-mega-odisha-coast-100x80m) *(also embedded directly in the web app via the **Digital Twin** navigation button at `/digital-twin`)*.

![Cyberwave 3D Digital Twin Scene](frontend/public/cyberwave_view.png)

---

## Problem Statement

Odisha is globally recognized for pre-landfall cyclone preparedness—delivering millions of location-based SMS alerts and evacuating coastal residents to shelters well ahead of impact. However, a critical operational bottleneck persists **after landfall**:

- **Manual and Delayed Assessment:** District collectors and relief leads must wait hours or days for manual ground surveys and ad-hoc aerial overflights to piece together what broke and where.
- **Impassable Access Routes:** Flooded highways, fallen power lines, and damaged bridges block the very ground teams sent to report them.
- **Fragmented Reporting:** Field reports arrive in inconsistent formats and languages, making cross-sector triage difficult under pressure.
- **False Sense of Safety:** Traditional dashboards leave unscanned regions blank, making it easy to mistake "no report yet" for "no damage."

---

## Core Engineering Capabilities

1. **Deterministic & Priority-First Swarm Planning (`planner.py`, `scenario.py`):** Splits coastal land cells (`-50m..34m`) into equal-width strips with zero coverage gaps, quadratic Bezier U-turn fillets, and priority-first ordering toward cyclone shelters.
2. **30 Hz Flight Kinematics & Mid-Flight Fault Re-tasking (`simulator.py`):** Simulates smooth takeoff/landing ramps, yaw slewing, aerodynamic pitch/roll banking, rotor RPM, and live fault injection (`POST /fleet/{drone_id}/fault`) that dynamically reassigns a faulted drone's remaining waypoints to healthy peers so coverage still reaches `100%`.
3. **Dynamic Relief Corridor Routing (`routing.py`):** Runs Dijkstra over an Odisha coastal road and bridge graph connecting the staging hub to 4 cyclone shelters (`CLEAR`, `DETOUR`, `ISOLATED`). Detected `bridge_damaged`, `road_flooded`, and `road_blocked` hazards dynamically close affected road edges; dismissing an issue reopens them immediately.
4. **Guardrailed CycloneSwarm AI (`guardrails.py`, `ai_analysis.py`, `briefing.py`):** Generates structured crew dispatch plans (`POST /ai/analyze`), grounded officer Q&A (`POST /ai/ask`), and EN/HI/OR briefings (`GET /briefing`) strictly from live backend telemetry—enforcing identity locking, prompt-injection filtering, domain-scope boundaries, grid-reference verification, and deterministic offline fallbacks.
5. **SQLite Run Persistence & Timeline Replay (`db.py`):** Persists completed runs and keyframes in `backend/cycloneswarm.db` to enable timeline scrubbing and fleet speed-up benchmarking across `1`–`5` drone runs.

---

## System Architecture & Middleware

```text
+-----------------------------------------------------------------------------------+
|                   Frontend Client (Next.js 15 / React 19 / TS)                    |
|  - Dual Continuously-Mounted Viewports (60 FPS HTML5 Canvas + Three.js WebGL)     |
|  - Real-time WebSocket Client (/stream), Timeline Scrubber & Operations Console   |
+-----------------------------------------+-----------------------------------------+
                                          | HTTPS / REST + WebSocket (/stream)
                                          v
+-----------------------------------------------------------------------------------+
|                FastAPI Application & Security Middleware Layer                    |
|  - Origin-Restricted CORS Middleware (127.0.0.1:3000 / localhost:3000)            |
|  - Security Headers Middleware (X-Frame-Options: DENY, nosniff, Referrer-Policy,  |
|    Permissions-Policy, Cache-Control: no-store on /ai/*)                          |
|  - Sliding-Window IP Rate Limiter (30 req/60s on AI endpoints)                    |
|  - Async State Synchronization (asyncio.Lock around sim ticks & snapshots)        |
+-----------------------------------------+-----------------------------------------+
                                          |
          +-------------------------------+-------------------------------+
          v                               v                               v
+-------------------+   +-----------------------------------+   +-------------------+
| Simulation &      |   | CycloneSwarm AI & Guardrails      |   | Digital Twin Sync |
| Routing Engine    |   | - Input Sanitization & Injection  |   | - Cyberwave SDK   |
| - 30 Hz Physics   |   |   Filter (guardrails.py)          |   | - 30 Hz TLS MQTT  |
| - Fault Re-task   |   | - Identity & Scope Lock           |   |   (Pose + Rotors) |
| - Dijkstra Router |   | - Unified Gateway (llm_client.py) |   | - ThreadPool REST |
| - SQLite (db.py)  |   |   Prune -> Featherless ->Fallback |   |   Checkpoints     |
+-------------------+   +-----------------------------------+   +-------------------+
```

### Request, Concurrency, and Guardrail Flow
1. **Middleware & Transport Hardening (`main.py`):** Every HTTP request passes through strict origin-checked CORS (`allow_credentials=False`) and a security-header middleware injecting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on AI routes. AI endpoints (`/ai/analyze`, `/ai/ask`) enforce a sliding-window per-IP rate limit (`30` requests per `60s`).
2. **Thread-Safe Simulation State (`simulator.py`):** A 30 Hz `asyncio` loop advances drone positions and broadcasts `drone.position`, `issue.detected`, `routing.updated`, and `survey.complete` events over `/stream`. All REST state mutations and AI context snapshots acquire `sim.lock` so reads are atomic.
3. **AI Guardrail Pipeline (`guardrails.py`):**
   - **Pre-Inference:** Sanitizes HTML/control characters, blocks prompt-injection and secret-exfiltration attempts, locks assistant identity to **CycloneSwarm AI**, and rejects out-of-context queries before calling upstream APIs.
   - **Post-Inference:** Strips raw markdown artifacts, blocks leaked internal model/vendor tokens, and validates that every cited grid reference (`A1`–`J8`) and issue count matches live simulator state—falling back deterministically if any check fails.

---

## Core Technologies & Platform Integrations

| Technology | How CycloneSwarm Uses It | Implementation |
| :--- | :--- | :--- |
| **Cyberwave** | Streams 30 Hz live drone positions, 3D banking quaternions, and spinning propeller joint states (`prop_fl_joint`–`prop_rr_joint`) over TLS MQTT (`mqtt.cyberwave.com:8883`) alongside background REST checkpoints into the [100m × 80m Odisha coastal digital twin environment](https://cyberwave.com/sayans-workspace/envs/cycloneswarm-mega-odisha-coast-100x80m) (viewable in-app at `/digital-twin`). | [cyberwave_adapter.py](backend/cyberwave_adapter.py) |
| **Prune** | Acts as the managed AI gateway (`https://api.withprune.com/v1`) routing CycloneSwarm AI's multilingual briefings, crew triage, and Q&A calls with encrypted server-side key vaulting, spend/prompt protections, response caching, and signed usage metadata (`prune_metadata`), supporting both OpenAI-style and Gemini-native `candidates` payloads. | [llm_client.py](backend/llm_client.py) |
| **Featherless AI** | Integrated as an OpenAI-compatible serverless open-weights inference fallback (`https://api.featherless.ai/v1`, e.g. `Qwen/Qwen2.5-7B-Instruct`) inside the unified LLM client chain before deterministic template fallback. | [llm_client.py](backend/llm_client.py) |

---

## Tech Stack

| Layer | Technologies | Role |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15, React 19, TypeScript 5.8 | App Router control room UI, WebSocket state sync, and Light/Dark theming |
| **2D Visualization** | HTML5 Canvas (`requestAnimationFrame`) | 60 FPS interpolated drone kinematics, radar sweep rings, coverage grid, and relief routes |
| **3D Visualization** | Three.js (`WebGLRenderer`) | Continuous WebGL coastal terrain, water plane, shelters, broken bridge slabs, and quadcopters |
| **Backend API** | Python 3.12, FastAPI, Uvicorn, Pydantic v2 | Simulation engine, security middleware, REST API, and `/stream` WebSocket broadcaster |
| **Persistence** | SQLite (`sqlite3`) | Local run history, replay keyframes, and multi-drone speed-up benchmarks |
| **Digital Twin** | Cyberwave Python SDK, `paho-mqtt`, URDF | Real-time twin pose & rotor mirroring in the Cyberwave 3D environment |
| **AI & Guardrails** | `httpx`, Prune Gateway, Featherless, `guardrails.py` | Fact-guardrailed EN/HI/OR briefings, crew dispatch triage, and mission-scoped Q&A |

---

## Project Structure

```text
cycloneswarm/
├── backend/
│   ├── main.py                  # FastAPI entrypoint, security middleware, REST & /stream WS
│   ├── simulator.py             # 30 Hz flight physics, fault re-tasking, & keyframe recorder
│   ├── planner.py               # Strip partitioning & Bezier lawnmower path planner
│   ├── scenario.py              # Deterministic Odisha coastal map & hazard generator
│   ├── routing.py               # Dijkstra dynamic shelter relief corridor router
│   ├── issue_library.py         # Cause-attributed damage taxonomy & recommended actions
│   ├── guardrails.py            # Injection, identity, scope, & grid-ref output guardrails
│   ├── llm_client.py            # Unified Prune / Featherless gateway client
│   ├── briefing.py              # Guardrailed EN/HI/OR briefing engine & template fallback
│   ├── ai_analysis.py           # Live-grounded crew dispatch triage & officer Q&A
│   ├── db.py                    # SQLite persistence & fleet speed-up benchmark store
│   ├── cyberwave_adapter.py     # Cyberwave MQTT/REST twin synchronization adapter
│   ├── models.py                # Pydantic v2 schemas
│   ├── Dockerfile               # Container definition for Render/Railway/Fly.io
│   ├── Procfile                 # Process command for PaaS deployments
│   ├── requirements.txt         # Python runtime dependencies
│   ├── test_simulator.py        # Core fleet coverage, speed-up, & briefing suite
│   ├── test_full_app.py         # Fault re-tasking, routing, SQLite, & guardrail suite
│   ├── smoke_test_cyberwave.py  # Cyberwave connectivity smoke test
│   └── e2e_live_test.py         # End-to-end live server & WebSocket integration test
├── frontend/
│   ├── package.json             # Next.js 15 / React 19 / Three.js dependencies
│   ├── next.config.ts           # Next.js configuration
│   ├── vercel.json              # Vercel framework & security header config
│   ├── .env.example             # Frontend / Vercel environment variable template
│   ├── public/                  # Screenshots and recorded run snapshots
│   └── src/
│       ├── app/
│       │   ├── api/             # Vercel serverless AI routes (/api/briefing, /api/ai/*)
│       │   ├── digital-twin/    # Embedded live Cyberwave digital twin view (/digital-twin)
│       │   ├── globals.css      # Dark & Light theme studio stylesheet
│       │   ├── layout.tsx       # Root layout and metadata
│       │   └── page.tsx         # Workbench orchestrator & WebSocket client
│       ├── components/
│       │   ├── FleetSidebar.tsx     # Live per-drone telemetry & fault injection
│       │   ├── InspectorSidebar.tsx # Issues, EN/HI/OR Briefings, AI Triage, Routes & Runs
│       │   ├── SurveyMap.tsx        # 60 FPS 2D coverage, hazard, & route canvas
│       │   ├── Twin3DView.tsx       # Interactive Three.js 3D coastal twin
│       │   └── TimelineBar.tsx      # Keyframe timeline replay scrubber
│       ├── lib/aiServer.ts          # Guardrailed serverless AI client for Next.js API routes
│       ├── utils/browserSimulator.ts # Standalone 30 Hz browser simulation engine
│       ├── utils/offlineHelpers.ts  # Client-side CSV export & local template helpers
│       └── types/cyclone.ts         # Shared TypeScript interfaces
├── docs/
│   ├── README.md                # Documentation hub & index
│   ├── ARCHITECTURE.md          # Dual execution modes, 30 Hz physics, & routing
│   ├── API_REFERENCE.md         # REST, WebSocket (/stream), & Next.js /api/* specs
│   ├── AI_AND_GUARDRAILS.md     # Prune/Featherless chain, guardrails, & taxonomy
│   ├── DEPLOYMENT.md            # Vercel & full-stack deployment + testing guide
│   └── CycloneSwarm_PRD_BW.pdf  # Product Requirements Document
└── .env.example                 # Environment variable template
```

---

## Prerequisites

- **Python** 3.11 or 3.12
- **Node.js** 18+ and **npm**
- *(Optional)* Cyberwave API key for live 3D twin mirroring
- *(Optional)* Prune API key (`PRUNE_API_KEY`) or Featherless API key (`LLM_API_KEY`) for external LLM phrasing (falls back cleanly to deterministic verified templates and rule-based triage if omitted)

---

## Installation and Configuration

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd cycloneswarm
```

### 2. Configure environment variables

Create a `.env` file in the project root from `.env.example`:

```bash
cp .env.example .env
```

Edit `.env` to configure Cyberwave and your AI gateway credentials:

```env
CYBERWAVE_API_KEY=cw_your_api_key_here
CYBERWAVE_ENVIRONMENT_ID=e5a14e25-75af-4c2c-9d16-1a20c0da1007

# Primary AI Gateway (Prune — vault your model key at app.withprune.com)
PRUNE_API_KEY=
PRUNE_MODEL=gemini-2.5-flash

# Optional OpenAI-compatible / Featherless fallback
# LLM_API_KEY=
# LLM_BASE_URL=https://api.featherless.ai/v1
# LLM_MODEL=Qwen/Qwen2.5-7B-Instruct
```

### 3. Set up the Python environment

From the repository root:

**Windows (PowerShell):**
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```

### 4. Install frontend dependencies

```bash
cd frontend
npm install
cd ..
```

---

## Running the Application

Open two terminals from the repository root.

### Terminal 1: Start the Backend Simulator (`http://127.0.0.1:8000`)

```powershell
cd backend
..\.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8000
```

*(On macOS/Linux, use `../.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000`.)*

### Terminal 2: Start the Frontend Workbench (`http://127.0.0.1:3000`)

```bash
cd frontend
npm run build
npm run start
```

*(Or `npm run dev` during development.)* Open **http://127.0.0.1:3000** in your browser and click **Start Survey**.

---

## Running Tests

From the `backend/` directory:

```powershell
..\.venv\Scripts\python.exe test_simulator.py
..\.venv\Scripts\python.exe test_full_app.py
..\.venv\Scripts\python.exe e2e_live_test.py
```

Optional Cyberwave connectivity smoke test:

```powershell
..\.venv\Scripts\python.exe smoke_test_cyberwave.py
```

Frontend typecheck and production build verification:

```bash
cd frontend
npx tsc --noEmit
npm run build
```

---

## API and WebSocket Reference

| Method / Protocol | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health, Cyberwave adapter status, AI readiness, and run state |
| `GET` | `/state` | Full scenario snapshot, map geometry, scanned cells, routing, and keyframes |
| `POST` | `/scenario` | Reset scenario with `seed`, `drone_count` (1–5), `preset`, `speed`, and `priority_first` |
| `POST` | `/survey/start` | Start the multi-drone survey |
| `POST` | `/survey/pause` | Pause the active survey |
| `POST` | `/survey/resume` | Resume a paused survey |
| `POST` | `/survey/speed` | Update playback speed (`1`, `2`, or `4`) |
| `POST` | `/fleet/{drone_id}/fault` | Simulate mid-flight drone failure and re-task remaining waypoints |
| `GET` | `/routing` | Live Dijkstra relief routes and shelter accessibility (`CLEAR`, `DETOUR`, `ISOLATED`) |
| `GET` | `/issues` | List detected issues (supports `priority` and `type` query filters) |
| `PATCH` | `/issues/{issue_id}` | Update issue status (`new`, `verified`, or `dismissed`) and recompute routing |
| `GET` | `/briefing?lang=en\|hi\|or` | Retrieve fact-guardrailed officer briefing in English, Hindi, or Odia |
| `POST` | `/ai/analyze` | Generate structured CycloneSwarm AI crew dispatch triage from live state |
| `POST` | `/ai/ask` | Ask guardrailed operational questions grounded in live mission telemetry |
| `GET` | `/runs` | List saved SQLite survey runs and fleet speed-up benchmarks |
| `POST` | `/runs/save` | Persist current run snapshot to SQLite |
| `GET` / `DELETE` | `/runs/{record_id}` | Load a saved run for replay or delete a stored run |
| `GET` | `/export/csv` | Download issue log (with causes and recommended actions) as a CSV report |
| `WS` | `/stream` | Live event stream (`scenario.sync`, `drone.position`, `issue.detected`, `routing.updated`, `survey.complete`) |

For full request/response schemas, security middleware, and Next.js `/api/*` serverless routes, see [docs/API_REFERENCE.md](docs/API_REFERENCE.md). Also see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/AI_AND_GUARDRAILS.md](docs/AI_AND_GUARDRAILS.md), and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Deploying to Vercel

### How Backend vs. Frontend Works on Vercel

Vercel hosts **only the Next.js `frontend/` application** (static assets, UI, and Next.js serverless API routes under `frontend/src/app/api/`). It does **not** run the stateful Python FastAPI `backend/` server, because `backend/` relies on a continuous 30 Hz background loop, a persistent `/stream` WebSocket server, a persistent TLS MQTT connection to Cyberwave (`mqtt.cyberwave.com:8883`), and local SQLite persistence (`backend/cycloneswarm.db`), which are incompatible with stateless serverless functions.

Because of this, CycloneSwarm supports two deployment architectures:

| Mode | Where Simulation Runs | AI Endpoints | Cyberwave MQTT & SQLite |
| :--- | :--- | :--- | :--- |
| **1. Standalone on Vercel** *(Default)* | Browser (`BrowserSimulator` at 30 Hz) | Vercel Serverless Functions (`/api/briefing`, `/api/ai/analyze`, `/api/ai/ask`) | Not active (`localStorage` used for saved runs) |
| **2. Full-Stack (Vercel + Container Host)** | Hosted FastAPI `backend/` (Render, Railway, Fly.io) | Hosted FastAPI `/briefing`, `/ai/analyze`, `/ai/ask` | Active (with persistent disk for SQLite if configured) |

---

### Option 1: Standalone Vercel Deployment (Recommended, Zero External Server)

Deploys the full 2D/3D workbench, 30 Hz multi-drone simulation, fault re-tasking, Dijkstra routing, timeline replay, CSV export, and guardrailed AI routes directly on Vercel.

#### Via Vercel Dashboard (Git Import)
1. Push your repository to GitHub/GitLab/Bitbucket (ensure `.env` is **not** committed; it is already listed in `.gitignore`).
2. In the [Vercel Dashboard](https://vercel.com/new), click **Add New → Project** and import your repository.
3. Under **Configure Project**:
   - **Root Directory:** Click **Edit** and select `frontend`.
   - **Framework Preset:** `Next.js` (auto-detected; uses [`frontend/vercel.json`](frontend/vercel.json) and [`frontend/next.config.ts`](frontend/next.config.ts)).
4. Under **Environment Variables** *(optional)*:
   - Leave `NEXT_PUBLIC_API_URL` **unset** (or empty) so the app activates `BrowserSimulator` automatically.
   - To enable live LLM-phrased briefings, crew triage, and Q&A on Vercel's serverless routes, add:
     - `PRUNE_API_KEY` = your Prune key
     - `PRUNE_MODEL` = `gemini-2.5-flash` *(optional, defaults to `gemini-2.5-flash`)*
   - *(Optional fallback)* `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` for an OpenAI-compatible provider such as Featherless.
   - Without any AI key, the Next.js `/api/*` routes automatically fall back to deterministic verified templates and rule-based triage.
5. Click **Deploy**.

#### Via Vercel CLI
Run from the `frontend/` directory:

```bash
cd frontend
npx vercel login
npx vercel        # follow prompts (Root Directory is already frontend/)
npx vercel --prod # deploy to production
```

*(Add secrets before `--prod` via `npx vercel env add PRUNE_API_KEY production` or in the Vercel Dashboard.)*

---

### Option 2: Full-Stack Deployment (Vercel Frontend + Hosted FastAPI Backend)

Use this mode if you want the live Python FastAPI backend, `/stream` WebSocket updates, server-side SQLite runs, and **Cyberwave 30 Hz TLS MQTT twin mirroring**.

1. **Deploy `backend/` to a container/PaaS host** (Render, Railway, or Fly.io):
   - Root/build context: `backend/`
   - Uses [`backend/Dockerfile`](backend/Dockerfile), [`backend/Procfile`](backend/Procfile), or [`backend/requirements.txt`](backend/requirements.txt).
   - Start command: `uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}`
   - Set backend environment variables:
     - `CYBERWAVE_API_KEY` and `CYBERWAVE_ENVIRONMENT_ID` *(if using Cyberwave)*
     - `PRUNE_API_KEY` and `PRUNE_MODEL=gemini-2.5-flash` *(if using Prune AI)*
     - `ALLOWED_ORIGIN_REGEX=https://.*\.vercel\.app` *(already the default in [`backend/main.py`](backend/main.py))*
     - If you attach a **custom domain** to Vercel, also set `ALLOWED_ORIGINS=https://your-domain.com`.
2. **Deploy `frontend/` to Vercel** (same steps as Option 1, Root Directory = `frontend`), and in **Vercel → Project Settings → Environment Variables** set:
   - `NEXT_PUBLIC_API_URL=https://your-backend-host.example.com` *(no trailing slash; the frontend automatically converts `https://` to `wss://` for `/stream`)*
3. **Redeploy** the Vercel project after setting `NEXT_PUBLIC_API_URL` (Next.js inlines `NEXT_PUBLIC_*` variables at build time).

> **Note:** On free container tiers that sleep when idle, the initial `GET /state` check has a `3.5s` timeout in `frontend/src/app/page.tsx`; if the backend is waking from cold start, the frontend gracefully falls back to `BrowserSimulator` until reloaded. Also, SQLite (`backend/cycloneswarm.db`) requires a persistent volume on hosts with ephemeral filesystems.

---

## Post-Hackathon Roadmap

1. **Real Road Networks & Aerial Imagery:** Import OpenStreetMap road graphs and attach computer-vision evidence frames to incident records.
2. **Dynamic Vehicle Telemetry:** Feed live relief truck GPS coordinates into the Dijkstra corridor router as hazards are cleared.
3. **Field Dispatch Integration:** Deliver concise EN/HI/OR briefings directly to district field teams via SMS and messaging gateways.
4. **Hardware-in-the-Loop Operations:** Swap the simulation adapter for live drone telemetry under DGCA and local emergency regulations.
