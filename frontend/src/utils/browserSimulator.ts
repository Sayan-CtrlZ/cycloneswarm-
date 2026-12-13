import type {
  DroneRecord,
  FullStatePayload,
  IssueRecord,
  RoutingSummary,
  RunsListResponse,
  SavedRunSummary,
  ScenarioMapData,
  ScenarioSnapshot,
  ShelterRouteInfo,
  StripBound,
  TimelineKeyframe,
} from "@/types/cyclone";

const WORLD_X_MIN = -50;
const WORLD_X_MAX = 50;
const WORLD_Y_MIN = -40;
const WORLD_Y_MAX = 40;
const SURVEY_X_MIN = -50;
const SURVEY_X_MAX = 34;
const SURVEY_Y_MIN = -40;
const SURVEY_Y_MAX = 40;
const CELL_SIZE_M = 2.0;
const SENSOR_RADIUS_M = 3.8;
const MAX_LANE_SPACING_M = 4.5;
const GRID_COLS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
const GRID_ROWS = [1, 2, 3, 4, 5, 6, 7, 8];

const ISLANDS = [
  { x: -31.0, y: 24.0, rx: 17.5, ry: 14.5, peak: 1.55 },
  { x: -34.0, y: -23.0, rx: 17.5, ry: 14.5, peak: 1.55 },
  { x: -12.5, y: 22.0, rx: 14.5, ry: 12.5, peak: 1.45 },
  { x: -14.5, y: -18.5, rx: 14.5, ry: 12.0, peak: 1.4 },
  { x: 8.0, y: 26.0, rx: 11.5, ry: 11.0, peak: 1.35 },
  { x: 5.5, y: -26.5, rx: 11.5, ry: 11.5, peak: 1.45 },
  { x: -38.0, y: 0.5, rx: 12.5, ry: 10.5, peak: 1.65 },
  { x: -36.0, y: 11.5, rx: 11.0, ry: 9.0, peak: 1.25 },
];

const SHELTERS: { name: string; x: number; y: number }[] = [
  { name: "Odisha Cyclone Shelter 1", x: -31.0, y: 26.0 },
  { name: "Odisha Cyclone Shelter 2", x: -34.0, y: -23.0 },
  { name: "Odisha Cyclone Shelter 3", x: -16.0, y: 15.0 },
  { name: "Odisha Cyclone Shelter 4", x: -18.0, y: -10.5 },
];

interface HiddenSpec {
  id: string;
  type: string;
  title: string;
  cause: string;
  recommended_action: string;
  priority: number;
  priority_label: "HIGH" | "MEDIUM" | "LOW";
  x: number;
  y: number;
  grid_ref: string;
  confidence: number;
  landmark_name: string;
}

const HAZARD_SPECS: [string, string, number, string, string, string, number, number, number, string][] = [
  ["bridge_damaged", "Bridge damaged", 1, "HIGH", "flood water scouring the bridge base", "Deploy structural engineers and boats; block vehicle crossing.", 4.65, 5.62, 0.96, "Main River Arch Bridge (Broken Pieces)"],
  ["power_line_down", "Power line down", 1, "HIGH", "pole snapped by strong winds", "Isolate feeder circuit and dispatch utility line crew.", -3.2, 12.5, 0.94, "Power Line Hazard 3"],
  ["power_line_down", "Power line down", 1, "HIGH", "uprooted tree pulled down overhead lines", "Isolate feeder circuit and dispatch utility line crew.", 8.5, -18.0, 0.91, "Power Line Hazard 5"],
  ["embankment_breach", "Embankment breach", 1, "HIGH", "storm surge eroded outer sea wall", "Rush sandbagging team and evacuate adjacent low pockets.", 18.5, 14.0, 0.93, "Coastal Embankment North Breach"],
  ["embankment_breach", "Embankment breach", 1, "HIGH", "river overflow after heavy rain", "Rush sandbagging team and evacuate adjacent low pockets.", 19.2, -21.0, 0.92, "Coastal Embankment South Breach"],
  ["road_flooded", "Road flooded", 1, "HIGH", "river overflow submerging low-lying bend", "Reroute relief trucks and stage high-clearance boats.", -5.2, 1.2, 0.95, "Flooded River Approach Highway"],
  ["road_flooded", "Road flooded", 1, "HIGH", "tidal surge overtopped coastal highway", "Reroute relief trucks and stage high-clearance boats.", -10.8, -34.0, 0.89, "South Highway Surge Flooding"],
  ["road_blocked", "Road blocked", 2, "MEDIUM", "fallen palm blocking highway lane", "Send chainsaw and loader unit to reopen corridor.", -9.84, -25.5, 0.88, "Fallen Palm Roadblock 1"],
  ["road_blocked", "Road blocked", 2, "MEDIUM", "uprooted banyan across village approach road", "Send chainsaw and loader unit to reopen corridor.", -2.88, -15.0, 0.87, "Fallen Palm Roadblock 2"],
  ["road_blocked", "Road blocked", 2, "MEDIUM", "wind-blown debris obstructing single-lane road", "Send chainsaw and loader unit to reopen corridor.", 4.13, 16.5, 0.9, "Fallen Palm Roadblock 3"],
  ["road_blocked", "Road blocked", 2, "MEDIUM", "uprooted banyan across village approach road", "Send chainsaw and loader unit to reopen corridor.", -23.82, 19.46, 0.72, "Fallen Banyan Tree 1 (Low visibility)"],
  ["houses_damaged", "Houses damaged", 2, "MEDIUM", "standing flood water around village plinths", "Send medical, tarpaulin, and dry-ration kits to shelter.", -29.42, -6.5, 0.86, "Coastal Village Cluster 2"],
  ["houses_damaged", "Houses damaged", 2, "MEDIUM", "cyclone gusts tore off roof sheets", "Send medical, tarpaulin, and dry-ration kits to shelter.", -4.5, -5.8, 0.91, "Coastal Village Cluster 5"],
  ["houses_damaged", "Houses damaged", 2, "MEDIUM", "standing flood water around village plinths", "Send medical, tarpaulin, and dry-ration kits to shelter.", 11.0, -14.5, 0.85, "Coastal Village Cluster 6"],
];

