"""Live end-to-end verification against running FastAPI + WebSocket + Routing + SQLite + AI."""
from __future__ import annotations

import asyncio
import json
import subprocess
import time
from pathlib import Path

import httpx
import websockets


async def run_live_check() -> None:
    base = "http://127.0.0.1:8011"
    ws_url = "ws://127.0.0.1:8011/stream"

    async with httpx.AsyncClient(timeout=15.0) as client:
        for _ in range(30):
            try:
                r = await client.get(f"{base}/health")
                if r.status_code == 200:
                    health = r.json()
                    print("Health:", json.dumps(health))
                    break
            except Exception:
                await asyncio.sleep(0.4)
        else:
            raise RuntimeError("FastAPI backend failed to start")

        r_scen = await client.post(
            f"{base}/scenario",
            json={"seed": 42, "drone_count": 5, "preset": "cyberwave", "speed": 4.0},
        )
        assert r_scen.status_code == 200
        init_state = r_scen.json()
        print("Initial land cells:", init_state["snapshot"]["land_cells_total"], "drones:", len(init_state["snapshot"]["drones"]))

        pos_events = 0
        issue_events = []
        completed_payload = None

        async with websockets.connect(ws_url) as ws:
            sync_msg = json.loads(await ws.recv())
            assert sync_msg["event"] == "scenario.sync"

            r_start = await client.post(f"{base}/survey/start", json={"speed": 4.0})
            assert r_start.status_code == 200

            t0 = time.perf_counter()
            while (time.perf_counter() - t0) < 40.0:
                msg = json.loads(await asyncio.wait_for(ws.recv(), timeout=10.0))
                ev = msg["event"]
                if ev == "drone.position":
                    pos_events += 1
                elif ev == "issue.detected":
                    issue_events.append(msg["data"])
                elif ev == "survey.complete":
                    completed_payload = msg["data"]
                    break

        assert completed_payload is not None, "Did not receive survey.complete over WebSocket"
        snap = completed_payload["snapshot"]
        print(
            f"WS run completed: pos_events={pos_events}, issue_events={len(issue_events)}, "
            f"snapshot_issues={snap['issue_count']}, coverage={snap['coverage_pct']}%, "
            f"frames={len(completed_payload.get('timeline_frames', []))}"
        )
        assert snap["coverage_pct"] == 100.0
        assert snap["issue_count"] == 14
        assert len(issue_events) == 14
        assert len(completed_payload.get("timeline_frames", [])) >= 4

        await asyncio.sleep(0.8)

        # Verify briefings, AI triage, Officer Q&A, routing, runs persistence, & CSV
        for lang in ("en", "hi", "or"):
            rb = await client.get(f"{base}/briefing?lang={lang}")
            assert rb.status_code == 200
            bdata = rb.json()
            assert bdata["simulated"] is True
            assert "14" in bdata["text"]
            print(f"Briefing ({lang}) [{bdata['source']}]: {bdata['text'].splitlines()[0]}")

        r_ai = await client.post(f"{base}/ai/analyze")
        assert r_ai.status_code == 200
        assert len(r_ai.json()["immediate_actions"]) >= 5

        r_ask = await client.post(f"{base}/ai/ask", json={"question": "Which shelter is cut off?", "lang": "en"})
        assert r_ask.status_code == 200
        assert len(r_ask.json()["answer"]) > 10

        r_runs = await client.get(f"{base}/runs")
        assert r_runs.status_code == 200
        assert len(r_runs.json()["runs"]) >= 1

        rcsv = await client.get(f"{base}/export/csv")
        assert rcsv.status_code == 200
        assert "SIMULATED DATA" in rcsv.text
        print("CSV export verified (", len(rcsv.text.splitlines()), "lines)")


def main() -> None:
    backend_dir = Path(__file__).resolve().parent
    py = Path(__file__).resolve().parents[1] / ".venv" / "Scripts" / "python.exe"
    proc = subprocess.Popen(
        [str(py), "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8011"],
        cwd=str(backend_dir),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        asyncio.run(run_live_check())
        print("E2E_LIVE_VERIFICATION_PASSED")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    main()
