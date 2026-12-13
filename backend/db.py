"""Lightweight SQLite persistence for CycloneSwarm survey runs (PRD G5).

Stores completed or saved scenario runs (metadata + full state snapshot) so
operators can inspect past runs, compare 1-vs-3-vs-5 drone fleet speed-ups,
and export reports without needing an external database server.
"""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

DB_PATH = Path(__file__).resolve().parent / "cycloneswarm.db"


@contextmanager
def _conn(db_path: Path = DB_PATH) -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def init_db(db_path: Path = DB_PATH) -> None:
    with _conn(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS survey_runs (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL,
                seed INTEGER NOT NULL,
                preset TEXT NOT NULL,
                drone_count INTEGER NOT NULL,
                speed REAL NOT NULL,
                elapsed_s REAL NOT NULL,
                coverage_pct REAL NOT NULL,
                issue_count INTEGER NOT NULL,
                high_priority_count INTEGER NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                payload_json TEXT NOT NULL
            )
            """
        )
        conn.commit()


def save_run(payload: dict[str, Any], db_path: Path = DB_PATH) -> dict[str, Any]:
    init_db(db_path)
    snap = payload["snapshot"]
    ts = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    record_id = f"{snap['run_id']}-{snap['seed']}-{snap['drone_count']}d-{int(datetime.now().timestamp())}"
    with _conn(db_path) as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO survey_runs (
                id, run_id, seed, preset, drone_count, speed, elapsed_s,
                coverage_pct, issue_count, high_priority_count, status, created_at, payload_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record_id,
                snap["run_id"],
                int(snap["seed"]),
                str(snap["preset"]),
                int(snap["drone_count"]),
                float(snap["speed"]),
                float(snap["elapsed_s"]),
                float(snap["coverage_pct"]),
                int(snap["issue_count"]),
                int(snap["high_priority_count"]),
                str(snap["status"]),
                ts,
                json.dumps(payload),
            ),
        )
        conn.commit()
    return {
        "id": record_id,
        "run_id": snap["run_id"],
        "seed": snap["seed"],
        "preset": snap["preset"],
        "drone_count": snap["drone_count"],
        "elapsed_s": snap["elapsed_s"],
        "coverage_pct": snap["coverage_pct"],
        "issue_count": snap["issue_count"],
        "high_priority_count": snap["high_priority_count"],
        "status": snap["status"],
        "created_at": ts,
    }


def list_runs(limit: int = 25, db_path: Path = DB_PATH) -> dict[str, Any]:
    init_db(db_path)
    with _conn(db_path) as conn:
        rows = conn.execute(
            """
            SELECT id, run_id, seed, preset, drone_count, speed, elapsed_s,
                   coverage_pct, issue_count, high_priority_count, status, created_at
            FROM survey_runs
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

    items = [dict(r) for r in rows]

    # Compute fleet speed-up benchmark from saved completed runs (by drone_count)
    by_fleet: dict[int, list[float]] = {}
    for item in items:
        if item["coverage_pct"] >= 99.0 and item["elapsed_s"] > 0:
            by_fleet.setdefault(int(item["drone_count"]), []).append(float(item["elapsed_s"]))

    fleet_avg = {
        str(k): round(sum(v) / len(v), 1)
        for k, v in sorted(by_fleet.items())
    }
    return {
        "runs": items,
        "fleet_benchmark_s": fleet_avg,
    }


def get_run(record_id: str, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    init_db(db_path)
    with _conn(db_path) as conn:
        row = conn.execute(
            "SELECT payload_json FROM survey_runs WHERE id = ?",
            (record_id,),
        ).fetchone()
    if not row:
        return None
    return json.loads(row["payload_json"])


def delete_run(record_id: str, db_path: Path = DB_PATH) -> bool:
    init_db(db_path)
    with _conn(db_path) as conn:
        cur = conn.execute("DELETE FROM survey_runs WHERE id = ?", (record_id,))
        conn.commit()
        return cur.rowcount > 0
