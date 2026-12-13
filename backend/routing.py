"""Dynamic post-cyclone relief corridor routing around detected blockages (PRD G6).

Computes shortest passable ground relief paths from the Staging Hub to each Odisha
Cyclone Shelter using Dijkstra over a coastal road & bridge graph. Active
bridge_damaged, road_flooded, and road_blocked issues dynamically close road edges;
dismissing an issue reopens the edge immediately.
"""
from __future__ import annotations

import heapq
import math
from typing import Any

from models import IssueRecord, RoutingSummary, ShelterRouteInfo
from planner import coord_to_grid_ref
from scenario import SHELTERS

BLOCKING_TYPES = {"bridge_damaged", "road_flooded", "road_blocked"}
BLOCK_RADIUS_M = 4.2
STAGING_HUB: tuple[float, float] = (-43.0, -33.0)

# Coastal road & bridge network nodes (aligned with scenario.py geometry)
_NODES: dict[str, tuple[float, float]] = {
    "hub": (-43.0, -33.0),
    "sw_gate": (-30.5, -28.5),
    "shelter_2": (-34.0, -23.0),
    "west_island": (-38.0, 0.5),
    "west_hamlet": (-29.4, -6.5),
    "shelter_4": (-18.0, -10.5),
    "west_bridge": (-15.1, -2.5),
    "shelter_3": (-16.0, 15.0),
    "nw_approach": (-23.8, 19.5),
    "shelter_1": (-31.0, 26.0),
    "south_hwy": (-10.8, -34.0),
    "mid_hwy_s": (-9.8, -25.5),
    "mid_hwy_c": (-2.9, -15.0),
    "river_approach": (-5.2, 1.2),
    "main_bridge": (4.65, 5.62),
    "north_hwy": (4.13, 16.5),
}

_EDGES: list[tuple[str, str, str, float]] = [
    ("hub", "shelter_2", "SW Staging Spur", 1.0),
    ("hub", "sw_gate", "South Feeder Road", 1.0),
    ("sw_gate", "shelter_2", "Shelter 2 Approach", 1.0),
    ("sw_gate", "south_hwy", "South Coastal Link", 1.0),
    ("shelter_2", "west_island", "West Bund Bypass (Unpaved)", 1.55),
    ("west_island", "shelter_1", "North-West Bund Bypass (Unpaved)", 1.55),
    ("shelter_2", "west_hamlet", "West Lagoon Track", 1.0),
    ("west_hamlet", "shelter_4", "Village Link Road", 1.0),
    ("west_hamlet", "west_bridge", "West Creek Approach", 1.0),
    ("shelter_4", "west_bridge", "Shelter 4 Bridge Ramp", 1.0),
    ("shelter_4", "mid_hwy_s", "South Village Connector", 1.0),
    ("shelter_4", "mid_hwy_c", "Central Connector", 1.0),
    ("west_bridge", "shelter_3", "West Creek Arch Bridge", 1.0),
    ("shelter_3", "nw_approach", "West Shelter Corridor", 1.0),
    ("nw_approach", "shelter_1", "Shelter 1 Main Approach", 1.0),
    ("shelter_3", "north_hwy", "North Highway Spur", 1.0),
    ("south_hwy", "mid_hwy_s", "Coastal Hwy South", 1.0),
    ("mid_hwy_s", "mid_hwy_c", "Coastal Hwy Lower", 1.0),
    ("mid_hwy_c", "river_approach", "Coastal Hwy River Approach", 1.0),
    ("river_approach", "main_bridge", "Main River Arch Bridge", 1.0),
    ("main_bridge", "north_hwy", "Coastal Hwy North", 1.0),
]

_SHELTER_NODE_MAP = {
    "Odisha Cyclone Shelter 1": "shelter_1",
    "Odisha Cyclone Shelter 2": "shelter_2",
    "Odisha Cyclone Shelter 3": "shelter_3",
    "Odisha Cyclone Shelter 4": "shelter_4",
}


def _point_to_segment_dist(
    px: float,
    py: float,
    ax: float,
    ay: float,
    bx: float,
    by: float,
) -> float:
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    seg_len2 = vx * vx + vy * vy
    if seg_len2 <= 1e-9:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / seg_len2))
    proj_x = ax + t * vx
    proj_y = ay + t * vy
    return math.hypot(px - proj_x, py - proj_y)


def _edge_length(u: str, v: str) -> float:
    ax, ay = _NODES[u]
    bx, by = _NODES[v]
    return math.hypot(bx - ax, by - ay)


