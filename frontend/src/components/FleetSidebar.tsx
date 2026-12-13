"use client";

import React from "react";
import type { DroneRecord } from "@/types/cyclone";

const DRONE_COLORS = ["#38bdf8", "#f472b6", "#a78bfa", "#34d399", "#fbbf24"];

interface FleetSidebarProps {
  width: number;
  drones: DroneRecord[];
  simStatus: string;
  onInjectFault: (droneId: string) => void;
}

function droneStateBadgeClass(state: DroneRecord["state"]): string {
  if (state === "flying") return "badge badge-brand";
  if (state === "failed") return "badge badge-high";
  return "badge badge-neutral";
}

export default function FleetSidebar({
  width,
  drones,
  simStatus,
  onInjectFault,
}: FleetSidebarProps) {
  const healthyCount = drones.filter((d) => d.state !== "failed").length;

  return (
    <aside className="sidebar-pane" style={{ width }}>
      <div className="sidebar-section-header">
        <span>Fleet Telemetry</span>
        <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {drones.length} units
        </span>
      </div>

      <div className="sidebar-scroll">
        {drones.map((d, idx) => {
          const col = d.state === "failed" ? "#ef4444" : DRONE_COLORS[idx % DRONE_COLORS.length];
          const canFault = (simStatus === "running" || simStatus === "paused") && d.state === "flying" && healthyCount > 1;
          return (
            <div key={d.id} className="drone-row">
              <div className="drone-row-top">
                <div className="drone-id-wrap">
                  <span className="drone-swatch" style={{ background: col }} />
                  <span className="mono">{d.id}</span>
                  <span style={{ color: "var(--text-muted)", fontWeight: 400, fontSize: 12 }}>
                    Strip {d.strip}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span className={droneStateBadgeClass(d.state)}>{d.state}</span>
                  {canFault && (
                    <button
                      className="sb-btn sb-btn-sm"
                      style={{ color: "var(--danger)" }}
                      onClick={() => onInjectFault(d.id)}
                      title="Simulate drone failure and auto re-task remaining strip to healthy peers"
                    >
                      Fault
                    </button>
                  )}
                </div>
              </div>

              {d.reassigned_from && (
                <div style={{ fontSize: 10, color: "var(--brand)", fontWeight: 500 }}>
                  Re-tasked: covering {d.reassigned_from} strip
                </div>
              )}

              <div className="drone-meta">
                <span>ALT {d.z.toFixed(1)}m</span>
                <span>{(d.rotor_rpm ?? 0).toFixed(0)} RPM</span>
                <span style={{ textAlign: "right" }}>BAT {d.battery.toFixed(0)}%</span>
              </div>

              <div className="battery-track">
                <div
                  className="battery-fill"
                  style={{
                    width: `${Math.max(0, Math.min(100, d.battery))}%`,
                    background: d.battery < 25 || d.state === "failed" ? "var(--danger)" : col,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
