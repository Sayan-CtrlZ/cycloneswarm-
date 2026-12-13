"use client";

import React, { useState } from "react";
import type {
  AiAskResponse,
  AiTriageResponse,
  BriefingResponse,
  IssueRecord,
  RoutingSummary,
  RunsListResponse,
} from "@/types/cyclone";
import { downloadIssuesCsv, formatDuration } from "@/utils/offlineHelpers";

export type InspectorTab = "issues" | "briefing" | "ai" | "ops";

interface InspectorSidebarProps {
  width: number;
  rightTab: InspectorTab;
  setRightTab: (t: InspectorTab) => void;
  runId: string;
  issues: IssueRecord[];
  filteredIssues: IssueRecord[];
  onlyHighPriority: boolean;
  setOnlyHighPriority: React.Dispatch<React.SetStateAction<boolean>>;
  onlyNeedsVerify: boolean;
  setOnlyNeedsVerify: React.Dispatch<React.SetStateAction<boolean>>;
  typeFilter: string;
  setTypeFilter: (v: string) => void;
  selectedIssue: IssueRecord | null;
  selectedIssueId: string | null;
  setSelectedIssueId: (id: string | null) => void;
  onFocusIssue3D: (id: string) => void;
  onIssueStatus: (id: string, status: "verified" | "dismissed") => void;
  briefLang: "en" | "hi" | "or";
  setBriefLang: (l: "en" | "hi" | "or") => void;
  briefing: BriefingResponse | null;
  onRefreshBriefing: () => void;
  aiTriage: AiTriageResponse | null;
  aiLoading: boolean;
  onRunAiTriage: () => void;
  qaHistory: AiAskResponse[];
  qaLoading: boolean;
  onAskAi: (question: string) => Promise<void>;
  routing: RoutingSummary | null;
  showRoutes: boolean;
  setShowRoutes: React.Dispatch<React.SetStateAction<boolean>>;
  runsData: RunsListResponse | null;
  onLoadSavedRun: (id: string) => void;
  onDeleteSavedRun: (id: string) => void;
  onSaveCurrentRun: () => void;
}

function priorityBadgeClass(priority: number): string {
  if (priority === 1) return "badge badge-high";
  if (priority === 2) return "badge badge-medium";
  return "badge badge-low";
}

function routeBadgeClass(status: string): string {
  if (status === "ISOLATED") return "badge badge-high";
  if (status === "DETOUR") return "badge badge-medium";
  return "badge badge-brand";
}

