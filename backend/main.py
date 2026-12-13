"""FastAPI entrypoint for CycloneSwarm simulation engine, AI triage, routing, & Cyberwave mirror."""
from __future__ import annotations

import csv
import io
import json
import os
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel

from ai_analysis import answer_officer_question, generate_triage_analysis
from briefing import generate_briefing
from cyberwave_adapter import CyberwaveAdapter
from db import delete_run, get_run, init_db, list_runs, save_run
from llm_client import configure_runtime_ai, get_ai_status
from models import (
    AiAskRequest,
    AiConfigRequest,
    ScenarioCreateRequest,
    SurveyControlRequest,
)
from simulator import CycloneSimulator

adapter = CyberwaveAdapter()
sim: CycloneSimulator | None = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global sim
    init_db()
    adapter.connect()
    sim = CycloneSimulator(adapter)
    yield
    adapter.disconnect()


app = FastAPI(
    title="CycloneSwarm Simulation API",
    version="2.0.0",
    description="SIMULATED DATA — Odisha post-cyclone multi-drone survey, Groq AI triage, & Cyberwave twin mirror.",
    lifespan=lifespan,
)

_ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://127.0.0.1:3000,http://localhost:3000").split(",")
    if o.strip()
]
_ALLOWED_ORIGIN_REGEX = os.getenv("ALLOWED_ORIGIN_REGEX", r"https://.*\.vercel\.app")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_origin_regex=_ALLOWED_ORIGIN_REGEX,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
)

_AI_RATE_WINDOW_S = 60.0
_AI_RATE_LIMIT = 30
_AI_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _enforce_ai_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "local"
    now = time.monotonic()
    q = _AI_RATE_BUCKETS[ip]
    while q and (now - q[0]) > _AI_RATE_WINDOW_S:
        q.popleft()
    if len(q) >= _AI_RATE_LIMIT:
        raise HTTPException(status_code=429, detail="Too many AI requests; wait a moment before retrying.")
    q.append(now)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    if request.url.path.startswith("/ai/"):
        response.headers["Cache-Control"] = "no-store"
    return response


class IssuePatchRequest(BaseModel):
    status: str  # new | verified | dismissed


def _sim() -> CycloneSimulator:
    if sim is None:
        raise HTTPException(status_code=503, detail="Simulator initializing")
    return sim


@app.get("/health")
async def health() -> dict:
    s = _sim()
    ai = get_ai_status()
    return {
        "status": "ok",
        "simulated": True,
        "cyberwave_enabled": adapter.enabled,
        "cyberwave_mqtt": adapter.mqtt_ready,
        "cyberwave_environment_id": adapter.environment_id,
        "ai_assistant": "CycloneSwarm AI",
        "ai_ready": ai["active_provider"] != "deterministic",
        "run_status": s.status.value,
        "drone_count": s.drone_count,
    }


@app.get("/state")
async def get_state() -> dict:
    return _sim().full_state_payload()


@app.post("/scenario")
async def create_scenario(req: ScenarioCreateRequest) -> dict:
    s = _sim()
    async with s.lock:
        return s.reset_scenario(
            seed=req.seed,
            drone_count=req.drone_count,
            preset=req.preset,
            speed=req.speed,
            priority_first=req.priority_first,
        )


@app.post("/survey/start")
async def start_survey(req: Optional[SurveyControlRequest] = None) -> dict:
    s = _sim()
    async with s.lock:
        if req and req.speed is not None:
            s.set_speed(req.speed)
        return s.start()


@app.post("/survey/pause")
async def pause_survey() -> dict:
    s = _sim()
    async with s.lock:
        return s.pause()


@app.post("/survey/resume")
async def resume_survey() -> dict:
    s = _sim()
    async with s.lock:
        return s.resume()


@app.post("/survey/speed")
async def update_speed(req: SurveyControlRequest) -> dict:
    if req.speed not in (1.0, 2.0, 4.0):
        raise HTTPException(status_code=400, detail="speed must be 1, 2, or 4")
    s = _sim()
    async with s.lock:
        return s.set_speed(req.speed)


