export interface IssueRecord {
  id: string;
  type: string;
  title: string;
  cause: string;
  recommended_action?: string;
  priority: number; // 1 = HIGH, 2 = MEDIUM, 3 = LOW
  priority_label: "HIGH" | "MEDIUM" | "LOW" | string;
  x: number;
  y: number;
  grid_ref: string;
  drone_id: string;
  detected_at: string;
  elapsed_s: number;
  confidence: number;
  needs_verification: boolean;
  status: "new" | "verified" | "dismissed";
  landmark_name?: string | null;
  simulated: boolean;
}

export interface DroneRecord {
  id: string;
  name: string;
  twin_uuid: string;
  state: "idle" | "flying" | "returning" | "failed" | "completed";
  x: number;
  y: number;
  z: number;
  yaw_deg: number;
  pitch_deg: number;
  roll_deg: number;
  rotor_angle: number;
  rotor_rpm: number;
  speed_mps: number;
  battery: number;
  strip: string;
  strip_index: number;
  cells_scanned: number;
  waypoint_index: number;
  total_waypoints: number;
  reassigned_from?: string | null;
}

export interface StripBound {
  strip: string;
  drone_id: string;
  x_min: number;
  x_max: number;
  y_min: number;
  y_max: number;
  waypoints: [number, number][];
}

export interface ShelterRouteInfo {
  shelter_name: string;
  shelter_x: number;
  shelter_y: number;
  grid_ref: string;
  status: "CLEAR" | "DETOUR" | "ISOLATED" | string;
  distance_m: number | null;
  path: [number, number][];
  blocking_hazards: string[];
  note: string;
}

export interface RoutingSummary {
  staging_hub: [number, number];
  total_shelters: number;
  clear_count: number;
  detour_count: number;
  isolated_count: number;
  blocked_corridors: {
    road: string;
    from: [number, number];
    to: [number, number];
    hazards: string[];
  }[];
  shelter_routes: ShelterRouteInfo[];
}

export interface TimelineKeyframe {
  elapsed_s: number;
  coverage_pct: number;
  scanned_count: number;
  drones: {
    id: string;
    x: number;
    y: number;
    z: number;
    yaw_deg: number;
    state: DroneRecord["state"];
    battery: number;
    rotor_rpm?: number;
  }[];
  issue_ids: string[];
}

export interface ScenarioSnapshot {
  run_id: string;
  seed: number;
  preset: string;
  status: "ready" | "running" | "paused" | "completed";
  drone_count: number;
  speed: number;
  elapsed_s: number;
  coverage_pct: number;
  land_cells_total: number;
  land_cells_scanned: number;
  issue_count: number;
  high_priority_count: number;
  sensor_radius_m: number;
  world_bounds: { x_min: number; x_max: number; y_min: number; y_max: number };
  grid_cols: string[];
  grid_rows: number[];
  drones: DroneRecord[];
  strips: StripBound[];
  issues: IssueRecord[];
  simulated: boolean;
  cyberwave_enabled: boolean;
  cyberwave_environment_id: string;
  priority_first?: boolean;
  faulted_drones?: string[];
}

export interface ScenarioMapData {
  seed: number;
  preset: string;
  grid_nx: number;
  grid_ny: number;
  cell_size_m: number;
  land_cell_indices: number[];
  sea_cell_indices: number[];
  coast_polyline: [number, number][];
  river_polyline: [number, number][];
  highway_polyline: [number, number][];
  islands: { x: number; y: number; rx: number; ry: number; peak: number }[];
  shelters: { name: string; x: number; y: number }[];
  bridges: { name: string; x: number; y: number; status: string }[];
}

export interface FullStatePayload {
  snapshot: ScenarioSnapshot;
  map: ScenarioMapData;
  scanned_cell_indices: number[];
  routing?: RoutingSummary;
  timeline_frames?: TimelineKeyframe[];
}

export interface BriefingResponse {
  lang: "en" | "hi" | "or";
  text: string;
  source: string;
  provider?: string;
  model?: string;
  latency_ms?: number;
  guardrail_verified?: boolean;
  prune_metadata?: Record<string, unknown> | null;
  cached: boolean;
  simulated: boolean;
  banner: string;
  facts?: Record<string, unknown>;
}

export interface AiStatusResponse {
  preferred_provider: string;
  active_provider: string;
  active_model: string;
  available_prune_models: string[];
  providers: {
    prune: { configured: boolean; source: string; model: string; base_url: string };
    featherless: { configured: boolean; source: string; model: string; base_url: string };
  };
  last_provider_used: string;
  last_model_used: string;
  last_latency_ms: number | null;
  last_error: string | null;
  last_prune_receipt: Record<string, unknown> | null;
  total_calls: number;
}

export interface AiDispatchAction {
  rank: number;
  grid_ref: string;
  issue_title: string;
  priority: string;
  crew_unit: string;
  cause: string;
  action: string;
  ai_rationale?: string;
}

export interface AiTriageResponse {
  executive_summary: string;
  immediate_actions: AiDispatchAction[];
  shelter_impact: {
    shelter: string;
    grid_ref: string;
    status: string;
    blocking_hazards: string[];
    note: string;
  }[];
  provider: string;
  model: string;
  latency_ms: number;
  guardrail_verified: boolean;
  prune_metadata?: Record<string, unknown> | null;
  simulated: boolean;
}

export interface AiAskResponse {
  question: string;
  answer: string;
  provider: string;
  model: string;
  latency_ms: number;
  prune_metadata?: Record<string, unknown> | null;
  simulated: boolean;
}

export interface SavedRunSummary {
  id: string;
  run_id: string;
  seed: number;
  preset: string;
  drone_count: number;
  elapsed_s: number;
  coverage_pct: number;
  issue_count: number;
  high_priority_count: number;
  status: string;
  created_at: string;
}

export interface RunsListResponse {
  runs: SavedRunSummary[];
  fleet_benchmark_s: Record<string, number>;
}
