# System Architecture

CycloneSwarm is a dual-mode post-cyclone multi-drone survey simulator, 3D digital twin mirror, dynamic relief corridor router, and guardrailed operations platform.

## 1. Dual Execution Modes

The Next.js frontend ([`frontend/src/app/page.tsx`](../frontend/src/app/page.tsx)) automatically chooses its runtime backend at startup via `resolveDefaultApiBase()`:

| Mode | Trigger Condition | Simulation Engine | Live Transport | AI Endpoints | Run Persistence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Full-Stack Mode** | `NEXT_PUBLIC_API_URL` is set, OR running on `localhost`/`127.0.0.1` with FastAPI reachable on `127.0.0.1:8000` | Python `CycloneSimulator` (`backend/simulator.py`) at 30 Hz | HTTP REST + WebSocket `WS /stream` | FastAPI `/briefing`, `/ai/analyze`, `/ai/ask` | SQLite (`backend/cycloneswarm.db`) |
| **Standalone Mode (Vercel / Fallback)** | `NEXT_PUBLIC_API_URL` is unset outside localhost, OR `GET /state` times out (`3.5s`) | TypeScript `BrowserSimulator` (`frontend/src/utils/browserSimulator.ts`) at 30 Hz | In-memory browser `setInterval` (33 ms) | Next.js Serverless Routes (`POST /api/briefing`, `POST /api/ai/analyze`, `POST /api/ai/ask`) | Browser `localStorage` |

```text
+-----------------------------------------------------------------------------------+
|                   Frontend Client (Next.js 15 / React 19 / TS)                    |
|  - Dual Continuously-Mounted Viewports (60 FPS HTML5 Canvas + Three.js WebGL)     |
|  - Timeline Scrubber, Issue Triage, EN/HI/OR Briefings, & Officer Q&A             |
+-------------------------------+-------------------------------+-------------------+
                                |                               |
        [Full-Stack Mode]       |                               | [Standalone Mode]
        HTTPS + WSS (/stream)   v                               v Local Browser + /api/*
+---------------------------------------+       +-----------------------------------+
| FastAPI Backend (backend/main.py)     |       | BrowserSimulator + Next.js Routes |
| - Origin-Restricted CORS & Headers    |       | - 30 Hz Client Simulation Loop    |
| - asyncio.Lock State Synchronization  |       | - localStorage Saved Runs         |
| - 30 Hz Physics + Fault Re-tasking    |       | - /api/briefing, /api/ai/*        |
| - Dijkstra Router + SQLite (db.py)    |       |   via frontend/src/lib/aiServer.ts|
| - Cyberwave TLS MQTT + REST Mirror    |       +-----------------------------------+
+---------------------------------------+
```

---

## 2. World Coordinate System & Grid Mapping

Aligned 1:1 with the Cyberwave Odisha coastal digital twin (`CYBERWAVE_ENVIRONMENT_ID=e5a14e25-75af-4c2c-9d16-1a20c0da1007`):

- **World Bounds:** `X ∈ [-50, 50]` (100 m east-west), `Y ∈ [-40, 40]` (80 m north-south)
- **Surveyable Land Domain:** `X ∈ [-50, 34]`, `Y ∈ [-40, 40]`, filtered by `is_survey_land(x, y)` (excludes open sea east of `coast_x_100(y) + 2.0`)
- **Cell Resolution:** `2.0 m × 2.0 m` (`CELL_SIZE_M = 2.0`), giving a `50 × 40` cell grid (`grid_nx = 50`, `grid_ny = 40`)
- **Human Grid References (`A1`–`J8`):**
  - **10 Columns (`A`–`J`):** `10 m` each across `X = -50..50`
  - **8 Rows (`1`–`8`):** `10 m` each from north (`Y = 40`) to south (`Y = -40`)
  - Implemented identically in `backend/planner.py` (`coord_to_grid_ref`) and `frontend/src/utils/browserSimulator.ts`

---

## 3. Swarm Path Planning & 30 Hz Kinematics

### Strip Partitioning (`backend/planner.py`)
1. `build_strips()` divides `[-50, 34]` (`84 m` width) into `N ∈ [1, 5]` equal-width contiguous strips (`Drone-1` on Strip A through `Drone-5` on Strip E).
2. Lane spacing obeys `MAX_LANE_SPACING_M = 4.5` while `SENSOR_RADIUS_M = 3.8` (`7.6 m` scan diameter), ensuring full strip overlap with zero coverage gaps.
3. `_smooth_corners()` replaces sharp 90° lane turns with quadratic Bezier U-turn fillets (`fillet_m = 2.6`, `arc_steps = 5`).
4. When `priority_first=True`, strips align lane ordering toward the 4 coastal cyclone shelters so high-risk population centers are swept early.

### Flight Physics & Fault Re-tasking (`backend/simulator.py`)
- **Tick Rate:** `30 Hz` (`TICK_DT = 1/30 s`), scaled by playback multiplier `speed ∈ {1, 2, 4}`.
- **Flight Phases:**
  - **Takeoff:** Smoothstep ramp `Z: 2.2 m → 8.5 m` over `2.0 s` (`TAKEOFF_DUR_S`) with rotor spool-up.
  - **Cruise Sweep:** `BASE_SPEED_MPS = 2.2 m/s` with yaw slewing, aerodynamic pitch/roll banking, continuous rotor rotation (`ROTOR_OMEGA_RAD_S = 38.0 rad/s`), and sensor footprint scanning (`SENSOR_RADIUS_M = 3.8 m`).
  - **Landing:** Eased descent `Z: 8.5 m → 2.2 m` over `1.8 s` (`LANDING_DUR_S`) on strip completion.
