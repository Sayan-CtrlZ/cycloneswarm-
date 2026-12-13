# API and WebSocket Reference

CycloneSwarm exposes two API surfaces depending on deployment mode:
1. **FastAPI Backend (`backend/main.py`)** — full stateful REST + WebSocket API (`http://127.0.0.1:8000` locally or your container host).
2. **Next.js Serverless API (`frontend/src/app/api/*`)** — stateless AI endpoints used automatically on Standalone Vercel deployments.

---

## 1. Security Middleware, CORS & Rate Limits (`backend/main.py`)

- **CORS (`CORSMiddleware`):**
  - `allow_origins`: parsed from `ALLOWED_ORIGINS` (default `http://127.0.0.1:3000,http://localhost:3000`).
  - `allow_origin_regex`: `ALLOWED_ORIGIN_REGEX` (default `https://.*\.vercel\.app`).
  - `allow_credentials`: `False`
  - `allow_methods`: `GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS`
  - `allow_headers`: `Content-Type`
- **Security Headers (`security_headers_middleware`):**
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: geolocation=(), microphone=(), camera=()`
  - `Cache-Control: no-store` on all `/ai/*` routes
  *(Static and Next.js responses on Vercel also receive these headers via [`frontend/vercel.json`](../frontend/vercel.json).)*
- **AI Rate Limiting:** `/ai/analyze` and `/ai/ask` enforce a per-IP sliding window limit of **30 requests per 60 seconds** (`HTTP 429` when exceeded).

---

## 2. FastAPI REST Endpoints

### Health & State

#### `GET /health`
Returns service readiness, Cyberwave connection status, AI readiness, and current run state.
- **Response (`200 OK`):**
  ```json
  {
    "status": "ok",
    "simulated": true,
    "cyberwave_enabled": false,
    "cyberwave_mqtt": false,
    "cyberwave_environment_id": "e5a14e25-75af-4c2c-9d16-1a20c0da1007",
    "ai_assistant": "CycloneSwarm AI",
    "ai_ready": true,
    "run_status": "ready",
    "drone_count": 5
  }
  ```

#### `GET /state`
Returns the full `FullStatePayload` (`snapshot`, `map`, `scanned_cell_indices`, `routing`, `timeline_frames`).

#### `GET /backup-run`
Returns the pre-recorded snapshot from `backend/backup_run.json` if present, or falls back to the current simulator state.

---

### Scenario & Simulation Control

#### `POST /scenario`
Resets the simulation with new configuration parameters and broadcasts `scenario.reset`.
- **Request Body (`ScenarioCreateRequest`):**
  ```json
  {
    "seed": 42,
    "drone_count": 5,
    "speed": 1.0,
    "preset": "cyberwave",
    "priority_first": true
  }
  ```
  - `drone_count`: integer `1`–`5` (default `3`)
  - `speed`: float (default `1.0`)
  - `preset`: string (default `"cyberwave"`)
  - `priority_first`: boolean (default `true`)
- **Response (`200 OK`):** Updated `FullStatePayload`.

#### `POST /survey/start`
Starts the multi-drone survey loop. Optional body `{"speed": 1 | 2 | 4}`.

#### `POST /survey/pause`
Pauses the running survey.

#### `POST /survey/resume`
Resumes a paused survey.

#### `POST /survey/speed`
Updates playback speed while ready or running.
- **Request Body (`SurveyControlRequest`):** `{"speed": 1.0}` — must be `1.0`, `2.0`, or `4.0` (`400 Bad Request` otherwise).

#### `POST /fleet/{drone_id}/fault`
Simulates a mid-flight failure on `drone_id` (e.g., `drone-2`) and dynamically reassigns remaining waypoints to the healthiest active peer.
- **Errors:** `400 Bad Request` if `drone_id` is unknown, already failed/completed, or no healthy peer remains.

---

### Issues & Relief Corridor Routing

#### `GET /routing`
Returns the current `RoutingSummary` (`staging_hub`, `total_shelters`, `clear_count`, `detour_count`, `isolated_count`, `blocked_corridors`, `shelter_routes`).

#### `GET /issues`
Lists detected issues.
- **Query Parameters:**
  - `priority` *(optional)*: integer `1`–`3` (`1` = HIGH, `2` = MEDIUM, `3` = LOW)
  - `type` *(optional)*: string (`bridge_damaged`, `power_line_down`, `road_flooded`, `embankment_breach`, `road_blocked`, `houses_damaged`)
- **Response:** `{"simulated": true, "count": 14, "issues": [...]}`

#### `PATCH /issues/{issue_id}`
Updates an issue's status, immediately recomputes Dijkstra relief routing, and broadcasts `routing.updated`.
- **Request Body:** `{"status": "new" | "verified" | "dismissed"}`
- **Errors:** `400` on invalid status; `404` if `issue_id` is not found.

#### `GET /export/csv`
Downloads sorted detected issues as `cycloneswarm-<run_id>-simulated.csv` (`text/csv`) with columns:
`id, type, title, priority_label, grid_ref, cause, recommended_action, drone_id, elapsed_s, confidence, status`.

---

### CycloneSwarm AI & Briefings

#### `GET /briefing`
Generates a fact-guardrailed officer briefing from live simulator state.
- **Query Parameters:**
  - `lang`: `"en"` | `"hi"` | `"or"` (default `"en"`)
  - `refresh`: boolean (default `false`; bypasses in-memory briefing cache)
- **Response (`200 OK`):**
  ```json
  {
    "lang": "en",
    "text": "...",
    "facts": { "...": "..." },
    "source": "cycloneswarm-ai",
    "provider": "cycloneswarm-ai",
    "model": "cycloneswarm-ai",
    "latency_ms": 420,
    "guardrail_verified": true,
    "prune_metadata": null,
    "cached": false,
    "simulated": true,
    "banner": "SIMULATED DATA — Synthetic Odisha cyclone scenario for demonstration only."
  }
  ```

#### `GET /ai/status`
Returns safe AI readiness metadata (never exposes API keys): `{"active": bool, "assistant_name": "CycloneSwarm AI", "total_calls": int, "last_latency_ms": int | null}`.

#### `POST /ai/config`
Updates runtime in-memory AI provider preference or session keys (`AiConfigRequest`: `preferred_provider`, `prune_api_key`, `prune_model`, `llm_api_key`, `clear_session_keys`). Does not persist secrets to disk.

#### `POST /ai/analyze`
*(Rate-limited: 30 req/60s/IP)* Generates structured crew dispatch triage (`executive_summary`, `immediate_actions` up to 8 ranked items, `shelter_impact`) grounded strictly in live simulator state and routing.

#### `POST /ai/ask`
*(Rate-limited: 30 req/60s/IP)* Answers an officer's operational question strictly from live mission telemetry, subject to pre- and post-inference guardrails.
- **Request Body (`AiAskRequest`):**
  ```json
  {
    "question": "Which cyclone shelters are isolated or detoured?",
    "lang": "en"
  }
  ```
  - `question`: string (`2`–`600` chars)
  - `lang`: `"en"` | `"hi"` | `"or"` (default `"en"`)

---

### Run Persistence (SQLite)

#### `GET /runs`
Lists up to 25 saved/completed runs ordered by `created_at DESC` along with `fleet_benchmark_s` (average completion seconds by `drone_count`).

#### `POST /runs/save`
Persists the current full state payload into `backend/cycloneswarm.db`.

#### `GET /runs/{record_id}`
Retrieves the saved `FullStatePayload` for timeline replay (`404` if not found).

#### `DELETE /runs/{record_id}`
Deletes a saved run (`{"deleted": true, "id": "..."}`, or `404` if not found).

---

## 3. WebSocket Protocol (`WS /stream`)

Connect to `ws://<host>/stream` (or `wss://<host>/stream` over HTTPS).

Upon connection, the server immediately sends `scenario.sync` with the full state payload, then broadcasts JSON frames `{ "event": "<name>", "data": ... }`:

| Event | Trigger | `data` Payload |
| :--- | :--- | :--- |
| `scenario.sync` | Initial WebSocket connection | `FullStatePayload` |
| `scenario.reset` | `POST /scenario` | `FullStatePayload` |
| `survey.status` | `start`, `pause`, `resume`, or `fault` | `FullStatePayload` |
| `drone.position` | Each active 30 Hz simulation tick | `{ drones, routing, elapsed_s, coverage_pct, land_cells_scanned, land_cells_total, issue_count, high_priority_count, newly_scanned_indices }` |
| `issue.detected` | Drone sensor footprint uncovers a hazard | `IssueRecord` |
| `routing.updated` | `PATCH /issues/{issue_id}` | `RoutingSummary` |
| `survey.complete` | Survey reaches completion | `FullStatePayload` |

---

## 4. Next.js Serverless API Routes (Standalone Vercel Mode)

Used automatically when `backendMode === "local"` (`NEXT_PUBLIC_API_URL` unset on Vercel). All routes return `Cache-Control: no-store` and share the same guardrail rules via [`frontend/src/lib/aiServer.ts`](../frontend/src/lib/aiServer.ts).

| Route | Request JSON | Notes |
| :--- | :--- | :--- |
| `POST /api/briefing` | `{ "snapshot": ScenarioSnapshot, "lang": "en" \| "hi" \| "or" }` | Returns `400` if `snapshot` is missing. Calls Prune / Featherless if configured, otherwise returns deterministic localized template. |
| `POST /api/ai/analyze` | `{ "snapshot": ScenarioSnapshot, "routing": RoutingSummary }` | Returns `400` if `snapshot` or `routing` is missing. |
| `POST /api/ai/ask` | `{ "snapshot": ScenarioSnapshot, "routing": RoutingSummary, "question": string, "lang": "en" \| "hi" \| "or" }` | Validates `question.length <= 600` (`400` otherwise) and runs `checkOfficerQuery()` + output guardrails. |
