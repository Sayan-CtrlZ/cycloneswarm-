# CycloneSwarm Documentation

Welcome to the CycloneSwarm technical documentation. All guides below reflect the live codebase in `backend/` and `frontend/`.

> **Simulation Notice:** All coastal terrain geometry, drone telemetry, damage reports, and relief corridors in CycloneSwarm represent synthetic emergency-rehearsal data (Odisha Coast scenario).

## Documentation Index

| Document | Scope |
| :--- | :--- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System topology, dual execution modes (FastAPI vs. Standalone Vercel `BrowserSimulator`), 100m × 80m coordinate system, Bezier strip planning, 30 Hz physics & fault re-tasking, Dijkstra relief routing, Cyberwave twin mirroring, and SQLite persistence. |
| [API_REFERENCE.md](API_REFERENCE.md) | Complete REST API, `/stream` WebSocket event protocol, Next.js serverless `/api/*` routes, Pydantic data models, security headers, CORS, and rate limiting. |
| [AI_AND_GUARDRAILS.md](AI_AND_GUARDRAILS.md) | CycloneSwarm AI architecture, Prune → Featherless → Deterministic fallback chain, input sanitization, prompt-injection blocking, identity locking, output grid-ref verification, multilingual EN/HI/OR briefings, and the controlled 6-type issue taxonomy. |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Step-by-step instructions for Standalone Vercel deployment, Full-Stack deployment (Vercel + Render/Railway/Fly.io), environment variables, Vercel Deployment Protection, and local test verification. |
| [CycloneSwarm_PRD_BW.pdf](CycloneSwarm_PRD_BW.pdf) | Original Product Requirements Document (PRD). |
