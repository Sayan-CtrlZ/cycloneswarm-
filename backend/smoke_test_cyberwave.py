"""PRD Hour 0-2 Cyberwave SDK smoke test & scene landmark exporter.

Verifies:
1. Connecting to the finalized Cyberwave environment e5a14e25-75af-4c2c-9d16-1a20c0da1007.
2. Exporting exact positions of all 105 finalized twins (including user edits).
3. Updating all 5 ModalAI Starling 2 Max drone twins smoothly at ~2 Hz and measuring latency.
4. Restoring initial hover positions (or inspecting final step) cleanly.
"""
from __future__ import annotations

import json
import os
import statistics
import time
from pathlib import Path
from dotenv import load_dotenv
from cyberwave import Cyberwave

ENV_ID = "e5a14e25-75af-4c2c-9d16-1a20c0da1007"
DRONE_IDS = [
    ("drone-1", "4a67537b-c6eb-4336-b5e1-8499835d9ee8"),
    ("drone-2", "ea1f1779-3166-4479-9e64-689545a3ac12"),
    ("drone-3", "fab4a865-367d-44cf-8461-fce3b2cbef00"),
    ("drone-4", "a263762b-db93-453f-8104-2c5c76c13b7f"),
    ("drone-5", "3c5edc5f-9d33-4214-a17c-9bb123e2373f"),
]


def main() -> None:
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    api_key = os.getenv("CYBERWAVE_API_KEY")
    if not api_key:
        raise RuntimeError("CYBERWAVE_API_KEY missing from .env")

    cw = Cyberwave(api_key=api_key, environment_id=ENV_ID)
    cw.affect("playground")

    twins = cw.twins.list(environment_id=ENV_ID)
    print(f"Connected to Cyberwave env {ENV_ID}; twin count = {len(twins)}")

    landmarks = []
    for t in twins:
        landmarks.append({
            "uuid": str(getattr(t, "uuid", "")),
            "name": str(getattr(t, "name", "")),
            "asset_uuid": str(getattr(t, "asset_uuid", "")),
            "x": float(getattr(t, "position_x", 0.0) or 0.0),
            "y": float(getattr(t, "position_y", 0.0) or 0.0),
            "z": float(getattr(t, "position_z", 0.0) or 0.0),
        })

    out_path = Path(__file__).resolve().parent / "scene_twins_snapshot.json"
    out_path.write_text(json.dumps(landmarks, indent=2), encoding="utf-8")
    print(f"Saved scene snapshot to {out_path}")

    drones = {}
    orig_poses = {}
    for label, uid in DRONE_IDS:
        t = cw.twin(twin_id=uid)
        drones[label] = t
        # Snapshot initial coordinates from list
        match = next(x for x in landmarks if x["uuid"] == uid)
        orig_poses[label] = (match["x"], match["y"], match["z"])
        print(f"  {label} ({uid}) initial=({match['x']:.2f}, {match['y']:.2f}, {match['z']:.2f})")

    # Test 5 ticks of smooth synchronized pose updates across all 5 drones
    latencies_ms = []
    for step in range(1, 6):
        t0 = time.perf_counter()
        for idx, (label, _) in enumerate(DRONE_IDS):
            ox, oy, oz = orig_poses[label]
            # Move 2m along Y per step, alternating direction by strip
            direction = 1.0 if idx % 2 == 0 else -1.0
            nx = ox
            ny = oy + direction * step * 1.5
            nz = oz
            drones[label].edit_position(x=nx, y=ny, z=nz)
            drones[label].edit_rotation(yaw=90.0 if direction > 0 else -90.0)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms.append(dt_ms)
        print(f"  Tick {step}/5 (all 5 drones pose+yaw): {dt_ms:.1f} ms")
        if dt_ms < 500.0:
            time.sleep((500.0 - dt_ms) / 1000.0)

    # Restore original positions
    for label, _ in DRONE_IDS:
        ox, oy, oz = orig_poses[label]
        drones[label].edit_position(x=ox, y=oy, z=oz)
    print(
        f"Restored 5 drones. Mean 5-drone update latency = {statistics.mean(latencies_ms):.1f} ms "
        f"(max = {max(latencies_ms):.1f} ms)"
    )


if __name__ == "__main__":
    main()
