"""Equal-width strip splitter and smooth curved lawnmower sweep planner (PRD B1-B4).

Covers X in [-50, 50], Y in [-40, 40] matching the 100m x 80m Cyberwave Odisha
coast environment. Each active drone receives an equal-width contiguous strip
spanning the land/coastal zone [-50, 34] with curved Bezier turn fillets between
lanes so drones bank smoothly around U-turns instead of snapping abruptly.
"""
from __future__ import annotations

import math
from typing import Callable

from models import StripBound

WORLD_X_MIN = -50.0
WORLD_X_MAX = 50.0
WORLD_Y_MIN = -40.0
WORLD_Y_MAX = 40.0

# Land + coastal embankment zone runs from X=-50 to X=34; eastern X=34..50 is open Bay of Bengal water.
SURVEY_X_MIN = -50.0
SURVEY_X_MAX = 34.0
SURVEY_Y_MIN = -40.0
SURVEY_Y_MAX = 40.0

CELL_SIZE_M = 2.0
SENSOR_RADIUS_M = 3.8  # Diameter = 7.6m (smaller focused scan region per pass)
MAX_LANE_SPACING_M = 4.5  # 4.5m < 7.6m guarantees full overlap with tighter lanes

GRID_COLS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]  # 10 cols across 100m (10m each)
GRID_ROWS = [1, 2, 3, 4, 5, 6, 7, 8]  # 8 rows across 80m (10m each)


def coord_to_grid_ref(x: float, y: float) -> str:
    """Map world (x, y) in [-50..50] x [-40..40] to human grid code like C4."""
    col_idx = int((x - WORLD_X_MIN) / 10.0)
    col_idx = max(0, min(len(GRID_COLS) - 1, col_idx))
    row_idx = int((WORLD_Y_MAX - y) / 10.0)
    row_idx = max(0, min(len(GRID_ROWS) - 1, row_idx))
    return f"{GRID_COLS[col_idx]}{GRID_ROWS[row_idx]}"


def _smooth_corners(raw: list[tuple[float, float]], fillet_m: float = 2.6, arc_steps: int = 5) -> list[tuple[float, float]]:
    """Replace sharp 90-degree lane turns with quadratic Bezier arcs for smooth flight."""
    if len(raw) < 3:
        return raw

    smoothed: list[tuple[float, float]] = [raw[0]]
    for i in range(1, len(raw) - 1):
        p_prev = raw[i - 1]
        p_curr = raw[i]
        p_next = raw[i + 1]

        d1 = math.hypot(p_curr[0] - p_prev[0], p_curr[1] - p_prev[1])
        d2 = math.hypot(p_next[0] - p_curr[0], p_next[1] - p_curr[1])
        if d1 < 0.5 or d2 < 0.5:
            smoothed.append(p_curr)
            continue

        r1 = min(fillet_m, d1 * 0.4)
        r2 = min(fillet_m, d2 * 0.4)

        a = (
            p_curr[0] - (p_curr[0] - p_prev[0]) / d1 * r1,
            p_curr[1] - (p_curr[1] - p_prev[1]) / d1 * r1,
        )
        b = (
            p_curr[0] + (p_next[0] - p_curr[0]) / d2 * r2,
            p_curr[1] + (p_next[1] - p_curr[1]) / d2 * r2,
        )

        for k in range(arc_steps + 1):
            t = k / arc_steps
            u = 1.0 - t
            qx = u * u * a[0] + 2 * u * t * p_curr[0] + t * t * b[0]
            qy = u * u * a[1] + 2 * u * t * p_curr[1] + t * t * b[1]
            smoothed.append((round(qx, 2), round(qy, 2)))

    smoothed.append(raw[-1])
    return smoothed


def build_strips(
    drone_count: int,
    is_land_fn: Callable[[float, float], bool] | None = None,
    priority_points: list[tuple[float, float]] | None = None,
) -> list[StripBound]:
    """Split survey domain into N equal-width vertical strips with smooth curved lanes."""
    if not 1 <= drone_count <= 5:
        raise ValueError("drone_count must be between 1 and 5")

    total_w = SURVEY_X_MAX - SURVEY_X_MIN
    strip_w = total_w / drone_count
    strips: list[StripBound] = []

    for idx in range(drone_count):
        x0 = SURVEY_X_MIN + idx * strip_w
        x1 = SURVEY_X_MIN + (idx + 1) * strip_w
        num_lanes = max(2, math.ceil(strip_w / MAX_LANE_SPACING_M))
        dx = strip_w / num_lanes
        lane_xs = [x0 + (k + 0.5) * dx for k in range(num_lanes)]

        # Priority-first ordering (PRD B5): sweep from the side with shelters/clusters first
        going_north = (idx % 2 == 0)
        if priority_points:
            in_strip = [pt for pt in priority_points if x0 <= pt[0] <= x1]
            if in_strip:
                avg_y = sum(pt[1] for pt in in_strip) / len(in_strip)
                going_north = avg_y <= 0.0
                if abs(lane_xs[-1] - in_strip[0][0]) < abs(lane_xs[0] - in_strip[0][0]):
                    lane_xs.reverse()

        raw_waypoints: list[tuple[float, float]] = []

        for lane_x in lane_xs:
            y_low = SURVEY_Y_MIN + 2.5
            y_high = SURVEY_Y_MAX - 2.5

            if is_land_fn is not None:
                ys = [SURVEY_Y_MIN + 1.0 + j * 2.0 for j in range(40)]
                land_ys = [
                    yy for yy in ys
                    if any(
                        is_land_fn(lane_x + ox, yy)
                        for ox in (-SENSOR_RADIUS_M * 0.75, 0.0, SENSOR_RADIUS_M * 0.75)
                    )
                ]
                if land_ys:
                    y_low = max(SURVEY_Y_MIN + 2.0, min(land_ys) - 3.0)
                    y_high = min(SURVEY_Y_MAX - 2.0, max(land_ys) + 3.0)
                else:
                    y_low = -15.0
                    y_high = 15.0

            if going_north:
                raw_waypoints.append((round(lane_x, 2), round(y_low, 2)))
                raw_waypoints.append((round(lane_x, 2), round(y_high, 2)))
            else:
                raw_waypoints.append((round(lane_x, 2), round(y_high, 2)))
                raw_waypoints.append((round(lane_x, 2), round(y_low, 2)))
            going_north = not going_north

        waypoints = _smooth_corners(raw_waypoints, fillet_m=1.6, arc_steps=5)
        strip_letter = chr(ord("A") + idx)
        strips.append(
            StripBound(
                strip=strip_letter,
                drone_id=f"drone-{idx + 1}",
                x_min=round(x0, 2),
                x_max=round(x1, 2),
                y_min=SURVEY_Y_MIN,
                y_max=SURVEY_Y_MAX,
                waypoints=waypoints,
            )
        )
    return strips
