"""Isolated Cyberwave twin mirror adapter (PRD Section 9 & 10).

Cyberwave is a mirror of the fleet, not its brain:
- Uses `playground` runtime mode (kinematic 3D simulation without MuJoCo blocks).
- Streams 30 Hz live drone positions, full 3D pitch/roll/yaw banking quaternions,
  and continuous spinning propeller joint states (`prop_fl_joint`, `prop_fr_joint`,
  `prop_rl_joint`, `prop_rr_joint`) over Cyberwave MQTT (`mqtt.cyberwave.com:8883`).
- Flushes durable REST state checkpoints on a background thread pool so headless
  previews and reloads remain synced.
"""
from __future__ import annotations

import logging
import math
import os
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Iterable

from dotenv import load_dotenv

from models import DroneRecord, DroneStatus

logger = logging.getLogger("cycloneswarm.cyberwave")

CYBERWAVE_ENV_ID = "e5a14e25-75af-4c2c-9d16-1a20c0da1007"
CYBERWAVE_DRONE_TWINS: list[tuple[str, str, str]] = [
    ("drone-1", "CycloneSwarm Drone 1 (Strip A)", "4a67537b-c6eb-4336-b5e1-8499835d9ee8"),
    ("drone-2", "CycloneSwarm Drone 2 (Strip B)", "ea1f1779-3166-4479-9e64-689545a3ac12"),
    ("drone-3", "CycloneSwarm Drone 3 (Strip C)", "fab4a865-367d-44cf-8461-fce3b2cbef00"),
    ("drone-4", "CycloneSwarm Drone 4 (Strip D)", "a263762b-db93-453f-8104-2c5c76c13b7f"),
    ("drone-5", "CycloneSwarm Drone 5 (Strip E)", "3c5edc5f-9d33-4214-a17c-9bb123e2373f"),
]

PARKED_POSITIONS: list[tuple[float, float, float]] = [
    (-43.0, -33.0, 2.2),
    (-40.5, -33.0, 2.2),
    (-38.0, -33.0, 2.2),
    (-35.5, -33.0, 2.2),
    (-33.0, -33.0, 2.2),
]


