"""Core CycloneSwarm survey engine and 30 Hz WebSocket event broadcaster.

Drives 1-5 drones smoothly through:
  1. Rotor spool-up and eased vertical takeoff (Z: 2.2m -> 8.5m)
  2. Smooth Bezier-curved lawnmower sweeps with angular yaw slewing, forward
     pitch tilt, turn roll banking, continuous spinning rotors, and subtle
     hover undulation
  3. Dynamic fault injection & swarm strip re-tasking (PRD B7 / G7)
  4. Eased vertical landing descent (Z: 8.5m -> 2.2m) on strip completion
  5. Timeline keyframes, live relief routing, and SQLite run persistence (PRD D9, G5, G6)
"""
from __future__ import annotations

import asyncio
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from cyberwave_adapter import CYBERWAVE_DRONE_TWINS, CyberwaveAdapter
from db import save_run
from issue_library import ISSUE_SPECS
from models import (
    DroneRecord,
    DroneStatus,
    IssueRecord,
    RunStatus,
    ScenarioSnapshot,
    StripBound,
)
from planner import SENSOR_RADIUS_M, build_strips
from routing import compute_relief_routing
from scenario import SHELTERS, HiddenIssue, ScenarioMap, generate_scenario_map, is_survey_land


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _wrap_deg(deg: float) -> float:
    return ((deg + 180.0) % 360.0) - 180.0


def _smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