@app.post("/fleet/{drone_id}/fault")
async def fault_drone(drone_id: str) -> dict:
    s = _sim()
    async with s.lock:
        try:
            return s.inject_fault(drone_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/routing")
async def get_routing() -> dict:
    s = _sim()
    return s.routing_summary().model_dump()


@app.get("/issues")
async def list_issues(
    priority: Optional[int] = Query(default=None, ge=1, le=3),
    issue_type: Optional[str] = Query(default=None, alias="type"),
) -> dict:
    snap = _sim().snapshot()
    items = snap.issues
    if priority is not None:
        items = [i for i in items if i.priority == priority]
    if issue_type:
        items = [i for i in items if i.type == issue_type]
    return {"simulated": True, "count": len(items), "issues": [i.model_dump() for i in items]}


@app.patch("/issues/{issue_id}")
async def patch_issue(issue_id: str, body: IssuePatchRequest) -> dict:
    if body.status not in ("new", "verified", "dismissed"):
        raise HTTPException(status_code=400, detail="Invalid issue status")
    s = _sim()
    async with s.lock:
        for i in s.detected_issues:
            if i.id == issue_id:
                i.status = body.status
                routing = s.routing_summary().model_dump()
                s._schedule_broadcast({"event": "routing.updated", "data": routing})
                return {"simulated": True, "issue": i.model_dump(), "routing": routing}
    raise HTTPException(status_code=404, detail="Issue not found")


@app.get("/briefing")
async def get_briefing(
    lang: str = Query(default="en", pattern="^(en|hi|or)$"),
    refresh: bool = Query(default=False),
) -> dict:
    s = _sim()
    async with s.lock:
        snap = s.snapshot()
    return await generate_briefing(snap, lang=lang, force_refresh=refresh)


@app.get("/ai/status")
async def ai_status() -> dict:
    st = get_ai_status()
    return {
        "active": st["active_provider"] != "deterministic",
        "assistant_name": "CycloneSwarm AI",
        "total_calls": st["total_calls"],
        "last_latency_ms": st["last_latency_ms"],
    }


@app.post("/ai/config")
async def ai_config(req: AiConfigRequest) -> dict:
    st = configure_runtime_ai(
        preferred_provider=req.preferred_provider,
        prune_api_key=req.prune_api_key,
        prune_model=req.prune_model,
        llm_api_key=req.llm_api_key,
        clear_session_keys=req.clear_session_keys,
    )
    return {
        "active": st["active_provider"] != "deterministic",
        "assistant_name": "CycloneSwarm AI",
    }


@app.post("/ai/analyze")
async def ai_analyze(request: Request) -> dict:
    _enforce_ai_rate_limit(request)
    s = _sim()
    async with s.lock:
        snap = s.snapshot()
        routing = s.routing_summary()
    return await generate_triage_analysis(snap, routing)


@app.post("/ai/ask")
async def ai_ask(req: AiAskRequest, request: Request) -> dict:
    _enforce_ai_rate_limit(request)
    s = _sim()
    async with s.lock:
        snap = s.snapshot()
        routing = s.routing_summary()
    return await answer_officer_question(snap, routing, req.question, lang=req.lang)


@app.get("/runs")
async def get_runs() -> dict:
    return list_runs()


@app.post("/runs/save")
async def save_current_run() -> dict:
    s = _sim()
    async with s.lock:
        return save_run(s.full_state_payload())


@app.get("/runs/{record_id}")
async def load_saved_run(record_id: str) -> dict:
    data = get_run(record_id)
    if not data:
        raise HTTPException(status_code=404, detail="Saved run not found")
    return data


@app.delete("/runs/{record_id}")
async def remove_saved_run(record_id: str) -> dict:
    ok = delete_run(record_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Saved run not found")
    return {"deleted": True, "id": record_id}


@app.get("/export/csv")
async def export_csv() -> PlainTextResponse:
    snap = _sim().snapshot()
    buf = io.StringIO()
    buf.write("# SIMULATED DATA — Synthetic CycloneSwarm post-cyclone damage report\n")
    writer = csv.writer(buf)
    writer.writerow(
        [
            "id",
            "type",
            "title",
            "priority_label",
            "grid_ref",
            "cause",
            "recommended_action",
            "drone_id",
            "elapsed_s",
            "confidence",
            "status",
        ]
    )
    for iss in sorted(snap.issues, key=lambda x: (x.priority, x.elapsed_s)):
        writer.writerow(
            [
                iss.id,
                iss.type,
                iss.title,
                iss.priority_label,
                iss.grid_ref,
                iss.cause,
                iss.recommended_action,
                iss.drone_id,
                iss.elapsed_s,
                iss.confidence,
                iss.status,
            ]
        )
    return PlainTextResponse(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="cycloneswarm-{snap.run_id}-simulated.csv"'},
    )


@app.get("/backup-run")
async def backup_run() -> dict:
    path = Path(__file__).resolve().parent / "backup_run.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return _sim().full_state_payload()


@app.websocket("/stream")
async def websocket_stream(ws: WebSocket) -> None:
    s = _sim()
    await ws.accept()
    s.clients.add(ws)
    try:
        await ws.send_text(json.dumps({"event": "scenario.sync", "data": s.full_state_payload()}))
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        s.clients.discard(ws)
    except Exception:
        s.clients.discard(ws)