class CyberwaveAdapter:
    def __init__(self) -> None:
        load_dotenv(Path(__file__).resolve().parents[1] / ".env")
        self.api_key = os.getenv("CYBERWAVE_API_KEY", "").strip()
        self.environment_id = os.getenv("CYBERWAVE_ENVIRONMENT_ID", CYBERWAVE_ENV_ID).strip()
        self.client = None
        self.enabled = False
        self.mqtt_ready = False
        self._executor = ThreadPoolExecutor(max_workers=5, thread_name_prefix="cw-sync")
        self._last_rest_flush = 0.0
        self._last_mqtt_push = 0.0

    def connect(self) -> bool:
        if not self.api_key:
            logger.info("CYBERWAVE_API_KEY not set; running local simulation without Cyberwave mirror.")
            return False
        try:
            from cyberwave import Cyberwave

            self.client = Cyberwave(api_key=self.api_key, environment_id=self.environment_id)
            self.client.affect("playground")
            self.enabled = True
            try:
                self.client.mqtt.connect()
                self.mqtt_ready = bool(self.client.mqtt.connected)
            except Exception as exc:
                logger.warning("Cyberwave MQTT unavailable (%s); falling back to REST checkpoints.", exc)
                self.mqtt_ready = False
            logger.info("Cyberwave adapter ready (env=%s, mqtt=%s)", self.environment_id, self.mqtt_ready)
            return True
        except Exception as exc:
            logger.warning("Cyberwave adapter disabled: %s", exc)
            self.enabled = False
            self.client = None
            return False

    def disconnect(self) -> None:
        try:
            if self.client and self.mqtt_ready:
                self.client.mqtt.disconnect()
        except Exception:
            pass
        self._executor.shutdown(wait=False)

    @staticmethod
    def _euler_to_quat(roll_deg: float, pitch_deg: float, yaw_deg: float) -> dict[str, float]:
        r = math.radians(roll_deg) * 0.5
        p = math.radians(pitch_deg) * 0.5
        y = math.radians(yaw_deg) * 0.5
        sr, cr = math.sin(r), math.cos(r)
        sp, cp = math.sin(p), math.cos(p)
        sy, cy = math.sin(y), math.cos(y)
        return {
            "x": sr * cp * cy - cr * sp * sy,
            "y": cr * sp * cy + sr * cp * sy,
            "z": cr * cp * sy - sr * sp * cy,
            "w": cr * cp * cy + sr * sp * sy,
        }

    @staticmethod
    def _wrap_angle(rad: float) -> float:
        return ((rad + math.pi) % (2.0 * math.pi)) - math.pi

    def push_fleet_poses(
        self,
        active_drones: Iterable[DroneRecord],
        *,
        force_rest: bool = False,
    ) -> None:
        """Stream smooth 30 Hz positions, banking attitude, and rotor spins to Cyberwave."""
        if not self.enabled or self.client is None:
            return

        now = time.monotonic()
        active_by_uuid = {d.twin_uuid: d for d in active_drones}

        targets: list[tuple[str, float, float, float, float, float, float, float, bool]] = []
        for idx, (_, _, twin_uuid) in enumerate(CYBERWAVE_DRONE_TWINS):
            if twin_uuid in active_by_uuid:
                d = active_by_uuid[twin_uuid]
                spinning = d.state == DroneStatus.FLYING or d.rotor_rpm > 50.0
                targets.append(
                    (
                        twin_uuid,
                        d.x,
                        d.y,
                        d.z,
                        d.roll_deg,
                        d.pitch_deg,
                        d.yaw_deg,
                        d.rotor_angle,
                        spinning,
                    )
                )
            else:
                px, py, pz = PARKED_POSITIONS[idx]
                targets.append((twin_uuid, px, py, pz, 0.0, 0.0, 90.0, 0.0, False))

        # 30 Hz non-blocking MQTT stream: position + banking attitude + rotating blades
        if self.mqtt_ready and (force_rest or (now - self._last_mqtt_push) >= 0.030):
            self._last_mqtt_push = now
            for uid, x, y, z, roll, pitch, yaw, rotor_a, spinning in targets:
                try:
                    self.client.mqtt.update_twin_position(
                        uid, {"x": round(x, 4), "y": round(y, 4), "z": round(z, 4)}
                    )
                    self.client.mqtt.update_twin_rotation(uid, self._euler_to_quat(roll, pitch, yaw))
                    if spinning or force_rest:
                        a = self._wrap_angle(rotor_a)
                        self.client.mqtt.update_joints_state(
                            uid,
                            {
                                "prop_fl_joint": a,
                                "prop_fr_joint": -a,
                                "prop_rl_joint": a,
                                "prop_rr_joint": -a,
                            },
                            source_type="sim",
                        )
                except Exception as exc:
                    logger.debug("MQTT pose update failed for %s: %s", uid, exc)

        # Periodic durable REST flush so page reloads & previews stay synced
        if force_rest or (now - self._last_rest_flush) >= 2.0:
            self._last_rest_flush = now
            for uid, x, y, z, roll, pitch, yaw, _, _ in targets:
                q = self._euler_to_quat(roll, pitch, yaw)
                payload = {
                    "position_x": round(x, 3),
                    "position_y": round(y, 3),
                    "position_z": round(z, 3),
                    "rotation_x": q["x"],
                    "rotation_y": q["y"],
                    "rotation_z": q["z"],
                    "rotation_w": q["w"],
                }
                self._executor.submit(self._safe_rest_update, uid, payload)

    def _safe_rest_update(self, twin_uuid: str, payload: dict[str, float]) -> None:
        if self.client is None:
            return
        try:
            self.client.twins.update_state(twin_uuid, payload)
        except Exception as exc:
            logger.debug("REST twin update failed for %s: %s", twin_uuid, exc)