export default function InspectorSidebar({
  width,
  rightTab,
  setRightTab,
  runId,
  issues,
  filteredIssues,
  onlyHighPriority,
  setOnlyHighPriority,
  onlyNeedsVerify,
  setOnlyNeedsVerify,
  typeFilter,
  setTypeFilter,
  selectedIssue,
  selectedIssueId,
  setSelectedIssueId,
  onFocusIssue3D,
  onIssueStatus,
  briefLang,
  setBriefLang,
  briefing,
  onRefreshBriefing,
  aiTriage,
  aiLoading,
  onRunAiTriage,
  qaHistory,
  qaLoading,
  onAskAi,
  routing,
  showRoutes,
  setShowRoutes,
  runsData,
  onLoadSavedRun,
  onDeleteSavedRun,
  onSaveCurrentRun,
}: InspectorSidebarProps) {
  const [question, setQuestion] = useState("");
  const [speaking, setSpeaking] = useState(false);

  const toggleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    if (!briefing?.text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(briefing.text);
    utter.lang = briefLang === "hi" ? "hi-IN" : briefLang === "or" ? "or-IN" : "en-IN";
    utter.rate = 0.98;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || qaLoading) return;
    setQuestion("");
    await onAskAi(trimmed);
  };

  return (
    <aside className="sidebar-pane" style={{ width }}>
      <div className="pane-tabs">
        <button className={`pane-tab ${rightTab === "issues" ? "active" : ""}`} onClick={() => setRightTab("issues")}>
          <span>Issues</span>
          <span className="tab-count">{filteredIssues.length}</span>
        </button>
        <button className={`pane-tab ${rightTab === "briefing" ? "active" : ""}`} onClick={() => setRightTab("briefing")}>
          <span>Briefing</span>
        </button>
        <button className={`pane-tab ${rightTab === "ai" ? "active" : ""}`} onClick={() => setRightTab("ai")}>
          <span>AI Triage</span>
        </button>
        <button className={`pane-tab ${rightTab === "ops" ? "active" : ""}`} onClick={() => setRightTab("ops")}>
          <span>Routes &amp; Runs</span>
        </button>
      </div>

      {rightTab === "issues" && (
        <>
          <div className="filter-bar">
            <button
              className={`sb-btn sb-btn-sm ${onlyHighPriority ? "sb-btn-active" : ""}`}
              onClick={() => setOnlyHighPriority((v) => !v)}
            >
              High
            </button>
            <button
              className={`sb-btn sb-btn-sm ${onlyNeedsVerify ? "sb-btn-active" : ""}`}
              onClick={() => setOnlyNeedsVerify((v) => !v)}
              title="Confidence under 78%"
            >
              Verify?
            </button>
            <select
              className="sb-select sb-select-sm"
              style={{ flex: 1 }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All Types</option>
              <option value="bridge_damaged">Bridge damaged</option>
              <option value="power_line_down">Power line down</option>
              <option value="road_flooded">Road flooded</option>
              <option value="embankment_breach">Embankment breach</option>
              <option value="road_blocked">Road blocked</option>
              <option value="houses_damaged">Houses damaged</option>
            </select>
          </div>

          <div className="sidebar-scroll">
            {filteredIssues.length === 0 ? (
              <div style={{ padding: "24px 14px", color: "var(--text-muted)", fontSize: 13.5 }}>
                No matching issues detected yet.
              </div>
            ) : (
              filteredIssues.map((iss) => (
                <button
                  key={iss.id}
                  className={`issue-row ${selectedIssueId === iss.id ? "selected" : ""}`}
                  onClick={() => setSelectedIssueId(iss.id)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>
                      {iss.title}{" "}
                      <span className="mono" style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                        {iss.grid_ref}
                      </span>
                    </span>
                    <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
                      {iss.needs_verification && iss.status === "new" && (
                        <span className="badge badge-medium" title="Low confidence detection">
                          CHECK
                        </span>
                      )}
                      <span className={priorityBadgeClass(iss.priority)}>{iss.priority_label}</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>{iss.cause}</div>
                  <div
                    className="mono"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 11.5,
                      color: "var(--text-muted)",
                      marginTop: 2,
                    }}
                  >
                    <span>
                      {iss.drone_id} · T+{formatDuration(iss.elapsed_s)} · {(iss.confidence * 100).toFixed(0)}%
                    </span>
                    <span style={{ textTransform: "uppercase" }}>{iss.status}</span>
                  </div>
                </button>
              ))
            )}
          </div>

          {selectedIssue && (
            <div className="inspector-drawer">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>
                  {selectedIssue.title} ({selectedIssue.grid_ref})
                </span>
                <button
                  className="sb-btn sb-btn-ghost sb-btn-icon"
                  style={{ width: 28, height: 28 }}
                  onClick={() => setSelectedIssueId(null)}
                  aria-label="Close issue detail"
                >
                  ×
                </button>
              </div>
              <div className="mono" style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                {selectedIssue.landmark_name || "Coastal Sector"} · ({selectedIssue.x.toFixed(1)}m,{" "}
                {selectedIssue.y.toFixed(1)}m)
              </div>
              <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                <strong>Cause:</strong> {selectedIssue.cause}
              </div>
              {selectedIssue.recommended_action && (
                <div style={{ fontSize: 13.5, color: "var(--brand)" }}>
                  <strong>Action:</strong> {selectedIssue.recommended_action}
                </div>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <button
                  className="sb-btn sb-btn-sm sb-btn-primary"
                  onClick={() => onIssueStatus(selectedIssue.id, "verified")}
                >
                  Verify
                </button>
                <button
                  className="sb-btn sb-btn-sm"
                  onClick={() => onIssueStatus(selectedIssue.id, "dismissed")}
                >
                  Dismiss
                </button>
                <button
                  className="sb-btn sb-btn-sm"
                  onClick={() => onFocusIssue3D(selectedIssue.id)}
                >
                  Focus 3D
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {rightTab === "briefing" && (
        <>
          <div className="filter-bar" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <div className="seg-group">
              {(["en", "hi", "or"] as const).map((lang) => (
                <button
                  key={lang}
                  className={`seg-btn ${briefLang === lang ? "active" : ""}`}
                  onClick={() => setBriefLang(lang)}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button className="sb-btn sb-btn-sm" onClick={onRefreshBriefing}>
                Refresh
              </button>
              <button
                className={`sb-btn sb-btn-sm ${speaking ? "sb-btn-active" : ""}`}
                onClick={toggleSpeak}
                disabled={!briefing?.text}
                title="Read briefing aloud"
              >
                {speaking ? "Stop Audio" : "Read Aloud"}
              </button>
              <button
                className="sb-btn sb-btn-sm"
                onClick={() => downloadIssuesCsv(runId, issues)}
              >
                CSV
              </button>
              <button className="sb-btn sb-btn-sm" onClick={() => window.print()}>
                Print
              </button>
            </div>
          </div>

          <div className="sidebar-scroll">
            <div className="briefing-body">
              {briefing?.text ? (
                briefing.text
              ) : (
                <span style={{ color: "var(--text-muted)" }}>
                  Briefing generates automatically once issues are detected or the survey finishes.
                </span>
              )}
            </div>
          </div>
        </>
      )}

      {rightTab === "ai" && (
        <>
          <div className="filter-bar" style={{ justifyContent: "space-between" }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
              AI Crew Triage &amp; Commander Q&amp;A
            </span>
            <button
              className="sb-btn sb-btn-sm sb-btn-primary"
              onClick={onRunAiTriage}
              disabled={aiLoading}
            >
              {aiLoading ? "Analyzing..." : "Run AI Triage"}
            </button>
          </div>

          <div className="sidebar-scroll">
            <div className="panel-stack">
              {aiTriage ? (
                <>
                  <div className="ops-card">
                    <div className="ops-card-title">
                      <span>Executive Assessment</span>
                    </div>
                    <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{aiTriage.executive_summary}</div>
                  </div>

                  {aiTriage.immediate_actions.slice(0, 6).map((act) => (
                    <div key={`${act.rank}-${act.grid_ref}`} className="ops-card">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                          #{act.rank} · {act.issue_title} ({act.grid_ref})
                        </span>
                        <span className={act.priority === "HIGH" ? "badge badge-high" : "badge badge-medium"}>
                          {act.priority}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--brand)", fontWeight: 500 }}>{act.crew_unit}</div>
                      <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{act.ai_rationale || act.action}</div>
                    </div>
                  ))}
                </>
              ) : (
                <div className="ops-card">
                  <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                    Click <strong>Run AI Triage</strong> to generate a crew dispatch plan grounded in
                    current survey telemetry and shelter road status.
                  </div>
                </div>
              )}

              <div className="ops-card">
                <div className="ops-card-title">
                  <span>Ask CycloneSwarm AI</span>
                </div>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {[
                    "Which shelter is cut off?",
                    "What crew goes out first?",
                    "Summarize drone fleet health",
                  ].map((presetQ) => (
                    <button key={presetQ} className="chip-btn" onClick={() => submitQuestion(presetQ)}>
                      {presetQ}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitQuestion(question);
                  }}
                  style={{ display: "flex", gap: 6, marginTop: 4 }}
                >
                  <input
                    className="sb-input"
                    placeholder="Ask about shelters, priorities, or crews..."
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                  <button type="submit" className="sb-btn sb-btn-primary" disabled={qaLoading || !question.trim()}>
                    {qaLoading ? "..." : "Ask"}
                  </button>
                </form>

                {qaHistory.map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      borderTop: "1px solid var(--border)",
                      paddingTop: 8,
                      marginTop: 4,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text)" }}>Q: {item.question}</div>
                    <div style={{ fontSize: 13.5, color: "var(--text-secondary)", whiteSpace: "pre-wrap" }}>
                      {item.answer}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {rightTab === "ops" && (
        <>
          <div className="filter-bar" style={{ justifyContent: "space-between" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, cursor: "pointer" }}>
              <input type="checkbox" checked={showRoutes} onChange={(e) => setShowRoutes(e.target.checked)} />
              Show Relief Corridors on Map
            </label>
            <button className="sb-btn sb-btn-sm" onClick={onSaveCurrentRun}>
              Save Snapshot
            </button>
          </div>

          <div className="sidebar-scroll">
            <div className="panel-stack">
              <div className="ops-card-title" style={{ padding: "0 2px" }}>
                <span>Shelter Relief Corridors (PRD G6)</span>
                <span className="mono">
                  {routing ? `${routing.clear_count}/${routing.total_shelters} Clear` : "—"}
                </span>
              </div>

              {routing?.shelter_routes.map((sr) => (
                <div key={sr.shelter_name} className="ops-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {sr.shelter_name} ({sr.grid_ref})
                    </span>
                    <span className={routeBadgeClass(sr.status)}>{sr.status}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{sr.note}</div>
                  {sr.distance_m !== null && (
                    <div className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      Route length: {sr.distance_m.toFixed(1)}m from Staging Hub
                    </div>
                  )}
                </div>
              ))}

              <div className="ops-card-title" style={{ padding: "6px 2px 0" }}>
                <span>Fleet Speed Benchmark &amp; Saved Runs (SQLite)</span>
              </div>

              {runsData && Object.keys(runsData.fleet_benchmark_s).length > 0 && (
                <div className="ops-card">
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>Completed Coverage Time by Fleet Size</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {Object.entries(runsData.fleet_benchmark_s).map(([n, sec]) => (
                      <span key={n} className="badge badge-neutral">
                        {n} Drone{Number(n) > 1 ? "s" : ""}: {sec}s
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {!runsData || runsData.runs.length === 0 ? (
                <div className="ops-card" style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Complete a survey or click Save Snapshot to store runs for replay and fleet speed comparison.
                </div>
              ) : (
                runsData.runs.slice(0, 12).map((r) => (
                  <div key={r.id} className="ops-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                        {r.run_id} · seed:{r.seed} · {r.drone_count}D
                      </span>
                      <span className="badge badge-neutral">{r.coverage_pct.toFixed(0)}%</span>
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                      {r.elapsed_s.toFixed(1)}s sim · {r.issue_count} issues ({r.high_priority_count} high)
                    </div>
                    <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                      <button
                        className="sb-btn sb-btn-sm sb-btn-primary"
                        onClick={() => onLoadSavedRun(r.id)}
                      >
                        Replay Run
                      </button>
                      <button
                        className="sb-btn sb-btn-sm"
                        onClick={() => onDeleteSavedRun(r.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
