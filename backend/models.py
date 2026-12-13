"""Data models for CycloneSwarm simulation, telemetry, routing, and briefings."""
from __future__ import annotations

from enum import Enum
from typing import Any, Optional
from pydantic import BaseModel, Field


class PriorityLevel(int, Enum):
    HIGH = 1
    MEDIUM = 2
    LOW = 3


class DroneStatus(str, Enum):
    IDLE = "idle"
    FLYING = "flying"
    RETURNING = "returning"
    FAILED = "failed"
    COMPLETED = "completed"


class RunStatus(str, Enum):
    READY = "ready"
    RUNNING = "running"
    PAUSED = "paused"
    COMPLETED = "completed"


class IssueRecord(BaseModel):
    id: str
    type: str
    title: str
    cause: str
    recommended_action: str = ""
    priority: int = Field(ge=1, le=3)
    priority_label: str  # HIGH | MEDIUM | LOW (never color alone)
    x: float
    y: float
    grid_ref: str
    drone_id: str
    detected_at: str
    elapsed_s: float
    confidence: float = Field(ge=0.0, le=1.0)
    needs_verification: bool = False
    status: str = "new"  # new | verified | dismissed
    landmark_name: Optional[str] = None
    simulated: bool = True


class DroneRecord(BaseModel):
    id: str
    name: str
    twin_uuid: str
    state: DroneStatus = DroneStatus.IDLE
    x: float
    y: float
    z: float = 2.2
    yaw_deg: float = 90.0
    pitch_deg: float = 0.0
    roll_deg: float = 0.0
    rotor_angle: float = 0.0
    rotor_rpm: float = 0.0
    speed_mps: float = 0.0
    battery: float = 100.0
    strip: str
    strip_index: int
    cells_scanned: int = 0
    waypoint_index: int = 0
    total_waypoints: int = 0
    reassigned_from: Optional[str] = None


class StripBound(BaseModel):
    strip: str
    drone_id: str
    x_min: float
    x_max: float
    y_min: float
    y_max: float
    waypoints: list[tuple[float, float]]


class ShelterRouteInfo(BaseModel):
    shelter_name: str
    shelter_x: float
    shelter_y: float
    grid_ref: str
    status: str  # CLEAR | DETOUR | ISOLATED
    distance_m: Optional[float] = None
    path: list[tuple[float, float]] = Field(default_factory=list)
    blocking_hazards: list[str] = Field(default_factory=list)
    note: str = ""


class RoutingSummary(BaseModel):
    staging_hub: tuple[float, float]
    total_shelters: int
    clear_count: int
    detour_count: int
    isolated_count: int
    blocked_corridors: list[dict[str, Any]] = Field(default_factory=list)
    shelter_routes: list[ShelterRouteInfo] = Field(default_factory=list)


class TimelineKeyframe(BaseModel):
    elapsed_s: float
    coverage_pct: float
    scanned_count: int
    drones: list[dict[str, Any]]
    issue_ids: list[str]


class ScenarioCreateRequest(BaseModel):
    seed: Optional[int] = None
    drone_count: int = Field(default=3, ge=1, le=5)
    speed: float = Field(default=1.0)
    preset: str = Field(default="cyberwave")
    priority_first: bool = Field(default=True)


class SurveyControlRequest(BaseModel):
    speed: Optional[float] = None


class AiConfigRequest(BaseModel):
    preferred_provider: Optional[str] = None
    prune_api_key: Optional[str] = None
    prune_model: Optional[str] = None
    llm_api_key: Optional[str] = None
    clear_session_keys: bool = False


class AiAskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=600)
    lang: str = Field(default="en")


class ScenarioSnapshot(BaseModel):
    run_id: str
    seed: int
    preset: str
    status: RunStatus
    drone_count: int
    speed: float
    elapsed_s: float
    coverage_pct: float
    land_cells_total: int
    land_cells_scanned: int
    issue_count: int
    high_priority_count: int
    sensor_radius_m: float
    world_bounds: dict[str, float]
    grid_cols: list[str]
    grid_rows: list[int]
    drones: list[DroneRecord]
    strips: list[StripBound]
    issues: list[IssueRecord]
    simulated: bool = True
    cyberwave_enabled: bool = False
    cyberwave_environment_id: str = ""
    priority_first: bool = True
    faulted_drones: list[str] = Field(default_factory=list)