- **Mid-Flight Fault Re-tasking:** `POST /fleet/{drone_id}/fault` marks the target drone `failed`, zeroes its rotor RPM, and appends its remaining unvisited waypoints to the healthiest active peer so total coverage still reaches `100%`.
- **Keyframes:** Captured every `2.5 s` (`KEYFRAME_INTERVAL_S`) in `timeline_frames` for timeline scrubbing and replay.

---

## 4. Dynamic Relief Corridor Routing (`backend/routing.py`)

- **Road & Bridge Graph:** `16` coastal nodes and `21` bidirectional weighted road/bridge edges connecting the Staging Hub (`(-43.0, -33.0)`) to the 4 Odisha Cyclone Shelters:
  - `Odisha Cyclone Shelter 1` (`-31.0, 26.0`)
  - `Odisha Cyclone Shelter 2` (`-34.0, -23.0`)
  - `Odisha Cyclone Shelter 3` (`-16.0, 15.0`)
  - `Odisha Cyclone Shelter 4` (`-18.0, -10.5`)
- **Blocking Logic:** Any non-dismissed issue with `type ∈ {"bridge_damaged", "road_flooded", "road_blocked"}` within `BLOCK_RADIUS_M = 4.2 m` of a road segment closes that edge in the live graph.
- **Dijkstra Evaluation:** For each shelter, `compute_relief_routing()` compares baseline shortest distance against live shortest distance and assigns:
  - `CLEAR`: Primary corridor open.
  - `DETOUR`: Primary corridor blocked; bypass path available (reports extra detour meters).
  - `ISOLATED`: No passable road path remains (recommends boat/airlift).
- **Interactive Reopening:** Calling `PATCH /issues/{issue_id}` with `{"status": "dismissed"}` immediately recomputes routing and broadcasts `routing.updated` over `/stream`.

---

## 5. Digital Twin Synchronization (`backend/cyberwave_adapter.py`)

Public Cyberwave Environment: [https://cyberwave.com/sayans-workspace/envs/cycloneswarm-mega-odisha-coast-100x80m](https://cyberwave.com/sayans-workspace/envs/cycloneswarm-mega-odisha-coast-100x80m) (also embedded in-app at `/digital-twin`).

When `CYBERWAVE_API_KEY` is configured on the FastAPI backend:
- Connects in `playground` runtime mode to `CYBERWAVE_ENVIRONMENT_ID`.
- Mirrors all 5 drone twins (`drone-1` through `drone-5`) at 30 Hz over TLS MQTT (`mqtt.cyberwave.com:8883`), streaming 3D position `(x, y, z)`, pitch/roll/yaw banking quaternions, and spinning propeller joint angles (`prop_fl_joint`, `prop_fr_joint`, `prop_rl_joint`, `prop_rr_joint`).
- Flushes durable REST state checkpoints on a background `ThreadPoolExecutor` so headless Cyberwave reloads stay synchronized.

---

## 6. SQLite Persistence (`backend/db.py`)

- Stores saved and completed runs in `backend/cycloneswarm.db` (`survey_runs` table).
- Indexes `id`, `run_id`, `seed`, `preset`, `drone_count`, `speed`, `elapsed_s`, `coverage_pct`, `issue_count`, `high_priority_count`, `status`, `created_at`, and full `payload_json`.
- `list_runs()` computes `fleet_benchmark_s` (average completion duration grouped by `drone_count` for runs with `coverage_pct >= 99.0`).

---

## 7. Frontend Workbench (`frontend/src/`)

- **[`page.tsx`](../frontend/src/app/page.tsx):** Orchestrates state, WebSocket client (`/stream`) or 30 Hz `BrowserSimulator`, resizable 3-pane layout, header navigation (including the **Digital Twin ↗** link opening `/digital-twin` in a new tab without interrupting the active survey), and theme switching (`dark` / `light`).
- **[`digital-twin/page.tsx`](../frontend/src/app/digital-twin/page.tsx):** Standalone full-viewport Cyberwave live digital twin embed (`/digital-twin`) with only an **Open in Cyberwave ↗** button and no other workbench UI.
- **[`SurveyMap.tsx`](../frontend/src/components/SurveyMap.tsx):** 60 FPS HTML5 Canvas 2D map showing coastal terrain, scanned vs. unscanned grid cells, drone radar cones, issues, and shelter routes.
- **[`Twin3DView.tsx`](../frontend/src/components/Twin3DView.tsx):** Continuously mounted Three.js WebGL scene (`#2d` / `#3d` cross-faded without losing WebGL context) with quadcopters, flood water plane, shelters, broken bridge slabs, and 3D hazard beacons.
- **[`FleetSidebar.tsx`](../frontend/src/components/FleetSidebar.tsx):** Live per-drone battery, altitude, RPM, strip assignment, and fault injection button.
- **[`InspectorSidebar.tsx`](../frontend/src/components/InspectorSidebar.tsx):** Tabbed inspector for Issues (filtering, verify/dismiss, focus in 3D, CSV export), Multilingual Briefings (`en`/`hi`/`or` + Web Speech synthesis), CycloneSwarm AI Triage & Q&A, and Routes/Saved Runs.
- **[`TimelineBar.tsx`](../frontend/src/components/TimelineBar.tsx):** Keyframe timeline scrubber and replay player.
