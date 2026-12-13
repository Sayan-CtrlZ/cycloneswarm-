"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FleetSidebar from "@/components/FleetSidebar";
import InspectorSidebar, { type InspectorTab } from "@/components/InspectorSidebar";
import SurveyMap from "@/components/SurveyMap";
import TimelineBar from "@/components/TimelineBar";
import Twin3DView from "@/components/Twin3DView";
import type {
  AiAskResponse,
  AiTriageResponse,
  BriefingResponse,
  DroneRecord,
  FullStatePayload,
  IssueRecord,
  RoutingSummary,
  RunsListResponse,
  ScenarioMapData,
  ScenarioSnapshot,
  TimelineKeyframe,
} from "@/types/cyclone";
import { buildLocalBriefing } from "@/utils/offlineHelpers";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const WS_BASE = API_BASE.replace(/^http/i, "ws");

export default function CycloneSwarmPage() {
  const [snapshot, setSnapshot] = useState<ScenarioSnapshot | null>(null);
  const [mapData, setMapData] = useState<ScenarioMapData | null>(null);
  const [scannedOrder, setScannedOrder] = useState<number[]>([]);
  const [drones, setDrones] = useState<DroneRecord[]>([]);
  const [issues, setIssues] = useState<IssueRecord[]>([]);
  const [routing, setRouting] = useState<RoutingSummary | null>(null);
  const [timelineFrames, setTimelineFrames] = useState<TimelineKeyframe[]>([]);

  const [fleetInput, setFleetInput] = useState<number>(5);
  const [speedInput, setSpeedInput] = useState<number>(1);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  const [onlyHighPriority, setOnlyHighPriority] = useState(false);
  const [onlyNeedsVerify, setOnlyNeedsVerify] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [showRoutes, setShowRoutes] = useState(true);

  const [briefLang, setBriefLang] = useState<"en" | "hi" | "or">("en");
  const [briefing, setBriefing] = useState<BriefingResponse | null>(null);
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");
  const [rightTab, setRightTab] = useState<InspectorTab>("issues");
  const [loadingAction, setLoadingAction] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [aiTriage, setAiTriage] = useState<AiTriageResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [qaHistory, setQaHistory] = useState<AiAskResponse[]>([]);
  const [qaLoading, setQaLoading] = useState(false);

  const [runsData, setRunsData] = useState<RunsListResponse | null>(null);

  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(278);
  const [rightWidth, setRightWidth] = useState(410);
  const [activeDrag, setActiveDrag] = useState<"left" | "right" | null>(null);

  const centerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    type: "left" | "right";
    startX: number;
    startVal: number;
  } | null>(null);
  const replayTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches) {
      setTheme("light");
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (d.type === "left") {
        setLeftWidth(Math.max(195, Math.min(440, d.startVal + (e.clientX - d.startX))));
      } else if (d.type === "right") {
        setRightWidth(Math.max(280, Math.min(620, d.startVal - (e.clientX - d.startX))));
      }
    };

    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setActiveDrag(null);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const beginDrag = (type: "left" | "right", e: React.PointerEvent) => {
    e.preventDefault();
    dragRef.current = {
      type,
      startX: e.clientX,
      startVal: type === "left" ? leftWidth : rightWidth,
    };
    setActiveDrag(type);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
  };

  const applyFullState = useCallback((payload: FullStatePayload) => {
    setSnapshot(payload.snapshot);
    setMapData(payload.map);
    setScannedOrder(payload.scanned_cell_indices || []);
    setDrones(payload.snapshot.drones);
    setIssues(payload.snapshot.issues);
    setRouting(payload.routing || null);
    setTimelineFrames(payload.timeline_frames || []);
    setFleetInput(payload.snapshot.drone_count);
    setSpeedInput(payload.snapshot.speed);
  }, []);

  const fetchRuns = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/runs`);
      if (res.ok) setRunsData(await res.json());
    } catch {
      // ignore
    }
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/state`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: FullStatePayload = await res.json();
      applyFullState(data);
      setStatusError(null);
      fetchRuns();
    } catch {
      setStatusError("Backend unreachable on :8000 — start FastAPI server to connect.");
    }
  }, [applyFullState, fetchRuns]);

  const fetchBriefing = useCallback(
    async (lang: "en" | "hi" | "or", refresh = false) => {
      try {
        const res = await fetch(`${API_BASE}/briefing?lang=${lang}&refresh=${refresh}`);
        if (!res.ok) return;
        const data: BriefingResponse = await res.json();
        setBriefing(data);
      } catch {
        if (snapshot) setBriefing(buildLocalBriefing(snapshot, issues, lang));
      }
    },
    [snapshot, issues]
  );

  useEffect(() => {
    fetchState();
    let ws: WebSocket | null = null;
    let closed = false;

    const connectWs = () => {
      if (closed) return;
      ws = new WebSocket(`${WS_BASE}/stream`);
      ws.onopen = () => {
        setStatusError(null);
      };
      ws.onclose = () => {
        if (!closed) {
          setTimeout(connectWs, 2500);
        }
      };
      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data);
          const ev = parsed.event;
          const data = parsed.data;
          if (ev === "scenario.sync" || ev === "scenario.reset" || ev === "survey.status") {
            setScrubIndex(null);
            setReplayPlaying(false);
            applyFullState(data);
          } else if (ev === "drone.position") {
            setDrones(data.drones);
            if (data.routing) setRouting(data.routing);
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    elapsed_s: data.elapsed_s,
                    coverage_pct: data.coverage_pct,
                    land_cells_scanned: data.land_cells_scanned,
                    land_cells_total: data.land_cells_total,
                    issue_count: data.issue_count,
                    high_priority_count: data.high_priority_count,
                  }
                : prev
            );
            if (Array.isArray(data.newly_scanned_indices) && data.newly_scanned_indices.length > 0) {
              setScannedOrder((prev) => [...prev, ...data.newly_scanned_indices]);
            }
          } else if (ev === "issue.detected") {
            setIssues((prev) => {
              if (prev.some((x) => x.id === data.id)) return prev;
              return [data, ...prev];
            });
          } else if (ev === "routing.updated") {
            setRouting(data);
          } else if (ev === "survey.complete") {
            applyFullState(data);
            fetchRuns();
          }
        } catch {
          // Ignore malformed frame
        }
      };
    };

    connectWs();
    return () => {
      closed = true;
      ws?.close();
    };
  }, [applyFullState, fetchState, fetchRuns]);

  useEffect(() => {
    if (!snapshot) return;
    if (snapshot.status === "completed" || (rightTab === "briefing" && snapshot.issue_count > 0)) {
      fetchBriefing(briefLang);
    }
  }, [briefLang, snapshot?.status, rightTab]);

  useEffect(() => {
    if (!replayPlaying || timelineFrames.length < 2) {
      if (replayTimerRef.current) {
        clearInterval(replayTimerRef.current);
        replayTimerRef.current = null;
      }
      return;
    }
    replayTimerRef.current = setInterval(() => {
      setScrubIndex((prev) => {
        const cur = prev === null ? 0 : prev + 1;
        if (cur >= timelineFrames.length - 1) {
          setReplayPlaying(false);
          return timelineFrames.length - 1;
        }
        return cur;
      });
    }, 320);
    return () => {
      if (replayTimerRef.current) {
        clearInterval(replayTimerRef.current);
        replayTimerRef.current = null;
      }
    };
  }, [replayPlaying, timelineFrames.length]);

  const handleStart = async () => {
    setScrubIndex(null);
    setReplayPlaying(false);
    setAiTriage(null);
    setLoadingAction(true);
    try {
      const res = await fetch(`${API_BASE}/survey/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speed: speedInput }),
      });
      if (res.ok) applyFullState(await res.json());
    } finally {
      setLoadingAction(false);
    }
  };

  const handlePauseResume = async () => {
    if (!snapshot) return;
    setLoadingAction(true);
    try {
      const endpoint = snapshot.status === "running" ? "/survey/pause" : "/survey/resume";
      const res = await fetch(`${API_BASE}${endpoint}`, { method: "POST" });
      if (res.ok) applyFullState(await res.json());
    } finally {
      setLoadingAction(false);
    }
  };

  const handleResetScenario = async (nextFleet = fleetInput) => {
    setScrubIndex(null);
    setReplayPlaying(false);
    setLoadingAction(true);
    setSelectedIssueId(null);
    setBriefing(null);
    setAiTriage(null);
    setQaHistory([]);
    try {
      const res = await fetch(`${API_BASE}/scenario`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seed: 42,
          drone_count: nextFleet,
          preset: "cyberwave",
          speed: speedInput,
          priority_first: true,
        }),
      });
      if (res.ok) applyFullState(await res.json());
    } finally {
      setLoadingAction(false);
    }
  };

  const handleSpeedChange = async (nextSpeed: number) => {
    setSpeedInput(nextSpeed);
    await fetch(`${API_BASE}/survey/speed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speed: nextSpeed }),
    });
  };

  const handleInjectFault = async (droneId: string) => {
    const res = await fetch(`${API_BASE}/fleet/${droneId}/fault`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      if (data.payload) applyFullState(data.payload);
    }
  };

  const handleIssueStatus = async (issueId: string, status: "verified" | "dismissed") => {
    const nextIssues = issues.map((i) => (i.id === issueId ? { ...i, status } : i));
    setIssues(nextIssues);
    const res = await fetch(`${API_BASE}/issues/${issueId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.routing) setRouting(data.routing);
    }
  };

  const handleRunAiTriage = async () => {
    setAiLoading(true);
    try {
      const res = await fetch(`${API_BASE}/ai/analyze`, { method: "POST" });
      if (res.ok) {
        setAiTriage(await res.json());
      } else {
        setStatusError(`AI Triage error (HTTP ${res.status})`);
      }
    } catch {
      setStatusError("Unable to reach CycloneSwarm AI service.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleAskAi = async (question: string) => {
    setQaLoading(true);
    try {
      const res = await fetch(`${API_BASE}/ai/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, lang: briefLang }),
      });
      if (res.ok) {
        const data: AiAskResponse = await res.json();
        setQaHistory((prev) => [data, ...prev]);
      } else {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        setQaHistory((prev) => [
          {
            question,
            answer: err.detail || "Unable to process request right now.",
            provider: "cycloneswarm-ai",
            model: "cycloneswarm-ai",
            latency_ms: 0,
            simulated: true,
          },
          ...prev,
        ]);
      }
    } catch {
      setQaHistory((prev) => [
        {
          question,
          answer: "Unable to reach CycloneSwarm AI backend.",
          provider: "cycloneswarm-ai",
          model: "cycloneswarm-ai",
          latency_ms: 0,
          simulated: true,
        },
        ...prev,
      ]);
    } finally {
      setQaLoading(false);
    }
  };

  const handleLoadSavedRun = async (id: string) => {
    const res = await fetch(`${API_BASE}/runs/${id}`);
    if (res.ok) {
      const data: FullStatePayload = await res.json();
      setScrubIndex(null);
      setReplayPlaying(false);
      applyFullState(data);
      setBriefing(buildLocalBriefing(data.snapshot, data.snapshot.issues, briefLang));
    }
  };

  const handleDeleteSavedRun = async (id: string) => {
    const res = await fetch(`${API_BASE}/runs/${id}`, { method: "DELETE" });
    if (res.ok) fetchRuns();
  };

  const handleSaveCurrentRun = async () => {
    const res = await fetch(`${API_BASE}/runs/save`, { method: "POST" });
    if (res.ok) fetchRuns();
  };

  const activeFrame =
    scrubIndex !== null && timelineFrames[scrubIndex] ? timelineFrames[scrubIndex] : null;

  const displayedScannedSet = useMemo(() => {
    if (activeFrame) {
      return new Set(scannedOrder.slice(0, activeFrame.scanned_count));
    }
    return new Set(scannedOrder);
  }, [activeFrame, scannedOrder]);

  const displayedDrones = useMemo(() => {
    if (!activeFrame) return drones;
    const byId = new Map(activeFrame.drones.map((fd) => [fd.id, fd]));
    return drones.map((d) => {
      const f = byId.get(d.id);
      return f
        ? {
            ...d,
            x: f.x,
            y: f.y,
            z: f.z,
            yaw_deg: f.yaw_deg,
            state: f.state,
            battery: f.battery,
            rotor_rpm: f.rotor_rpm ?? d.rotor_rpm,
          }
        : d;
    });
  }, [activeFrame, drones]);

  const displayedIssues = useMemo(() => {
    if (!activeFrame) return issues;
    const allowed = new Set(activeFrame.issue_ids);
    return issues.filter((i) => allowed.has(i.id));
  }, [activeFrame, issues]);

  const filteredIssues = useMemo(() => {
    return displayedIssues.filter((iss) => {
      if (onlyHighPriority && iss.priority !== 1) return false;
      if (onlyNeedsVerify && !iss.needs_verification) return false;
      if (typeFilter !== "all" && iss.type !== typeFilter) return false;
      return true;
    });
  }, [displayedIssues, onlyHighPriority, onlyNeedsVerify, typeFilter]);

  const selectedIssue = useMemo(
    () => displayedIssues.find((i) => i.id === selectedIssueId) || null,
    [displayedIssues, selectedIssueId]
  );

  return (
    <div className="studio-root">
      {/* Top Studio Header */}
      <header className="studio-header">
        <div className="header-left">
          <span className="brand-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
            </svg>
          </span>
          <span className="brand-name">CycloneSwarm</span>

          <div className="seg-group" role="group" aria-label="Viewport mode" style={{ marginLeft: 8 }}>
            {(["2d", "3d"] as const).map((vm) => (
              <button
                key={vm}
                className={`seg-btn ${viewMode === vm ? "active" : ""}`}
                onClick={() => setViewMode(vm)}
              >
                {vm === "2d" ? "2D Map" : "3D Twin"}
              </button>
            ))}
          </div>
        </div>

        <div className="header-controls">
          <select
            className="sb-select"
            aria-label="Drone fleet size"
            value={fleetInput}
            onChange={(e) => {
              const n = Number(e.target.value);
              setFleetInput(n);
              handleResetScenario(n);
            }}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} Drone{n > 1 ? "s" : ""}
              </option>
            ))}
          </select>

          <div className="seg-group" role="group" aria-label="Simulation speed">
            {[1, 2, 4].map((spd) => (
              <button
                key={spd}
                className={`seg-btn ${speedInput === spd ? "active" : ""}`}
                onClick={() => handleSpeedChange(spd)}
              >
                {spd}x
              </button>
            ))}
          </div>

          <button
            className="sb-btn"
            onClick={() => handleResetScenario(fleetInput)}
            disabled={loadingAction}
          >
            Reset
          </button>

          {snapshot?.status === "running" || snapshot?.status === "paused" ? (
            <button className="sb-btn sb-btn-primary" onClick={handlePauseResume} disabled={loadingAction}>
              {snapshot.status === "running" ? "Pause" : "Resume"}
            </button>
          ) : (
            <button className="sb-btn sb-btn-primary" onClick={handleStart} disabled={loadingAction}>
              Start Survey
            </button>
          )}

          <button
            className="sb-btn"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Toggle Light / Dark theme"
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>

          <button
            className={`sb-btn sb-btn-icon ${leftOpen ? "sb-btn-active" : ""}`}
            onClick={() => setLeftOpen((v) => !v)}
            title="Toggle Fleet Sidebar"
            aria-label="Toggle Fleet Sidebar"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
            </svg>
          </button>

          <button
            className={`sb-btn sb-btn-icon ${rightOpen ? "sb-btn-active" : ""}`}
            onClick={() => setRightOpen((v) => !v)}
            title="Toggle Inspector Sidebar"
            aria-label="Toggle Inspector Sidebar"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="15" y1="3" x2="15" y2="21" />
            </svg>
          </button>
        </div>
      </header>

      {statusError && (
        <div className="error-strip">
          <span>{statusError}</span>
          <button className="sb-btn sb-btn-sm" onClick={fetchState}>
            Retry
          </button>
        </div>
      )}

      {/* Full-bleed Edge-to-Edge 3-Pane Studio Workbench */}
      <div className="workbench">
        {leftOpen && (
          <>
            <FleetSidebar
              width={leftWidth}
              drones={displayedDrones}
              simStatus={snapshot?.status || "ready"}
              onInjectFault={handleInjectFault}
            />
            <div
              className={`resizer-v right-edge ${activeDrag === "left" ? "dragging" : ""}`}
              onPointerDown={(e) => beginDrag("left", e)}
              onDoubleClick={() => setLeftWidth(278)}
              title="Drag to resize fleet sidebar (double-click to reset)"
            />
          </>
        )}

        <main className="center-pane" ref={centerRef}>
          {/* Both 2D and 3D stay continuously mounted for zero-jerk cross-fade switching */}
          <div className="viewport-stack">
            <div
              className={`viewport-layer ${viewMode === "2d" ? "active" : "inactive"}`}
              aria-hidden={viewMode !== "2d"}
            >
              <SurveyMap
                mapData={mapData}
                scannedSet={displayedScannedSet}
                drones={displayedDrones}
                strips={snapshot?.strips ?? []}
                issues={filteredIssues}
                routing={routing}
                showRoutes={showRoutes}
                theme={theme}
                sensorRadiusM={snapshot?.sensor_radius_m ?? 3.8}
                selectedIssueId={selectedIssueId}
                onSelectIssue={(id) => {
                  setSelectedIssueId(id);
                  setRightOpen(true);
                  setRightTab("issues");
                }}
              />
            </div>

            <div
              className={`viewport-layer ${viewMode === "3d" ? "active" : "inactive"}`}
              aria-hidden={viewMode !== "3d"}
            >
              <Twin3DView
                mapData={mapData}
                drones={displayedDrones}
                issues={filteredIssues}
                routing={routing}
                showRoutes={showRoutes}
                theme={theme}
                selectedIssue={selectedIssue}
                focusTick={focusTick}
                sensorRadiusM={snapshot?.sensor_radius_m ?? 3.8}
              />
            </div>
          </div>

          <TimelineBar
            frames={timelineFrames}
            scrubIndex={scrubIndex}
            playing={replayPlaying}
            onScrub={(idx) => {
              setReplayPlaying(false);
              setScrubIndex(idx);
            }}
            onTogglePlay={() => {
              if (scrubIndex === null || scrubIndex >= timelineFrames.length - 1) {
                setScrubIndex(0);
              }
              setReplayPlaying((p) => !p);
            }}
          />
        </main>

        {rightOpen && (
          <>
            <div
              className={`resizer-v ${activeDrag === "right" ? "dragging" : ""}`}
              onPointerDown={(e) => beginDrag("right", e)}
              onDoubleClick={() => setRightWidth(410)}
              title="Drag to resize inspector sidebar (double-click to reset)"
            />
            <InspectorSidebar
              width={rightWidth}
              rightTab={rightTab}
              setRightTab={setRightTab}
              runId={snapshot?.run_id || "run-001"}
              issues={displayedIssues}
              filteredIssues={filteredIssues}
              onlyHighPriority={onlyHighPriority}
              setOnlyHighPriority={setOnlyHighPriority}
              onlyNeedsVerify={onlyNeedsVerify}
              setOnlyNeedsVerify={setOnlyNeedsVerify}
              typeFilter={typeFilter}
              setTypeFilter={setTypeFilter}
              selectedIssue={selectedIssue}
              selectedIssueId={selectedIssueId}
              setSelectedIssueId={setSelectedIssueId}
              onFocusIssue3D={(id) => {
                setSelectedIssueId(id);
                setFocusTick((t) => t + 1);
                setViewMode("3d");
              }}
              onIssueStatus={handleIssueStatus}
              briefLang={briefLang}
              setBriefLang={setBriefLang}
              briefing={briefing}
              onRefreshBriefing={() => fetchBriefing(briefLang, true)}
              aiTriage={aiTriage}
              aiLoading={aiLoading}
              onRunAiTriage={handleRunAiTriage}
              qaHistory={qaHistory}
              qaLoading={qaLoading}
              onAskAi={handleAskAi}
              routing={routing}
              showRoutes={showRoutes}
              setShowRoutes={setShowRoutes}
              runsData={runsData}
              onLoadSavedRun={handleLoadSavedRun}
              onDeleteSavedRun={handleDeleteSavedRun}
              onSaveCurrentRun={handleSaveCurrentRun}
            />
          </>
        )}
      </div>
    </div>
  );
}