class CycloneSimulator:
    BASE_SPEED_MPS = 2.2
    TICK_DT = 1.0 / 30.0
    GROUND_Z = 2.2
    CRUISE_Z = 8.5
    TAKEOFF_DUR_S = 2.0
    LANDING_DUR_S = 1.8
    ROTOR_OMEGA_RAD_S = 38.0
    KEYFRAME_INTERVAL_S = 2.5

    def __init__(self, cyberwave: CyberwaveAdapter, *, persist_runs: bool = True) -> None:
        self.cyberwave = cyberwave
        self.persist_runs = persist_runs
        self.lock = asyncio.Lock()
        self.clients: set[Any] = set()
        self._run_counter = 0

        self.run_id = "run-001"
        self.seed = 42
        self.preset = "cyberwave"
        self.priority_first = True
        self.drone_count = 5
        self.speed = 1.0
        self.status = RunStatus.READY
        self.elapsed_s = 0.0
        self.started_at: str | None = None
        self.ended_at: str | None = None

        self.scenario_map: ScenarioMap = generate_scenario_map(seed=42, preset="cyberwave")
        self.strips: list[StripBound] = []
        self.drones: list[DroneRecord] = []
        self.scanned_land: set[int] = set()
        self.scanned_order: list[int] = []
        self.land_set: set[int] = set()
        self.detected_issues: list[IssueRecord] = []
        self.faulted_drones: list[str] = []
        self.timeline_frames: list[dict[str, Any]] = []
        self._last_keyframe_s = -10.0
        self._detected_ids: set[str] = set()
        self._hidden_by_id: dict[str, HiddenIssue] = {}
        self._drone_phase_t: dict[str, float] = {}
        self._drone_land_t: dict[str, float] = {}
        self._task: asyncio.Task[None] | None = None

        self.reset_scenario(seed=42, drone_count=5, preset="cyberwave", speed=1.0, broadcast_now=False)

    def reset_scenario(
        self,
        *,
        seed: int | None = None,
        drone_count: int = 3,
        preset: str = "cyberwave",
        speed: float = 1.0,
        priority_first: bool = True,
        broadcast_now: bool = True,
    ) -> dict[str, Any]:
        self._run_counter += 1
        self.run_id = f"run-{self._run_counter:03d}"
        if seed is None:
            seed = 100 + self._run_counter * 17
        self.seed = int(seed)
        self.preset = preset
        self.priority_first = bool(priority_first)
        self.drone_count = max(1, min(5, int(drone_count)))
        self.speed = float(speed) if speed in (1.0, 2.0, 4.0) else 1.0
        self.status = RunStatus.READY
        self.elapsed_s = 0.0
        self.started_at = None
        self.ended_at = None

        self.scenario_map = generate_scenario_map(seed=self.seed, preset=self.preset)
        self.land_set = set(self.scenario_map.land_cell_indices)
        self.scanned_land = set()
        self.scanned_order = []
        self.detected_issues = []
        self.faulted_drones = []
        self.timeline_frames = []
        self._last_keyframe_s = -10.0
        self._detected_ids = set()
        self._hidden_by_id = {h.id: h for h in self.scenario_map.hidden_issues}
        self._drone_phase_t = {}
        self._drone_land_t = {}

        priority_pts = [(x, y) for _, x, y in SHELTERS] if self.priority_first else None
        self.strips = build_strips(self.drone_count, is_land_fn=is_survey_land, priority_points=priority_pts)
        self.drones = []
        for idx, strip in enumerate(self.strips):
            _, _, twin_uuid = CYBERWAVE_DRONE_TWINS[idx]
            x0, y0 = strip.waypoints[0]
            yaw = 90.0 if (len(strip.waypoints) > 1 and strip.waypoints[1][1] >= y0) else -90.0
            did = f"drone-{idx + 1}"
            self._drone_phase_t[did] = 0.0
            self.drones.append(
                DroneRecord(
                    id=did,
                    name=f"Drone {idx + 1} (Strip {strip.strip})",
                    twin_uuid=twin_uuid,
                    state=DroneStatus.IDLE,
                    x=x0,
                    y=y0,
                    z=self.GROUND_Z,
                    yaw_deg=yaw,
                    pitch_deg=0.0,
                    roll_deg=0.0,
                    rotor_angle=0.0,
                    rotor_rpm=0.0,
                    speed_mps=0.0,
                    battery=100.0,
                    strip=strip.strip,
                    strip_index=idx,
                    cells_scanned=0,
                    waypoint_index=1 if len(strip.waypoints) > 1 else 0,
                    total_waypoints=len(strip.waypoints),
                )
            )

        self._record_keyframe(force=True)
        self.cyberwave.push_fleet_poses(self.drones, force_rest=True)
        payload = self.full_state_payload()
        if broadcast_now:
            self._schedule_broadcast({"event": "scenario.reset", "data": payload})
        return payload

    def start(self) -> dict[str, Any]:
        if self.status == RunStatus.COMPLETED:
            self.reset_scenario(
                seed=self.seed,
                drone_count=self.drone_count,
                preset=self.preset,
                speed=self.speed,
                priority_first=self.priority_first,
                broadcast_now=False,
            )
        takeoff_issues: list[IssueRecord] = []
        if self.status == RunStatus.READY:
            self.started_at = _utc_iso()
            for d in self.drones:
                if d.state != DroneStatus.FAILED:
                    d.state = DroneStatus.FLYING
                    self._drone_phase_t[d.id] = 0.0
            for d in self.drones:
                if d.state == DroneStatus.FLYING:
                    _, found = self._scan_around(d)
                    takeoff_issues.extend(found)
            self._record_keyframe(force=True)
        self.status = RunStatus.RUNNING
        self._ensure_loop()
        payload = self.full_state_payload()
        self._schedule_broadcast({"event": "survey.status", "data": payload})
        for iss in takeoff_issues:
            self._schedule_broadcast({"event": "issue.detected", "data": iss.model_dump()})
        return payload

    def pause(self) -> dict[str, Any]:
        if self.status == RunStatus.RUNNING:
            self.status = RunStatus.PAUSED
            self.cyberwave.push_fleet_poses(self.drones, force_rest=True)
            payload = self.full_state_payload()
            self._schedule_broadcast({"event": "survey.status", "data": payload})
            return payload
        return self.full_state_payload()

    def resume(self) -> dict[str, Any]:
        if self.status == RunStatus.PAUSED:
            self.status = RunStatus.RUNNING
            self._ensure_loop()
            payload = self.full_state_payload()
            self._schedule_broadcast({"event": "survey.status", "data": payload})
            return payload
        return self.full_state_payload()

    def set_speed(self, speed: float) -> dict[str, Any]:
        if speed in (1.0, 2.0, 4.0):
            self.speed = float(speed)
        payload = self.full_state_payload()
        self._schedule_broadcast({"event": "survey.status", "data": payload})
        return payload

    def inject_fault(self, drone_id: str) -> dict[str, Any]:
        """Simulate a mid-flight fault on one drone and re-task its strip to healthy peers."""
        target = next((d for d in self.drones if d.id == drone_id), None)
        if target is None:
            raise ValueError(f"Unknown drone: {drone_id}")
        if target.state == DroneStatus.FAILED:
            return {"reassigned_to": None, "payload": self.full_state_payload()}

        healthy = [d for d in self.drones if d.id != drone_id and d.state != DroneStatus.FAILED]
        if not healthy:
            raise ValueError("Cannot fault the last remaining healthy drone")

        target_strip = self.strips[target.strip_index]
        start_idx = max(0, min(target.waypoint_index, len(target_strip.waypoints)))
        remaining_wps = [(round(target.x, 2), round(target.y, 2))] + list(target_strip.waypoints[start_idx:])

        # Mark target failed & drop to ground pad
        target.state = DroneStatus.FAILED
        target.speed_mps = 0.0
        target.rotor_rpm = 0.0
        target.pitch_deg = 0.0
        target.roll_deg = 0.0
        target.z = self.GROUND_Z
        self._drone_land_t.pop(target.id, None)
        if target.id not in self.faulted_drones:
            self.faulted_drones.append(target.id)

        # Truncate target strip to what was already flown
        target_strip.waypoints = list(target_strip.waypoints[:start_idx]) or [tuple(target_strip.waypoints[0])]
        target.total_waypoints = len(target_strip.waypoints)

        # Pick best healthy peer (prefer already completed or lowest remaining waypoints, closest to target)
        def _score_helper(h: DroneRecord) -> tuple[int, float]:
            rem = max(0, len(self.strips[h.strip_index].waypoints) - h.waypoint_index)
            dist = math.hypot(h.x - target.x, h.y - target.y)
            return (0 if h.state == DroneStatus.COMPLETED else 1, rem * 4.0 + dist)

        helper = min(healthy, key=_score_helper)
        if remaining_wps:
            helper_strip = self.strips[helper.strip_index]
            helper_strip.waypoints.extend(remaining_wps)
            helper.total_waypoints = len(helper_strip.waypoints)
            helper.reassigned_from = target.id
            if helper.state == DroneStatus.COMPLETED or helper.id in self._drone_land_t:
                self._drone_land_t.pop(helper.id, None)
                helper.state = DroneStatus.FLYING
                self._drone_phase_t[helper.id] = self.TAKEOFF_DUR_S * 0.4
            elif helper.state == DroneStatus.IDLE and self.status == RunStatus.RUNNING:
                helper.state = DroneStatus.FLYING

        self.cyberwave.push_fleet_poses(self.drones, force_rest=True)
        payload = self.full_state_payload()
        self._schedule_broadcast({"event": "survey.status", "data": payload})
        return {"reassigned_to": helper.id, "remaining_waypoints": len(remaining_wps), "payload": payload}

    def snapshot(self) -> ScenarioSnapshot:
        total_land = len(self.land_set)
        scanned_count = len(self.scanned_land)
        pct = (scanned_count / total_land * 100.0) if total_land else 100.0
        if self.status == RunStatus.COMPLETED:
            pct = 100.0
        return ScenarioSnapshot(
            run_id=self.run_id,
            seed=self.seed,
            preset=self.preset,
            status=self.status,
            drone_count=self.drone_count,
            speed=self.speed,
            elapsed_s=round(self.elapsed_s, 2),
            coverage_pct=round(min(100.0, pct), 1),
            land_cells_total=total_land,
            land_cells_scanned=scanned_count,
            issue_count=len(self.detected_issues),
            high_priority_count=sum(1 for i in self.detected_issues if i.priority == 1),
            sensor_radius_m=SENSOR_RADIUS_M,
            world_bounds={"x_min": -50.0, "x_max": 50.0, "y_min": -40.0, "y_max": 40.0},
            grid_cols=["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"],
            grid_rows=[1, 2, 3, 4, 5, 6, 7, 8],
            drones=self.drones,
            strips=self.strips,
            issues=sorted(self.detected_issues, key=lambda x: (-x.elapsed_s, x.priority)),
            simulated=True,
            cyberwave_enabled=self.cyberwave.enabled,
            cyberwave_environment_id=self.cyberwave.environment_id,
            priority_first=self.priority_first,
            faulted_drones=list(self.faulted_drones),
        )

    def routing_summary(self):
        return compute_relief_routing(self.detected_issues)

    def full_state_payload(self) -> dict[str, Any]:
        snap = self.snapshot()
        return {
            "snapshot": snap.model_dump(),
            "map": self.scenario_map.to_static_dict(),
            "scanned_cell_indices": list(self.scanned_order),
            "routing": self.routing_summary().model_dump(),
            "timeline_frames": self.timeline_frames,
        }

    def _record_keyframe(self, *, force: bool = False) -> None:
        if not force and (self.elapsed_s - self._last_keyframe_s) < self.KEYFRAME_INTERVAL_S:
            return
        self._last_keyframe_s = self.elapsed_s
        total_land = len(self.land_set)
        pct = round(min(100.0, (len(self.scanned_land) / total_land * 100.0) if total_land else 100.0), 1)
        self.timeline_frames.append(
            {
                "elapsed_s": round(self.elapsed_s, 2),
                "coverage_pct": 100.0 if self.status == RunStatus.COMPLETED else pct,
                "scanned_count": len(self.scanned_order),
                "drones": [
                    {
                        "id": d.id,
                        "x": round(d.x, 2),
                        "y": round(d.y, 2),
                        "z": round(d.z, 2),
                        "yaw_deg": round(d.yaw_deg, 1),
                        "state": d.state.value,
                        "battery": round(d.battery, 1),
                        "rotor_rpm": round(d.rotor_rpm, 0),
                    }
                    for d in self.drones
                ],
                "issue_ids": [i.id for i in self.detected_issues],
            }
        )

    def _ensure_loop(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._run_loop())

    def _scan_around(self, drone: DroneRecord) -> tuple[list[int], list[IssueRecord]]:
        """Mark land cells inside drone's sensor circle and detect any hidden issues within radius."""
        r2 = SENSOR_RADIUS_M * SENSOR_RADIUS_M
        newly_scanned: list[int] = []
        centers = self.scenario_map.cell_centers

        nx = self.scenario_map.grid_nx
        ny = self.scenario_map.grid_ny
        cs = self.scenario_map.cell_size_m
        ix_min = max(0, int((drone.x - SENSOR_RADIUS_M - (-50.0)) / cs))
        ix_max = min(nx - 1, int((drone.x + SENSOR_RADIUS_M - (-50.0)) / cs))
        iy_min = max(0, int((drone.y - SENSOR_RADIUS_M - (-40.0)) / cs))
        iy_max = min(ny - 1, int((drone.y + SENSOR_RADIUS_M - (-40.0)) / cs))

        for iy in range(iy_min, iy_max + 1):
            row_base = iy * nx
            for ix in range(ix_min, ix_max + 1):
                idx = row_base + ix
                if idx in self.land_set and idx not in self.scanned_land:
                    cx, cy = centers[idx]
                    dx = cx - drone.x
                    dy = cy - drone.y
                    if dx * dx + dy * dy <= r2:
                        self.scanned_land.add(idx)
                        self.scanned_order.append(idx)
                        newly_scanned.append(idx)
                        drone.cells_scanned += 1

        new_issues: list[IssueRecord] = []
        for hid, h in self._hidden_by_id.items():
            if hid in self._detected_ids:
                continue
            dx = h.x - drone.x
            dy = h.y - drone.y
            if dx * dx + dy * dy <= r2:
                self._detected_ids.add(hid)
                spec = ISSUE_SPECS.get(h.type)
                rec = IssueRecord(
                    id=h.id,
                    type=h.type,
                    title=h.title,
                    cause=h.cause,
                    recommended_action=spec.recommended_action if spec else "",
                    priority=h.priority,
                    priority_label=h.priority_label,
                    x=h.x,
                    y=h.y,
                    grid_ref=h.grid_ref,
                    drone_id=drone.id,
                    detected_at=_utc_iso(),
                    elapsed_s=round(self.elapsed_s, 2),
                    confidence=h.confidence,
                    needs_verification=h.confidence < 0.78,
                    status="new",
                    landmark_name=h.landmark_name,
                    simulated=True,
                )
                self.detected_issues.append(rec)
                new_issues.append(rec)

        return newly_scanned, new_issues

    def step_tick(self, dt_sim: float) -> tuple[list[int], list[IssueRecord], bool]:
        """Advance smooth flight dynamics, rotor spin, and scanning by one dt_sim."""
        all_newly_scanned: list[int] = []
        found_events: list[IssueRecord] = []
        self.elapsed_s += dt_sim

        for drone in self.drones:
            if drone.state in (DroneStatus.IDLE, DroneStatus.COMPLETED, DroneStatus.FAILED):
                drone.speed_mps = 0.0
                drone.pitch_deg = 0.0
                drone.roll_deg = 0.0
                drone.rotor_rpm = 0.0
                continue

            t_air = self._drone_phase_t.get(drone.id, 0.0) + dt_sim
            self._drone_phase_t[drone.id] = t_air

            takeoff_u = _smoothstep(t_air / self.TAKEOFF_DUR_S)

            if drone.id in self._drone_land_t:
                lt = self._drone_land_t[drone.id] + dt_sim
                self._drone_land_t[drone.id] = lt
                land_u = _smoothstep(lt / self.LANDING_DUR_S)
                drone.z = round(self.CRUISE_Z + (self.GROUND_Z - self.CRUISE_Z) * land_u, 3)
                drone.speed_mps = 0.0
                drone.pitch_deg *= 0.8
                drone.roll_deg *= 0.8
                drone.rotor_rpm = round(5400.0 * (1.0 - land_u), 0)
                drone.rotor_angle += self.ROTOR_OMEGA_RAD_S * dt_sim * max(0.0, 1.0 - land_u)
                if lt >= self.LANDING_DUR_S:
                    drone.state = DroneStatus.COMPLETED
                    drone.z = self.GROUND_Z
                    drone.pitch_deg = 0.0
                    drone.roll_deg = 0.0
                    drone.rotor_rpm = 0.0
                continue

            drone.rotor_rpm = round(5400.0 * (0.25 + 0.75 * takeoff_u), 0)
            drone.rotor_angle += self.ROTOR_OMEGA_RAD_S * dt_sim * (0.35 + 0.65 * takeoff_u)
            bob = 0.12 * math.sin(t_air * 2.4 + drone.strip_index * 1.1) if takeoff_u >= 1.0 else 0.0
            drone.z = round(self.GROUND_Z + (self.CRUISE_Z - self.GROUND_Z) * takeoff_u + bob, 3)

            horiz_gain = _smoothstep((takeoff_u - 0.35) / 0.65)
            waypoints = self.strips[drone.strip_index].waypoints

            target_speed = self.BASE_SPEED_MPS * self.speed * horiz_gain
            remaining = target_speed * dt_sim
            prev_yaw = drone.yaw_deg

            while remaining > 1e-6 and drone.waypoint_index < len(waypoints):
                tx, ty = waypoints[drone.waypoint_index]
                dx = tx - drone.x
                dy = ty - drone.y
                dist = math.hypot(dx, dy)
                if dist <= 1e-6:
                    drone.waypoint_index += 1
                    continue

                desired_yaw = math.degrees(math.atan2(dy, dx))
                delta_yaw = _wrap_deg(desired_yaw - drone.yaw_deg)
                max_turn = 260.0 * dt_sim
                if abs(delta_yaw) <= max_turn:
                    drone.yaw_deg = round(desired_yaw, 2)
                else:
                    drone.yaw_deg = round(_wrap_deg(drone.yaw_deg + math.copysign(max_turn, delta_yaw)), 2)

                if dist <= remaining:
                    drone.x = tx
                    drone.y = ty
                    remaining -= dist
                    drone.waypoint_index += 1
                else:
                    ratio = remaining / dist
                    drone.x = round(drone.x + dx * ratio, 3)
                    drone.y = round(drone.y + dy * ratio, 3)
                    remaining = 0.0

                scanned_here, found_here = self._scan_around(drone)
                if scanned_here:
                    all_newly_scanned.extend(scanned_here)
                found_events.extend(found_here)

            drone.speed_mps = round(target_speed, 2)
            yaw_rate = _wrap_deg(drone.yaw_deg - prev_yaw) / max(dt_sim, 1e-3)
            target_pitch = -min(13.0, (target_speed / max(1.0, self.speed)) * 2.3)
            target_roll = max(-16.0, min(16.0, yaw_rate * 0.11))
            drone.pitch_deg = round(drone.pitch_deg * 0.78 + target_pitch * 0.22, 2)
            drone.roll_deg = round(drone.roll_deg * 0.75 + target_roll * 0.25, 2)
            drone.battery = round(max(12.0, drone.battery - 0.12 * dt_sim), 1)

            if drone.waypoint_index >= len(waypoints):
                scanned_end, found_end = self._scan_around(drone)
                if scanned_end:
                    all_newly_scanned.extend(scanned_end)
                found_events.extend(found_end)
                self._drone_land_t[drone.id] = 0.0

        completed_now = False
        if any(d.state == DroneStatus.COMPLETED for d in self.drones) and all(
            d.state in (DroneStatus.COMPLETED, DroneStatus.FAILED) for d in self.drones
        ):
            for idx in self.land_set - self.scanned_land:
                self.scanned_land.add(idx)
                self.scanned_order.append(idx)
                all_newly_scanned.append(idx)
            self.status = RunStatus.COMPLETED
            self.ended_at = _utc_iso()
            completed_now = True

        self._record_keyframe(force=bool(found_events) or completed_now)
        return all_newly_scanned, found_events, completed_now

    async def _run_loop(self) -> None:
        while True:
            await asyncio.sleep(self.TICK_DT)
            if self.status != RunStatus.RUNNING:
                continue

            events_to_send: list[dict[str, Any]] = []
            async with self.lock:
                if self.status != RunStatus.RUNNING:
                    continue

                dt_sim = self.TICK_DT * self.speed
                all_newly_scanned, found_events, completed_now = self.step_tick(dt_sim)
                for iss in found_events:
                    events_to_send.append({"event": "issue.detected", "data": iss.model_dump()})

                self.cyberwave.push_fleet_poses(self.drones, force_rest=completed_now)

                snap = self.snapshot()
                routing = self.routing_summary().model_dump() if (found_events or completed_now) else None
                pos_data: dict[str, Any] = {
                    "elapsed_s": snap.elapsed_s,
                    "coverage_pct": snap.coverage_pct,
                    "land_cells_scanned": snap.land_cells_scanned,
                    "land_cells_total": snap.land_cells_total,
                    "issue_count": snap.issue_count,
                    "high_priority_count": snap.high_priority_count,
                    "drones": [d.model_dump() for d in self.drones],
                    "newly_scanned_indices": all_newly_scanned,
                }
                if routing is not None:
                    pos_data["routing"] = routing

                events_to_send.insert(0, {"event": "drone.position", "data": pos_data})

                if completed_now:
                    full_payload = self.full_state_payload()
                    events_to_send.append({"event": "survey.complete", "data": full_payload})
                    if self.persist_runs:
                        try:
                            save_run(full_payload)
                        except Exception:
                            pass

            for ev in events_to_send:
                await self._broadcast(ev)

            if completed_now:
                if self.preset == "cyberwave" and self.drone_count in (3, 5) and not self.faulted_drones:
                    self._write_backup_recording()
                return

    def _write_backup_recording(self) -> None:
        payload = self.full_state_payload()
        raw = json.dumps(payload, indent=2)
        out_path = Path(__file__).resolve().parent / "backup_run.json"
        out_path.write_text(raw, encoding="utf-8")
        fe_backup = Path(__file__).resolve().parents[1] / "frontend" / "public" / "backup-run.json"
        if fe_backup.parent.exists():
            fe_backup.write_text(raw, encoding="utf-8")

    def _schedule_broadcast(self, message: dict[str, Any]) -> None:
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self._broadcast(message))
        except RuntimeError:
            pass

    async def _broadcast(self, message: dict[str, Any]) -> None:
        if not self.clients:
            return
        raw = json.dumps(message)
        stale = []
        for ws in list(self.clients):
            try:
                await ws.send_text(raw)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.clients.discard(ws)
