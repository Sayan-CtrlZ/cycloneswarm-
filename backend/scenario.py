"""Deterministic post-cyclone Odisha coastal scenario generator (PRD A1-A2, FR-1).

Aligned 1-to-1 with the finalized 100m x 80m Cyberwave digital twin environment:
  - Coastline curve: coast_x_100(y)
  - River channel: river_y_100(x)
  - Coastal highway spline: highway_pt(t)
  - Elevated islands, shelters, bridges, power poles, villages, roadblocks
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Any

from issue_library import ISSUE_SPECS
from planner import (
    CELL_SIZE_M,
    SURVEY_X_MAX,
    SURVEY_X_MIN,
    WORLD_X_MAX,
    WORLD_X_MIN,
    WORLD_Y_MAX,
    WORLD_Y_MIN,
    coord_to_grid_ref,
)

WATER_Z = 0.85

ISLANDS: list[tuple[float, float, float, float, float]] = [
    (-31.0, 24.0, 17.5, 14.5, 1.55),
    (-34.0, -23.0, 17.5, 14.5, 1.55),
    (-12.5, 22.0, 14.5, 12.5, 1.45),
    (-14.5, -18.5, 14.5, 12.0, 1.40),
    (8.0, 26.0, 11.5, 11.0, 1.35),
    (5.5, -26.5, 11.5, 11.5, 1.45),
    (-38.0, 0.5, 12.5, 10.5, 1.65),
    (-36.0, 11.5, 11.0, 9.0, 1.25),
]

SHELTERS: list[tuple[str, float, float]] = [
    ("Odisha Cyclone Shelter 1", -31.0, 26.0),
    ("Odisha Cyclone Shelter 2", -34.0, -23.0),
    ("Odisha Cyclone Shelter 3", -16.0, 15.0),
    ("Odisha Cyclone Shelter 4", -18.0, -10.5),
]


def coast_x_100(y: float) -> float:
    return 22.0 + 7.2 * math.sin(y * 0.07) + 2.4 * math.cos(y * 0.13)


def river_y_100(x: float) -> float:
    return 3.0 + 6.5 * math.sin(x * 0.08)


def highway_pt(t: float) -> tuple[float, float]:
    y = -37.5 + 75.0 * t
    x = -6.0 + 13.0 * math.sin(t * math.pi * 1.15 - 0.55) - 5.0 * (1.0 - t)
    return x, y


def flood_terrain_z(x: float, y: float) -> float:
    cx = coast_x_100(y)
    if x > cx:
        return max(0.0, 0.25 - (x - cx) * 0.02)

    ry = river_y_100(x)
    river_dist = abs(y - ry)
    z = 0.42
    for ix, iy, rx, ry_rad, peak in ISLANDS:
        norm = ((x - ix) / rx) ** 2 + ((y - iy) / ry_rad) ** 2
        if norm < 1.35:
            z = max(z, 0.38 + peak * math.exp(-norm * 1.85))

    if cx - x < 11.0:
        shelf = max(0.0, (cx - x) / 11.0)
        z = min(z, 0.15 + 0.50 * shelf)

    if river_dist < 5.6:
        z = min(z, 0.20 + (river_dist / 5.6) * 0.25)

    return round(z, 3)


def is_open_sea(x: float, y: float) -> bool:
    """Sea east of coastline curve (never shaded as unscanned unknown ground)."""
    return x > coast_x_100(y) + 2.0


def is_survey_land(x: float, y: float) -> bool:
    """True for all coastal/inland ground & flood basin inside survey boundary."""
    return (SURVEY_X_MIN <= x <= SURVEY_X_MAX) and not is_open_sea(x, y)


@dataclass
class HiddenIssue:
    id: str
    type: str
    title: str
    cause: str
    priority: int
    priority_label: str
    x: float
    y: float
    grid_ref: str
    confidence: float
    landmark_name: str


@dataclass
class ScenarioMap:
    seed: int
    preset: str
    grid_nx: int
    grid_ny: int
    cell_size_m: float
    land_cell_indices: list[int]
    sea_cell_indices: list[int]
    cell_centers: list[tuple[float, float]]
    coast_polyline: list[tuple[float, float]]
    river_polyline: list[tuple[float, float]]
    highway_polyline: list[tuple[float, float]]
    islands: list[dict[str, float]]
    shelters: list[dict[str, Any]]
    bridges: list[dict[str, Any]]
    hidden_issues: list[HiddenIssue]

    def to_static_dict(self) -> dict[str, Any]:
        return {
            "seed": self.seed,
            "preset": self.preset,
            "grid_nx": self.grid_nx,
            "grid_ny": self.grid_ny,
            "cell_size_m": self.cell_size_m,
            "land_cell_indices": self.land_cell_indices,
            "sea_cell_indices": self.sea_cell_indices,
            "coast_polyline": self.coast_polyline,
            "river_polyline": self.river_polyline,
            "highway_polyline": self.highway_polyline,
            "islands": self.islands,
            "shelters": self.shelters,
            "bridges": self.bridges,
        }


# Exact Cyberwave 3D hazards matching finalized environment e5a14e25-75af-4c2c-9d16-1a20c0da1007
_CYBERWAVE_EXACT_HAZARDS: list[tuple[str, float, float, int, float, str]] = [
    ("bridge_damaged", 4.65, 5.62, 0, 0.96, "Main River Arch Bridge (Broken Pieces)"),
    ("power_line_down", -3.20, 12.50, 0, 0.94, "Power Line Hazard 3"),
    ("power_line_down", 8.50, -18.00, 1, 0.91, "Power Line Hazard 5"),
    ("embankment_breach", 18.50, 14.00, 1, 0.93, "Coastal Embankment North Breach"),
    ("embankment_breach", 19.20, -21.00, 0, 0.92, "Coastal Embankment South Breach"),
    ("road_flooded", -5.20, 1.20, 1, 0.95, "Flooded River Approach Highway"),
    ("road_flooded", -10.80, -34.00, 0, 0.89, "South Highway Surge Flooding"),
    ("road_blocked", -9.84, -25.50, 0, 0.88, "Fallen Palm Roadblock 1"),
    ("road_blocked", -2.88, -15.00, 1, 0.87, "Fallen Palm Roadblock 2"),
    ("road_blocked", 4.13, 16.50, 2, 0.90, "Fallen Palm Roadblock 3"),
    ("road_blocked", -23.82, 19.46, 1, 0.72, "Fallen Banyan Tree 1 (Low visibility)"),
    ("houses_damaged", -29.42, -6.50, 1, 0.86, "Coastal Village Cluster 2"),
    ("houses_damaged", -4.50, -5.80, 0, 0.91, "Coastal Village Cluster 5"),
    ("houses_damaged", 11.00, -14.50, 1, 0.85, "Coastal Village Cluster 6"),
]

# Candidate synthetic coastal/inland pools for arbitrary user seeds (10-14 deterministic issues)
_SYNTHETIC_CANDIDATE_POOLS: dict[str, list[tuple[float, float, str]]] = {
    "bridge_damaged": [
        (4.65, 5.62, "Main River Arch Bridge"),
        (-15.10, -2.50, "West Creek Arch Bridge"),
    ],
    "power_line_down": [
        (-3.20, 12.50, "North Highway Feeder Pole"),
        (8.50, -18.00, "South Coast Transformer Pole"),
        (-21.50, 14.20, "West Village Spur Line"),
        (-28.00, -12.00, "South-West Shelter Line"),
    ],
    "embankment_breach": [
        (18.50, 14.00, "North Sea Wall Section"),
        (19.20, -21.00, "South Sea Wall Section"),
        (14.50, 2.00, "Estuary Mouth Embankment"),
    ],
    "road_flooded": [
        (-5.20, 1.20, "River Crossing Approach"),
        (-10.80, -34.00, "South Highway Low Bend"),
        (2.40, 24.50, "North Highway Culvert"),
    ],
    "road_blocked": [
        (-9.84, -25.50, "Highway Marker South-1"),
        (-2.88, -15.00, "Highway Marker South-2"),
        (4.13, 16.50, "Highway Marker North-1"),
        (-23.82, 19.46, "West Shelter Approach"),
        (-3.28, 15.98, "Banyan Crossing Lane"),
        (5.50, -22.50, "South Island Track"),
    ],
    "houses_damaged": [
        (-29.42, -6.50, "West Lagoon Hamlet"),
        (-4.50, -5.80, "Central River Cluster"),
        (11.00, -14.50, "East Fishing Hamlet"),
        (-23.00, 6.20, "North-West Hamlet"),
        (-12.50, 22.00, "North Ridge Settlement"),
    ],
}


def generate_scenario_map(seed: int = 42, preset: str = "cyberwave") -> ScenarioMap:
    """Create the deterministic coastal map and its 10-14 hidden issues from seed."""
    rng = random.Random(seed)
    grid_nx = int((WORLD_X_MAX - WORLD_X_MIN) / CELL_SIZE_M)  # 50
    grid_ny = int((WORLD_Y_MAX - WORLD_Y_MIN) / CELL_SIZE_M)  # 40

    land_indices: list[int] = []
    sea_indices: list[int] = []
    centers: list[tuple[float, float]] = []

    for iy in range(grid_ny):
        cy = WORLD_Y_MIN + (iy + 0.5) * CELL_SIZE_M
        for ix in range(grid_nx):
            cx = WORLD_X_MIN + (ix + 0.5) * CELL_SIZE_M
            idx = iy * grid_nx + ix
            centers.append((cx, cy))
            if is_survey_land(cx, cy):
                land_indices.append(idx)
            else:
                sea_indices.append(idx)

    coast_poly = [(round(coast_x_100(y), 2), float(y)) for y in range(-40, 41, 2)]
    river_poly = [(float(x), round(river_y_100(x), 2)) for x in range(-50, 32, 2)]
    highway_poly = [(round(x, 2), round(y, 2)) for i in range(41) for x, y in [highway_pt(i / 40.0)]]

    islands_data = [
        {"x": ix, "y": iy, "rx": rx, "ry": ry, "peak": peak}
        for ix, iy, rx, ry, peak in ISLANDS
    ]
    shelters_data = [{"name": n, "x": x, "y": y} for n, x, y in SHELTERS]
    bridges_data = [
        {"name": "Main River Arch Bridge", "x": 4.65, "y": 5.62, "status": "broken"},
        {"name": "West Creek Arch Bridge", "x": -15.10, "y": -2.50, "status": "intact"},
    ]

    hidden: list[HiddenIssue] = []
    if preset == "cyberwave" and seed == 42:
        for i, (itype, x, y, cause_idx, conf, label) in enumerate(_CYBERWAVE_EXACT_HAZARDS, start=1):
            spec = ISSUE_SPECS[itype]
            cause = spec.causes[cause_idx % len(spec.causes)]
            hidden.append(
                HiddenIssue(
                    id=f"iss-{seed}-{i:02d}",
                    type=spec.type,
                    title=spec.title,
                    cause=cause,
                    priority=spec.priority,
                    priority_label=spec.priority_label,
                    x=x,
                    y=y,
                    grid_ref=coord_to_grid_ref(x, y),
                    confidence=conf,
                    landmark_name=label,
                )
            )
    else:
        # Generate 10 to 14 deterministic issues covering all 6 issue types
        target_count = rng.randint(10, 14)
        guaranteed_types = [
            "bridge_damaged",
            "power_line_down",
            "road_flooded",
            "embankment_breach",
            "road_blocked",
            "houses_damaged",
        ]
        chosen_entries: list[tuple[str, float, float, str]] = []
        used_coords: set[tuple[float, float]] = set()

        for itype in guaranteed_types:
            pool = list(_SYNTHETIC_CANDIDATE_POOLS[itype])
            rng.shuffle(pool)
            x, y, label = pool[0]
            used_coords.add((x, y))
            chosen_entries.append((itype, x, y, label))

        all_extra: list[tuple[str, float, float, str]] = [
            (itype, x, y, label)
            for itype, pts in _SYNTHETIC_CANDIDATE_POOLS.items()
            for x, y, label in pts
            if (x, y) not in used_coords
        ]
        rng.shuffle(all_extra)
        for item in all_extra:
            if len(chosen_entries) >= target_count:
                break
            chosen_entries.append(item)

        for i, (itype, x, y, label) in enumerate(chosen_entries, start=1):
            spec = ISSUE_SPECS[itype]
            jitter_x = round(x + rng.uniform(-1.2, 1.2), 2)
            jitter_y = round(y + rng.uniform(-1.2, 1.2), 2)
            jitter_x = max(SURVEY_X_MIN + 2.0, min(SURVEY_X_MAX - 2.0, jitter_x))
            jitter_y = max(WORLD_Y_MIN + 2.0, min(WORLD_Y_MAX - 2.0, jitter_y))
            cause = rng.choice(spec.causes)
            conf = round(rng.uniform(0.71, 0.97), 2)
            hidden.append(
                HiddenIssue(
                    id=f"iss-{seed}-{i:02d}",
                    type=spec.type,
                    title=spec.title,
                    cause=cause,
                    priority=spec.priority,
                    priority_label=spec.priority_label,
                    x=jitter_x,
                    y=jitter_y,
                    grid_ref=coord_to_grid_ref(jitter_x, jitter_y),
                    confidence=conf,
                    landmark_name=label,
                )
            )

    return ScenarioMap(
        seed=seed,
        preset=preset,
        grid_nx=grid_nx,
        grid_ny=grid_ny,
        cell_size_m=CELL_SIZE_M,
        land_cell_indices=land_indices,
        sea_cell_indices=sea_indices,
        cell_centers=centers,
        coast_polyline=coast_poly,
        river_polyline=river_poly,
        highway_polyline=highway_poly,
        islands=islands_data,
        shelters=shelters_data,
        bridges=bridges_data,
        hidden_issues=hidden,
    )