function coordToGridRef(x: number, y: number): string {
  const colIdx = Math.max(0, Math.min(GRID_COLS.length - 1, Math.floor((x - WORLD_X_MIN) / 10)));
  const rowIdx = Math.max(0, Math.min(GRID_ROWS.length - 1, Math.floor((WORLD_Y_MAX - y) / 10)));
  return `${GRID_COLS[colIdx]}${GRID_ROWS[rowIdx]}`;
}

function coastX(y: number): number {
  return 22.0 + 7.2 * Math.sin(y * 0.07) + 2.4 * Math.cos(y * 0.13);
}

function riverY(x: number): number {
  return 3.0 + 6.5 * Math.sin(x * 0.08);
}

function highwayPt(t: number): [number, number] {
  const y = -37.5 + 75.0 * t;
  const x = -6.0 + 13.0 * Math.sin(t * Math.PI * 1.15 - 0.55) - 5.0 * (1.0 - t);
  return [Number(x.toFixed(2)), Number(y.toFixed(2))];
}

function isSurveyLand(x: number, y: number): boolean {
  return x >= SURVEY_X_MIN && x <= SURVEY_X_MAX && x <= coastX(y) + 2.0;
}

function smoothCorners(raw: [number, number][], filletM = 1.6, arcSteps = 5): [number, number][] {
  if (raw.length < 3) return raw;
  const out: [number, number][] = [raw[0]];
  for (let i = 1; i < raw.length - 1; i++) {
    const pPrev = raw[i - 1];
    const pCurr = raw[i];
    const pNext = raw[i + 1];
    const d1 = Math.hypot(pCurr[0] - pPrev[0], pCurr[1] - pPrev[1]);
    const d2 = Math.hypot(pNext[0] - pCurr[0], pNext[1] - pCurr[1]);
    if (d1 < 0.5 || d2 < 0.5) {
      out.push(pCurr);
      continue;
    }
    const r1 = Math.min(filletM, d1 * 0.4);
    const r2 = Math.min(filletM, d2 * 0.4);
    const a: [number, number] = [
      pCurr[0] - ((pCurr[0] - pPrev[0]) / d1) * r1,
      pCurr[1] - ((pCurr[1] - pPrev[1]) / d1) * r1,
    ];
    const b: [number, number] = [
      pCurr[0] + ((pNext[0] - pCurr[0]) / d2) * r2,
      pCurr[1] + ((pNext[1] - pCurr[1]) / d2) * r2,
    ];
    for (let k = 0; k <= arcSteps; k++) {
      const t = k / arcSteps;
      const u = 1 - t;
      const qx = u * u * a[0] + 2 * u * t * pCurr[0] + t * t * b[0];
      const qy = u * u * a[1] + 2 * u * t * pCurr[1] + t * t * b[1];
      out.push([Number(qx.toFixed(2)), Number(qy.toFixed(2))]);
    }
  }
  out.push(raw[raw.length - 1]);
  return out;
}

function buildStrips(droneCount: number): StripBound[] {
  const n = Math.max(1, Math.min(5, droneCount));
  const totalW = SURVEY_X_MAX - SURVEY_X_MIN;
  const stripW = totalW / n;
  const strips: StripBound[] = [];

  for (let idx = 0; idx < n; idx++) {
    const x0 = SURVEY_X_MIN + idx * stripW;
    const x1 = SURVEY_X_MIN + (idx + 1) * stripW;
    const numLanes = Math.max(2, Math.ceil(stripW / MAX_LANE_SPACING_M));
    const dx = stripW / numLanes;
    const laneXs = Array.from({ length: numLanes }, (_, k) => x0 + (k + 0.5) * dx);

    let goingNorth = idx % 2 === 0;
    const inStrip = SHELTERS.filter((s) => s.x >= x0 && s.x <= x1);
    if (inStrip.length > 0) {
      const avgY = inStrip.reduce((acc, s) => acc + s.y, 0) / inStrip.length;
      goingNorth = avgY <= 0;
      if (Math.abs(laneXs[laneXs.length - 1] - inStrip[0].x) < Math.abs(laneXs[0] - inStrip[0].x)) {
        laneXs.reverse();
      }
    }

    const raw: [number, number][] = [];
    for (const lx of laneXs) {
      const ys = Array.from({ length: 40 }, (_, j) => SURVEY_Y_MIN + 1 + j * 2);
      const landYs = ys.filter((yy) =>
        [-SENSOR_RADIUS_M * 0.75, 0, SENSOR_RADIUS_M * 0.75].some((ox) => isSurveyLand(lx + ox, yy))
      );
      const yLow = landYs.length ? Math.max(SURVEY_Y_MIN + 2, Math.min(...landYs) - 3) : -15;
      const yHigh = landYs.length ? Math.min(SURVEY_Y_MAX - 2, Math.max(...landYs) + 3) : 15;
      if (goingNorth) {
        raw.push([Number(lx.toFixed(2)), Number(yLow.toFixed(2))]);
        raw.push([Number(lx.toFixed(2)), Number(yHigh.toFixed(2))]);
      } else {
        raw.push([Number(lx.toFixed(2)), Number(yHigh.toFixed(2))]);
        raw.push([Number(lx.toFixed(2)), Number(yLow.toFixed(2))]);
      }
      goingNorth = !goingNorth;
    }

    strips.push({
      strip: String.fromCharCode(65 + idx),
      drone_id: `drone-${idx + 1}`,
      x_min: Number(x0.toFixed(2)),
      x_max: Number(x1.toFixed(2)),
      y_min: SURVEY_Y_MIN,
      y_max: SURVEY_Y_MAX,
      waypoints: smoothCorners(raw, 1.6, 5),
    });
  }
  return strips;
}