def _dijkstra(adj: dict[str, list[tuple[str, float]]], start: str, goal: str) -> tuple[float | None, list[str]]:
    dist: dict[str, float] = {start: 0.0}
    prev: dict[str, str] = {}
    pq: list[tuple[float, str]] = [(0.0, start)]
    while pq:
        d, u = heapq.heappop(pq)
        if u == goal:
            path = []
            cur: str | None = goal
            while cur is not None:
                path.append(cur)
                cur = prev.get(cur)
            path.reverse()
            return d, path
        if d > dist.get(u, float("inf")):
            continue
        for nxt, w in adj.get(u, []):
            nd = d + w
            if nd < dist.get(nxt, float("inf")):
                dist[nxt] = nd
                prev[nxt] = u
                heapq.heappush(pq, (nd, nxt))
    return None, []


def compute_relief_routing(issues: list[IssueRecord]) -> RoutingSummary:
    """Compute live Dijkstra relief routes avoiding active blocking hazards."""
    active_blockers = [
        iss for iss in issues
        if iss.status != "dismissed" and iss.type in BLOCKING_TYPES
    ]

    baseline_adj: dict[str, list[tuple[str, float]]] = {n: [] for n in _NODES}
    live_adj: dict[str, list[tuple[str, float]]] = {n: [] for n in _NODES}
    blocked_corridors: list[dict[str, Any]] = []

    for u, v, road_name, mult in _EDGES:
        w = _edge_length(u, v) * mult
        baseline_adj[u].append((v, w))
        baseline_adj[v].append((u, w))

        ax, ay = _NODES[u]
        bx, by = _NODES[v]
        hits: list[IssueRecord] = []
        for iss in active_blockers:
            if _point_to_segment_dist(iss.x, iss.y, ax, ay, bx, by) <= BLOCK_RADIUS_M:
                hits.append(iss)

        if hits:
            blocked_corridors.append(
                {
                    "road": road_name,
                    "from": [ax, ay],
                    "to": [bx, by],
                    "hazards": [f"{h.title} ({h.grid_ref})" for h in hits],
                }
            )
        else:
            live_adj[u].append((v, w))
            live_adj[v].append((u, w))

    shelter_routes: list[ShelterRouteInfo] = []
    clear_count = 0
    detour_count = 0
    isolated_count = 0

    for sh_name, sx, sy in SHELTERS:
        goal_node = _SHELTER_NODE_MAP[sh_name]
        base_dist, base_nodes = _dijkstra(baseline_adj, "hub", goal_node)
        live_dist, live_nodes = _dijkstra(live_adj, "hub", goal_node)

        # Find hazards that intersected the baseline ideal route
        base_edges = set(zip(base_nodes, base_nodes[1:])) | set(zip(base_nodes[1:], base_nodes))
        blocking_hazards: list[str] = []
        for u, v, _, _ in _EDGES:
            if (u, v) in base_edges or (v, u) in base_edges:
                ax, ay = _NODES[u]
                bx, by = _NODES[v]
                for iss in active_blockers:
                    if _point_to_segment_dist(iss.x, iss.y, ax, ay, bx, by) <= BLOCK_RADIUS_M:
                        label = f"{iss.title} at {iss.grid_ref}"
                        if label not in blocking_hazards:
                            blocking_hazards.append(label)

        if live_dist is None:
            status = "ISOLATED"
            isolated_count += 1
            path_pts: list[tuple[float, float]] = []
            note = (
                f"Road access cut off by {', '.join(blocking_hazards)}. Dispatch boat or airlift."
                if blocking_hazards
                else "No passable corridor available."
            )
        elif blocking_hazards or (base_dist is not None and live_dist > base_dist * 1.04):
            status = "DETOUR"
            detour_count += 1
            path_pts = [_NODES[n] for n in live_nodes]
            extra_m = round(live_dist - (base_dist or live_dist), 1)
            note = (
                f"Primary route blocked ({', '.join(blocking_hazards)}); "
                f"rerouted via bypass (+{max(0.0, extra_m):.0f}m)."
            )
        else:
            status = "CLEAR"
            clear_count += 1
            path_pts = [_NODES[n] for n in live_nodes]
            note = "Primary relief corridor open."

        shelter_routes.append(
            ShelterRouteInfo(
                shelter_name=sh_name,
                shelter_x=sx,
                shelter_y=sy,
                grid_ref=coord_to_grid_ref(sx, sy),
                status=status,
                distance_m=round(live_dist, 1) if live_dist is not None else None,
                path=path_pts,
                blocking_hazards=blocking_hazards,
                note=note,
            )
        )

    return RoutingSummary(
        staging_hub=STAGING_HUB,
        total_shelters=len(SHELTERS),
        clear_count=clear_count,
        detour_count=detour_count,
        isolated_count=isolated_count,
        blocked_corridors=blocked_corridors,
        shelter_routes=shelter_routes,
    )