// Relief routing graph (mirrors backend/routing.py)
const ROUTE_NODES: Record<string, [number, number]> = {
  hub: [-43.0, -33.0],
  sw_gate: [-30.5, -28.5],
  shelter_2: [-34.0, -23.0],
  west_island: [-38.0, 0.5],
  west_hamlet: [-29.4, -6.5],
  shelter_4: [-18.0, -10.5],
  west_bridge: [-15.1, -2.5],
  shelter_3: [-16.0, 15.0],
  nw_approach: [-23.8, 19.5],
  shelter_1: [-31.0, 26.0],
  south_hwy: [-10.8, -34.0],
  mid_hwy_s: [-9.8, -25.5],
  mid_hwy_c: [-2.9, -15.0],
  river_approach: [-5.2, 1.2],
  main_bridge: [4.65, 5.62],
  north_hwy: [4.13, 16.5],
};

const ROUTE_EDGES: [string, string, string, number][] = [
  ["hub", "shelter_2", "SW Staging Spur", 1.0],
  ["hub", "sw_gate", "South Feeder Road", 1.0],
  ["sw_gate", "shelter_2", "Shelter 2 Approach", 1.0],
  ["sw_gate", "south_hwy", "South Coastal Link", 1.0],
  ["shelter_2", "west_island", "West Bund Bypass (Unpaved)", 1.55],
  ["west_island", "shelter_1", "North-West Bund Bypass (Unpaved)", 1.55],
  ["shelter_2", "west_hamlet", "West Lagoon Track", 1.0],
  ["west_hamlet", "shelter_4", "Village Link Road", 1.0],
  ["west_hamlet", "west_bridge", "West Creek Approach", 1.0],
  ["shelter_4", "west_bridge", "Shelter 4 Bridge Ramp", 1.0],
  ["shelter_4", "mid_hwy_s", "South Village Connector", 1.0],
  ["shelter_4", "mid_hwy_c", "Central Connector", 1.0],
  ["west_bridge", "shelter_3", "West Creek Arch Bridge", 1.0],
  ["shelter_3", "nw_approach", "West Shelter Corridor", 1.0],
  ["nw_approach", "shelter_1", "Shelter 1 Main Approach", 1.0],
  ["shelter_3", "north_hwy", "North Highway Spur", 1.0],
  ["south_hwy", "mid_hwy_s", "Coastal Hwy South", 1.0],
  ["mid_hwy_s", "mid_hwy_c", "Coastal Hwy Lower", 1.0],
  ["mid_hwy_c", "river_approach", "Coastal Hwy River Approach", 1.0],
  ["river_approach", "main_bridge", "Main River Arch Bridge", 1.0],
  ["main_bridge", "north_hwy", "Coastal Hwy North", 1.0],
];

const SHELTER_NODE_MAP: Record<string, string> = {
  "Odisha Cyclone Shelter 1": "shelter_1",
  "Odisha Cyclone Shelter 2": "shelter_2",
  "Odisha Cyclone Shelter 3": "shelter_3",
  "Odisha Cyclone Shelter 4": "shelter_4",
};

const BLOCKING_TYPES = new Set(["bridge_damaged", "road_flooded", "road_blocked"]);

function pointToSegmentDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const len2 = vx * vx + vy * vy;
  if (len2 <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function dijkstra(adj: Record<string, [string, number][]>, start: string, goal: string): { dist: number | null; path: string[] } {
  const dist: Record<string, number> = { [start]: 0 };
  const prev: Record<string, string> = {};
  const visited = new Set<string>();
  const nodes = Object.keys(adj);

  while (true) {
    let best: string | null = null;
    let bestD = Infinity;
    for (const u of nodes) {
      if (!visited.has(u) && (dist[u] ?? Infinity) < bestD) {
        bestD = dist[u];
        best = u;
      }
    }
    if (best === null) break;
    if (best === goal) {
      const path: string[] = [];
      let cur: string | undefined = goal;
      while (cur) {
        path.push(cur);
        cur = prev[cur];
      }
      path.reverse();
      return { dist: bestD, path };
    }
    visited.add(best);
    for (const [nxt, w] of adj[best] || []) {
      const nd = bestD + w;
      if (nd < (dist[nxt] ?? Infinity)) {
        dist[nxt] = nd;
        prev[nxt] = best;
      }
    }
  }
  return { dist: null, path: [] };
}

export function computeBrowserRouting(issues: IssueRecord[]): RoutingSummary {
  const blockers = issues.filter((i) => i.status !== "dismissed" && BLOCKING_TYPES.has(i.type));
  const baseAdj: Record<string, [string, number][]> = {};
  const liveAdj: Record<string, [string, number][]> = {};
  for (const n of Object.keys(ROUTE_NODES)) {
    baseAdj[n] = [];
    liveAdj[n] = [];
  }

  const blockedCorridors: RoutingSummary["blocked_corridors"] = [];
  for (const [u, v, road, mult] of ROUTE_EDGES) {
    const [ax, ay] = ROUTE_NODES[u];
    const [bx, by] = ROUTE_NODES[v];
    const w = Math.hypot(bx - ax, by - ay) * mult;
    baseAdj[u].push([v, w]);
    baseAdj[v].push([u, w]);

    const hits = blockers.filter((iss) => pointToSegmentDist(iss.x, iss.y, ax, ay, bx, by) <= 4.2);
    if (hits.length > 0) {
      blockedCorridors.push({
        road,
        from: [ax, ay],
        to: [bx, by],
        hazards: hits.map((h) => `${h.title} (${h.grid_ref})`),
      });
    } else {
      liveAdj[u].push([v, w]);
      liveAdj[v].push([u, w]);
    }
  }

  let clearCount = 0;
  let detourCount = 0;
  let isolatedCount = 0;
  const shelterRoutes: ShelterRouteInfo[] = SHELTERS.map((sh) => {
    const goal = SHELTER_NODE_MAP[sh.name];
    const base = dijkstra(baseAdj, "hub", goal);
    const live = dijkstra(liveAdj, "hub", goal);

    const baseEdges = new Set<string>();
    for (let i = 0; i < base.path.length - 1; i++) {
      baseEdges.add(`${base.path[i]}->${base.path[i + 1]}`);
      baseEdges.add(`${base.path[i + 1]}->${base.path[i]}`);
    }

    const blockingHazards: string[] = [];
    for (const [u, v] of ROUTE_EDGES) {
      if (!baseEdges.has(`${u}->${v}`)) continue;
      const [ax, ay] = ROUTE_NODES[u];
      const [bx, by] = ROUTE_NODES[v];
      for (const iss of blockers) {
        if (pointToSegmentDist(iss.x, iss.y, ax, ay, bx, by) <= 4.2) {
          const lbl = `${iss.title} at ${iss.grid_ref}`;
          if (!blockingHazards.includes(lbl)) blockingHazards.push(lbl);
        }
      }
    }

    let status = "CLEAR";
    let pathPts: [number, number][] = [];
    let note = "Primary relief corridor open.";

    if (live.dist === null) {
      status = "ISOLATED";
      isolatedCount++;
      note = blockingHazards.length
        ? `Road access cut off by ${blockingHazards.join(", ")}. Dispatch boat or airlift.`
        : "No passable corridor available.";
    } else if (blockingHazards.length > 0 || (base.dist !== null && live.dist > base.dist * 1.04)) {
      status = "DETOUR";
      detourCount++;
      pathPts = live.path.map((n) => ROUTE_NODES[n]);
      const extra = Math.max(0, live.dist - (base.dist ?? live.dist));
      note = `Primary route blocked (${blockingHazards.join(", ")}); rerouted via bypass (+${extra.toFixed(0)}m).`;
    } else {
      clearCount++;
      pathPts = live.path.map((n) => ROUTE_NODES[n]);
    }

    return {
      shelter_name: sh.name,
      shelter_x: sh.x,
      shelter_y: sh.y,
      grid_ref: coordToGridRef(sh.x, sh.y),
      status,
      distance_m: live.dist !== null ? Number(live.dist.toFixed(1)) : null,
      path: pathPts,
      blocking_hazards: blockingHazards,
      note,
    };
  });

  return {
    staging_hub: [-43.0, -33.0],
    total_shelters: SHELTERS.length,
    clear_count: clearCount,
    detour_count: detourCount,
    isolated_count: isolatedCount,
    blocked_corridors: blockedCorridors,
    shelter_routes: shelterRoutes,
  };
}

export interface BrowserSimEngine {
  runCounter: number;
  runId: string;
  droneCount: number;
  speed: number;
  status: "ready" | "running" | "paused" | "completed";
  elapsedS: number;
  map: ScenarioMapData;
  cellCenters: [number, number][];
  landSet: Set<number>;
  scannedSet: Set<number>;
  scannedOrder: number[];
  strips: StripBound[];
  drones: DroneRecord[];
  hiddenById: Map<string, HiddenSpec>;
  detectedIds: Set<string>;
  issues: IssueRecord[];
  faultedDrones: string[];
  phaseT: Record<string, number>;
  landT: Record<string, number>;
  timelineFrames: TimelineKeyframe[];
  lastKeyframeS: number;
}

const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const smoothstep = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

function recordKeyframe(eng: BrowserSimEngine, force = false): void {
  if (!force && eng.elapsedS - eng.lastKeyframeS < 2.5) return;
  eng.lastKeyframeS = eng.elapsedS;
  const totalLand = eng.landSet.size;
  const pct = totalLand ? Math.min(100, (eng.scannedSet.size / totalLand) * 100) : 100;
  eng.timelineFrames.push({
    elapsed_s: Number(eng.elapsedS.toFixed(2)),
    coverage_pct: eng.status === "completed" ? 100 : Number(pct.toFixed(1)),
    scanned_count: eng.scannedOrder.length,
    drones: eng.drones.map((d) => ({
      id: d.id,
      x: Number(d.x.toFixed(2)),
      y: Number(d.y.toFixed(2)),
      z: Number(d.z.toFixed(2)),
      yaw_deg: Number(d.yaw_deg.toFixed(1)),
      state: d.state,
      battery: Number(d.battery.toFixed(1)),
      rotor_rpm: Math.round(d.rotor_rpm),
    })),
    issue_ids: eng.issues.map((i) => i.id),
  });
}

export function createBrowserEngine(droneCount = 5, speed = 1, runCounter = 1): BrowserSimEngine {
  const gridNx = 50;
  const gridNy = 40;
  const landIndices: number[] = [];
  const seaIndices: number[] = [];
  const cellCenters: [number, number][] = [];

  for (let iy = 0; iy < gridNy; iy++) {
    const cy = WORLD_Y_MIN + (iy + 0.5) * CELL_SIZE_M;
    for (let ix = 0; ix < gridNx; ix++) {
      const cx = WORLD_X_MIN + (ix + 0.5) * CELL_SIZE_M;
      const idx = iy * gridNx + ix;
      cellCenters.push([cx, cy]);
      if (isSurveyLand(cx, cy)) landIndices.push(idx);
      else seaIndices.push(idx);
    }
  }

  const coastPolyline: [number, number][] = [];
  for (let y = -40; y <= 40; y += 2) coastPolyline.push([Number(coastX(y).toFixed(2)), y]);
  const riverPolyline: [number, number][] = [];
  for (let x = -50; x <= 30; x += 2) riverPolyline.push([x, Number(riverY(x).toFixed(2))]);
  const highwayPolyline: [number, number][] = Array.from({ length: 41 }, (_, i) => highwayPt(i / 40));

  const map: ScenarioMapData = {
    seed: 42,
    preset: "cyberwave",
    grid_nx: gridNx,
    grid_ny: gridNy,
    cell_size_m: CELL_SIZE_M,
    land_cell_indices: landIndices,
    sea_cell_indices: seaIndices,
    coast_polyline: coastPolyline,
    river_polyline: riverPolyline,
    highway_polyline: highwayPolyline,
    islands: ISLANDS,
    shelters: SHELTERS,
    bridges: [
      { name: "Main River Arch Bridge", x: 4.65, y: 5.62, status: "broken" },
      { name: "West Creek Arch Bridge", x: -15.1, y: -2.5, status: "intact" },
    ],
  };

  const n = Math.max(1, Math.min(5, droneCount));
  const strips = buildStrips(n);
  const phaseT: Record<string, number> = {};
  const drones: DroneRecord[] = strips.map((st, idx) => {
    const [x0, y0] = st.waypoints[0];
    const yaw = st.waypoints.length > 1 && st.waypoints[1][1] >= y0 ? 90 : -90;
    const id = `drone-${idx + 1}`;
    phaseT[id] = 0;
    return {
      id,
      name: `Drone ${idx + 1} (Strip ${st.strip})`,
      twin_uuid: id,
      state: "idle",
      x: x0,
      y: y0,
      z: 2.2,
      yaw_deg: yaw,
      pitch_deg: 0,
      roll_deg: 0,
      rotor_angle: 0,
      rotor_rpm: 0,
      speed_mps: 0,
      battery: 100,
      strip: st.strip,
      strip_index: idx,
      cells_scanned: 0,
      waypoint_index: st.waypoints.length > 1 ? 1 : 0,
      total_waypoints: st.waypoints.length,
    };
  });

  const hiddenById = new Map<string, HiddenSpec>();
  HAZARD_SPECS.forEach(([type, title, priority, priority_label, cause, recommended_action, x, y, confidence, landmark_name], idx) => {
    const id = `iss-42-${String(idx + 1).padStart(2, "0")}`;
    hiddenById.set(id, {
      id,
      type,
      title,
      priority,
      priority_label: priority_label as "HIGH" | "MEDIUM" | "LOW",
      cause,
      recommended_action,
      x,
      y,
      grid_ref: coordToGridRef(x, y),
      confidence,
      landmark_name,
    });
  });

  const eng: BrowserSimEngine = {
    runCounter,
    runId: `run-${String(runCounter).padStart(3, "0")}`,
    droneCount: n,
    speed,
    status: "ready",
    elapsedS: 0,
    map,
    cellCenters,
    landSet: new Set(landIndices),
    scannedSet: new Set(),
    scannedOrder: [],
    strips,
    drones,
    hiddenById,
    detectedIds: new Set(),
    issues: [],
    faultedDrones: [],
    phaseT,
    landT: {},
    timelineFrames: [],
    lastKeyframeS: -10,
  };
  recordKeyframe(eng, true);
  return eng;
}

function scanAround(eng: BrowserSimEngine, d: DroneRecord): IssueRecord[] {
  const r2 = SENSOR_RADIUS_M * SENSOR_RADIUS_M;
  const nx = eng.map.grid_nx;
  const ny = eng.map.grid_ny;
  const cs = eng.map.cell_size_m;

  const ixMin = Math.max(0, Math.floor((d.x - SENSOR_RADIUS_M - WORLD_X_MIN) / cs));
  const ixMax = Math.min(nx - 1, Math.floor((d.x + SENSOR_RADIUS_M - WORLD_X_MIN) / cs));
  const iyMin = Math.max(0, Math.floor((d.y - SENSOR_RADIUS_M - WORLD_Y_MIN) / cs));
  const iyMax = Math.min(ny - 1, Math.floor((d.y + SENSOR_RADIUS_M - WORLD_Y_MIN) / cs));

  for (let iy = iyMin; iy <= iyMax; iy++) {
    const rowBase = iy * nx;
    for (let ix = ixMin; ix <= ixMax; ix++) {
      const idx = rowBase + ix;
      if (eng.landSet.has(idx) && !eng.scannedSet.has(idx)) {
        const [cx, cy] = eng.cellCenters[idx];
        const dx = cx - d.x;
        const dy = cy - d.y;
        if (dx * dx + dy * dy <= r2) {
          eng.scannedSet.add(idx);
          eng.scannedOrder.push(idx);
          d.cells_scanned += 1;
        }
      }
    }
  }

  const found: IssueRecord[] = [];
  for (const [hid, h] of eng.hiddenById.entries()) {
    if (eng.detectedIds.has(hid)) continue;
    if ((h.x - d.x) ** 2 + (h.y - d.y) ** 2 <= r2) {
      eng.detectedIds.add(hid);
      const rec: IssueRecord = {
        id: h.id,
        type: h.type,
        title: h.title,
        cause: h.cause,
        recommended_action: h.recommended_action,
        priority: h.priority,
        priority_label: h.priority_label,
        x: h.x,
        y: h.y,
        grid_ref: h.grid_ref,
        drone_id: d.id,
        detected_at: new Date().toISOString(),
        elapsed_s: Number(eng.elapsedS.toFixed(2)),
        confidence: h.confidence,
        needs_verification: h.confidence < 0.78,
        status: "new",
        landmark_name: h.landmark_name,
        simulated: true,
      };
      eng.issues.unshift(rec);
      found.push(rec);
    }
  }
  return found;
}

export function startBrowserEngine(eng: BrowserSimEngine): void {
  if (eng.status === "ready") {
    for (const d of eng.drones) {
      if (d.state !== "failed") {
        d.state = "flying";
        eng.phaseT[d.id] = 0;
      }
    }
    for (const d of eng.drones) {
      if (d.state === "flying") scanAround(eng, d);
    }
    recordKeyframe(eng, true);
  }
  eng.status = "running";
}

export function injectBrowserFault(eng: BrowserSimEngine, droneId: string): void {
  const target = eng.drones.find((d) => d.id === droneId);
  if (!target || target.state === "failed") return;
  const healthy = eng.drones.filter((d) => d.id !== droneId && d.state !== "failed");
  if (healthy.length === 0) return;

  const tStrip = eng.strips[target.strip_index];
  const startIdx = Math.max(0, Math.min(target.waypoint_index, tStrip.waypoints.length));
  const remaining: [number, number][] = [
    [Number(target.x.toFixed(2)), Number(target.y.toFixed(2))],
    ...tStrip.waypoints.slice(startIdx),
  ];

  target.state = "failed";
  target.speed_mps = 0;
  target.rotor_rpm = 0;
  target.pitch_deg = 0;
  target.roll_deg = 0;
  target.z = 2.2;
  delete eng.landT[target.id];
  if (!eng.faultedDrones.includes(target.id)) eng.faultedDrones.push(target.id);

  tStrip.waypoints = tStrip.waypoints.slice(0, startIdx);
  if (tStrip.waypoints.length === 0) tStrip.waypoints = [[target.x, target.y]];
  target.total_waypoints = tStrip.waypoints.length;

  let best = healthy[0];
  let bestScore = Infinity;
  for (const h of healthy) {
    const rem = Math.max(0, eng.strips[h.strip_index].waypoints.length - h.waypoint_index);
    const dist = Math.hypot(h.x - target.x, h.y - target.y);
    const score = (h.state === "completed" ? 0 : 10000) + rem * 4 + dist;
    if (score < bestScore) {
      bestScore = score;
      best = h;
    }
  }

  if (remaining.length > 0) {
    const hStrip = eng.strips[best.strip_index];
    hStrip.waypoints.push(...remaining);
    best.total_waypoints = hStrip.waypoints.length;
    best.reassigned_from = target.id;
    if (best.state === "completed" || best.id in eng.landT) {
      delete eng.landT[best.id];
      best.state = "flying";
      eng.phaseT[best.id] = 0.8;
    } else if (best.state === "idle" && eng.status === "running") {
      best.state = "flying";
    }
  }
}

export function stepBrowserEngine(eng: BrowserSimEngine, dtSim: number): { foundNew: boolean; completedNow: boolean } {
  let foundNew = false;
  eng.elapsedS += dtSim;

  for (const d of eng.drones) {
    if (d.state === "idle" || d.state === "completed" || d.state === "failed") {
      d.speed_mps = 0;
      d.pitch_deg = 0;
      d.roll_deg = 0;
      d.rotor_rpm = 0;
      continue;
    }

    const tAir = (eng.phaseT[d.id] ?? 0) + dtSim;
    eng.phaseT[d.id] = tAir;
    const takeoffU = smoothstep(tAir / 2.0);

    if (d.id in eng.landT) {
      const lt = eng.landT[d.id] + dtSim;
      eng.landT[d.id] = lt;
      const landU = smoothstep(lt / 1.8);
      d.z = Number((8.5 + (2.2 - 8.5) * landU).toFixed(3));
      d.speed_mps = 0;
      d.pitch_deg *= 0.8;
      d.roll_deg *= 0.8;
      d.rotor_rpm = Math.round(5400 * (1 - landU));
      d.rotor_angle += 38 * dtSim * Math.max(0, 1 - landU);
      if (lt >= 1.8) {
        d.state = "completed";
        d.z = 2.2;
        d.pitch_deg = 0;
        d.roll_deg = 0;
        d.rotor_rpm = 0;
      }
      continue;
    }

    d.rotor_rpm = Math.round(5400 * (0.25 + 0.75 * takeoffU));
    d.rotor_angle += 38 * dtSim * (0.35 + 0.65 * takeoffU);
    const bob = takeoffU >= 1 ? 0.12 * Math.sin(tAir * 2.4 + d.strip_index * 1.1) : 0;
    d.z = Number((2.2 + (8.5 - 2.2) * takeoffU + bob).toFixed(3));

    const horizGain = smoothstep((takeoffU - 0.35) / 0.65);
    const wps = eng.strips[d.strip_index].waypoints;
    const targetSpeed = 2.2 * eng.speed * horizGain;
    let remaining = targetSpeed * dtSim;
    const prevYaw = d.yaw_deg;

    while (remaining > 1e-6 && d.waypoint_index < wps.length) {
      const [tx, ty] = wps[d.waypoint_index];
      const dx = tx - d.x;
      const dy = ty - d.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 1e-6) {
        d.waypoint_index += 1;
        continue;
      }

      const desiredYaw = (Math.atan2(dy, dx) * 180) / Math.PI;
      const deltaYaw = wrapDeg(desiredYaw - d.yaw_deg);
      const maxTurn = 260 * dtSim;
      if (Math.abs(deltaYaw) <= maxTurn) {
        d.yaw_deg = Number(desiredYaw.toFixed(2));
      } else {
        d.yaw_deg = Number(wrapDeg(d.yaw_deg + Math.sign(deltaYaw) * maxTurn).toFixed(2));
      }

      if (dist <= remaining) {
        d.x = tx;
        d.y = ty;
        remaining -= dist;
        d.waypoint_index += 1;
      } else {
        const ratio = remaining / dist;
        d.x = Number((d.x + dx * ratio).toFixed(3));
        d.y = Number((d.y + dy * ratio).toFixed(3));
        remaining = 0;
      }
      if (scanAround(eng, d).length > 0) foundNew = true;
    }

    d.speed_mps = Number(targetSpeed.toFixed(2));
    const yawRate = wrapDeg(d.yaw_deg - prevYaw) / Math.max(dtSim, 1e-3);
    const targetPitch = -Math.min(13, (targetSpeed / Math.max(1, eng.speed)) * 2.3);
    const targetRoll = Math.max(-16, Math.min(16, yawRate * 0.11));
    d.pitch_deg = Number((d.pitch_deg * 0.78 + targetPitch * 0.22).toFixed(2));
    d.roll_deg = Number((d.roll_deg * 0.75 + targetRoll * 0.25).toFixed(2));
    d.battery = Number(Math.max(12, d.battery - 0.12 * dtSim).toFixed(1));

    if (d.waypoint_index >= wps.length) {
      if (scanAround(eng, d).length > 0) foundNew = true;
      eng.landT[d.id] = 0;
    }
  }

  let completedNow = false;
  if (
    eng.drones.some((d) => d.state === "completed") &&
    eng.drones.every((d) => d.state === "completed" || d.state === "failed")
  ) {
    for (const idx of eng.landSet) {
      if (!eng.scannedSet.has(idx)) {
        eng.scannedSet.add(idx);
        eng.scannedOrder.push(idx);
      }
    }
    eng.status = "completed";
    completedNow = true;
  }

  recordKeyframe(eng, foundNew || completedNow);
  return { foundNew, completedNow };
}

export function exportEnginePayload(eng: BrowserSimEngine): FullStatePayload {
  const totalLand = eng.landSet.size;
  const pct = eng.status === "completed" ? 100 : totalLand ? Math.min(100, (eng.scannedSet.size / totalLand) * 100) : 100;
  const snapshot: ScenarioSnapshot = {
    run_id: eng.runId,
    seed: 42,
    preset: "cyberwave",
    status: eng.status,
    drone_count: eng.droneCount,
    speed: eng.speed,
    elapsed_s: Number(eng.elapsedS.toFixed(2)),
    coverage_pct: Number(pct.toFixed(1)),
    land_cells_total: totalLand,
    land_cells_scanned: eng.scannedSet.size,
    issue_count: eng.issues.length,
    high_priority_count: eng.issues.filter((i) => i.priority === 1).length,
    sensor_radius_m: SENSOR_RADIUS_M,
    world_bounds: { x_min: WORLD_X_MIN, x_max: WORLD_X_MAX, y_min: WORLD_Y_MIN, y_max: WORLD_Y_MAX },
    grid_cols: GRID_COLS,
    grid_rows: GRID_ROWS,
    drones: eng.drones.map((d) => ({ ...d })),
    strips: eng.strips.map((s) => ({ ...s, waypoints: [...s.waypoints] })),
    issues: [...eng.issues].sort((a, b) => b.elapsed_s - a.elapsed_s || a.priority - b.priority),
    simulated: true,
    cyberwave_enabled: false,
    cyberwave_environment_id: "",
    priority_first: true,
    faulted_drones: [...eng.faultedDrones],
  };

  return {
    snapshot,
    map: eng.map,
    scanned_cell_indices: [...eng.scannedOrder],
    routing: computeBrowserRouting(snapshot.issues),
    timeline_frames: [...eng.timelineFrames],
  };
}

// Local browser run persistence for standalone Vercel mode
const STORAGE_KEY = "cycloneswarm_saved_runs_v1";

interface StoredRunRecord {
  summary: SavedRunSummary;
  payload: FullStatePayload;
}

function readStoredRuns(): StoredRunRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredRunRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStoredRuns(items: StoredRunRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 15)));
  } catch {
    // ignore quota errors
  }
}

export function listLocalRuns(): RunsListResponse {
  const items = readStoredRuns();
  const runs = items.map((x) => x.summary);
  const byFleet: Record<number, number[]> = {};
  for (const r of runs) {
    if (r.coverage_pct >= 99 && r.elapsed_s > 0) {
      byFleet[r.drone_count] = byFleet[r.drone_count] || [];
      byFleet[r.drone_count].push(r.elapsed_s);
    }
  }
  const fleet_benchmark_s: Record<string, number> = {};
  for (const [k, vals] of Object.entries(byFleet)) {
    fleet_benchmark_s[k] = Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1));
  }
  return { runs, fleet_benchmark_s };
}

export function saveLocalRun(payload: FullStatePayload): RunsListResponse {
  const snap = payload.snapshot;
  const id = `${snap.run_id}-${snap.drone_count}d-${Date.now()}`;
  const summary: SavedRunSummary = {
    id,
    run_id: snap.run_id,
    seed: snap.seed,
    preset: snap.preset,
    drone_count: snap.drone_count,
    elapsed_s: snap.elapsed_s,
    coverage_pct: snap.coverage_pct,
    issue_count: snap.issue_count,
    high_priority_count: snap.high_priority_count,
    status: snap.status,
    created_at: new Date().toISOString(),
  };
  const items = [{ summary, payload }, ...readStoredRuns()];
  writeStoredRuns(items);
  return listLocalRuns();
}

export function getLocalRun(id: string): FullStatePayload | null {
  return readStoredRuns().find((x) => x.summary.id === id)?.payload || null;
}

export function deleteLocalRun(id: string): RunsListResponse {
  writeStoredRuns(readStoredRuns().filter((x) => x.summary.id !== id));
  return listLocalRuns();
}

export function loadBrowserSavedRuns(): {
  list: RunsListResponse;
  payloads: Record<string, FullStatePayload>;
} {
  const items = readStoredRuns();
  const payloads: Record<string, FullStatePayload> = {};
  for (const item of items) {
    payloads[item.summary.id] = item.payload;
  }
  return { list: listLocalRuns(), payloads };
}

export function saveBrowserRun(payload: FullStatePayload): RunsListResponse {
  return saveLocalRun(payload);
}

export function deleteBrowserRun(id: string): RunsListResponse {
  return deleteLocalRun(id);
}

export class BrowserSimulator {
  private eng: BrowserSimEngine;
  private runCounter = 1;

  constructor(droneCount = 5, speed = 1) {
    this.eng = createBrowserEngine(droneCount, speed, this.runCounter);
  }

  get speed(): number {
    return this.eng.speed;
  }

  set speed(val: number) {
    this.eng.speed = val;
  }

  get status(): ScenarioSnapshot["status"] {
    return this.eng.status;
  }

  resetScenario(droneCount = 5, speed = 1): FullStatePayload {
    this.runCounter += 1;
    this.eng = createBrowserEngine(droneCount, speed, this.runCounter);
    return this.fullPayload();
  }

  start(): FullStatePayload {
    startBrowserEngine(this.eng);
    return this.fullPayload();
  }

  pause(): FullStatePayload {
    if (this.eng.status === "running") {
      this.eng.status = "paused";
    }
    return this.fullPayload();
  }

  resume(): FullStatePayload {
    if (this.eng.status === "paused") {
      this.eng.status = "running";
    }
    return this.fullPayload();
  }

  injectFault(droneId: string): FullStatePayload {
    injectBrowserFault(this.eng, droneId);
    return this.fullPayload();
  }

  setIssueStatus(issueId: string, status: "verified" | "dismissed"): FullStatePayload {
    const issue = this.eng.issues.find((item) => item.id === issueId);
    if (issue) {
      issue.status = status;
    }
    return this.fullPayload();
  }

  step(dtSim: number): { foundNew: boolean; completedNow: boolean } {
    return stepBrowserEngine(this.eng, dtSim);
  }

  fullPayload(): FullStatePayload {
    return exportEnginePayload(this.eng);
  }
}
