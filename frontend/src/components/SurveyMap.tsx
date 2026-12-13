"use client";

import React, { useEffect, useRef, useState } from "react";
import type { DroneRecord, IssueRecord, RoutingSummary, ScenarioMapData, StripBound } from "@/types/cyclone";

interface SurveyMapProps {
  mapData: ScenarioMapData | null;
  scannedSet: Set<number>;
  drones: DroneRecord[];
  strips: StripBound[];
  issues: IssueRecord[];
  routing?: RoutingSummary | null;
  showRoutes?: boolean;
  theme?: "dark" | "light";
  sensorRadiusM: number;
  selectedIssueId: string | null;
  onSelectIssue: (id: string) => void;
}

const WORLD_X_MIN = -50;
const WORLD_X_MAX = 50;
const WORLD_Y_MIN = -40;
const WORLD_Y_MAX = 40;
const DRONE_COLORS = ["#38bdf8", "#f472b6", "#a78bfa", "#34d399", "#fbbf24"];

interface SmoothDrone {
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  rotorAngle: number;
  rotorRpm: number;
  trail: [number, number][];
}

function lerpAngleDeg(curr: number, target: number, alpha: number): number {
  const diff = ((((target - curr) % 360) + 540) % 360) - 180;
  return curr + diff * alpha;
}

export default function SurveyMap({
  mapData,
  scannedSet,
  drones,
  strips,
  issues,
  routing = null,
  showRoutes = true,
  theme = "dark",
  sensorRadiusM,
  selectedIssueId,
  onSelectIssue,
}: SurveyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plotBoundsRef = useRef({ padL: 30, padT: 26, plotW: 800, plotH: 640 });
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; title: string; sub: string } | null>(null);

  const latestRef = useRef({
    mapData,
    scannedSet,
    drones,
    strips,
    issues,
    routing,
    showRoutes,
    theme,
    sensorRadiusM,
    selectedIssueId,
  });
  latestRef.current = {
    mapData,
    scannedSet,
    drones,
    strips,
    issues,
    routing,
    showRoutes,
    theme,
    sensorRadiusM,
    selectedIssueId,
  };

  const smoothRef = useRef<Map<string, SmoothDrone>>(new Map());
  const issueSeenTimeRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const syncSize = () => {
      const w = Math.max(240, Math.floor(container.clientWidth));
      const h = Math.max(180, Math.floor(container.clientHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const canvas = canvasRef.current;
      const {
        mapData: md,
        scannedSet: scanned,
        drones: drs,
        strips: sts,
        issues: issList,
        routing: rt,
        showRoutes: drawRoutes,
        theme: curTheme,
        sensorRadiusM: radM,
        selectedIssueId: selId,
      } = latestRef.current;

      const isLight = curTheme === "light";

      if (canvas && md) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const W = canvas.width / dpr;
          const H = canvas.height / dpr;
          const worldAspect = (WORLD_X_MAX - WORLD_X_MIN) / (WORLD_Y_MAX - WORLD_Y_MIN);
          const marginL = 32;
          const marginT = 28;
          const marginR = 20;
          const marginB = 34;
          const availW = Math.max(80, W - marginL - marginR);
          const availH = Math.max(64, H - marginT - marginB);
          let plotW = availW;
          let plotH = availW / worldAspect;
          if (plotH > availH) {
            plotH = availH;
            plotW = availH * worldAspect;
          }
          const padL = marginL + (availW - plotW) / 2;
          const padT = marginT + (availH - plotH) / 2;
          plotBoundsRef.current = { padL, padT, plotW, plotH };

          const scaleX = plotW / (WORLD_X_MAX - WORLD_X_MIN);
          const scaleY = plotH / (WORLD_Y_MAX - WORLD_Y_MIN);

          const toPx = (wx: number, wy: number): [number, number] => [
            padL + ((wx - WORLD_X_MIN) / (WORLD_X_MAX - WORLD_X_MIN)) * plotW,
            padT + ((WORLD_Y_MAX - wy) / (WORLD_Y_MAX - WORLD_Y_MIN)) * plotH,
          ];

          const smoothMap = smoothRef.current;
          const activeIds = new Set<string>();
          const alpha = 1 - Math.exp(-16 * dt);

          for (const d of drs) {
            activeIds.add(d.id);
            let s = smoothMap.get(d.id);
            if (!s || Math.hypot(d.x - s.x, d.y - s.y) > 20) {
              s = {
                x: d.x,
                y: d.y,
                z: d.z,
                yawDeg: d.yaw_deg,
                rotorAngle: d.rotor_angle || 0,
                rotorRpm: d.rotor_rpm || 0,
                trail: [[d.x, d.y]],
              };
              smoothMap.set(d.id, s);
            } else {
              s.x += (d.x - s.x) * alpha;
              s.y += (d.y - s.y) * alpha;
              s.z += (d.z - s.z) * alpha;
              s.yawDeg = lerpAngleDeg(s.yawDeg, d.yaw_deg, alpha);
              s.rotorRpm += ((d.rotor_rpm ?? (d.state === "flying" ? 5400 : 0)) - s.rotorRpm) * alpha;
              const spinRate = d.state === "flying" ? 26.0 : (s.rotorRpm / 5400) * 26.0;
              s.rotorAngle += spinRate * dt;

              const lastPt = s.trail[s.trail.length - 1];
              if (!lastPt || Math.hypot(s.x - lastPt[0], s.y - lastPt[1]) >= 0.45) {
                if (d.state === "flying") {
                  s.trail.push([s.x, s.y]);
                  if (s.trail.length > 75) s.trail.shift();
                }
              }
              if (d.state === "idle" && s.trail.length > 1) {
                s.trail = [[d.x, d.y]];
              }
            }
          }
          for (const k of Array.from(smoothMap.keys())) {
            if (!activeIds.has(k)) smoothMap.delete(k);
          }

          for (const iss of issList) {
            if (!issueSeenTimeRef.current.has(iss.id)) {
              issueSeenTimeRef.current.set(iss.id, now);
            }
          }

          // 1. Background + Bay of Bengal Sea
          ctx.fillStyle = isLight ? "#eef2f6" : "#121212";
          ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = "#0ea5e9";
          ctx.globalAlpha = isLight ? 0.16 : 0.24;
          ctx.fillRect(padL, padT, plotW, plotH);
          ctx.globalAlpha = 1.0;

          const nx = md.grid_nx;
          const cs = md.cell_size_m;
          const cellW = cs * scaleX + 0.6;
          const cellH = cs * scaleY + 0.6;

          const isElevated = (wx: number, wy: number): boolean => {
            for (const isl of md.islands) {
              const norm = ((wx - isl.x) / isl.rx) ** 2 + ((wy - isl.y) / isl.ry) ** 2;
              if (norm < 0.72) return true;
            }
            return false;
          };

          for (const idx of md.sea_cell_indices) {
            const iy = Math.floor(idx / nx);
            const ix = idx % nx;
            const [px, py] = toPx(WORLD_X_MIN + ix * cs, WORLD_Y_MIN + (iy + 1) * cs);
            ctx.fillStyle = isLight ? "#38bdf8" : "#1982c4";
            ctx.fillRect(px, py, cellW, cellH);
          }

          for (const idx of md.land_cell_indices) {
            const iy = Math.floor(idx / nx);
            const ix = idx % nx;
            const wx = WORLD_X_MIN + (ix + 0.5) * cs;
            const wy = WORLD_Y_MIN + (iy + 0.5) * cs;
            const [px, py] = toPx(WORLD_X_MIN + ix * cs, WORLD_Y_MIN + (iy + 1) * cs);
            if (scanned.has(idx)) {
              ctx.fillStyle = isElevated(wx, wy)
                ? isLight
                  ? "#22c55e"
                  : "#3ecf8e"
                : isLight
                  ? "#6ee7b7"
                  : "#2b7a78";
            } else {
              ctx.fillStyle = isLight ? "#cbd5e1" : "#1c1c1c";
            }
            ctx.fillRect(px, py, cellW, cellH);
          }

          // 2. Geographic splines
          const drawPoly = (pts: [number, number][], stroke: string, width: number, alphaVal = 1) => {
            if (pts.length < 2) return;
            ctx.save();
            ctx.globalAlpha = alphaVal;
            ctx.strokeStyle = stroke;
            ctx.lineWidth = width;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.beginPath();
            pts.forEach(([x, y], i) => {
              const [px, py] = toPx(x, y);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
            ctx.restore();
          };

          drawPoly(md.river_polyline, "#38bdf8", 4.5, 0.58);
          drawPoly(md.coast_polyline, isLight ? "#d97706" : "#fde68a", 2.2, 0.78);
          drawPoly(md.highway_polyline, isLight ? "#475569" : "#cbd5e1", 3.0, 0.65);

          // 2b. Live Relief Corridors (PRD G6)
          if (drawRoutes && rt) {
            for (const bc of rt.blocked_corridors) {
              const [ax, ay] = toPx(bc.from[0], bc.from[1]);
              const [bx, by] = toPx(bc.to[0], bc.to[1]);
              ctx.save();
              ctx.strokeStyle = "#ef4444";
              ctx.lineWidth = 2.5;
              ctx.setLineDash([5, 4]);
              ctx.globalAlpha = 0.85;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(bx, by);
              ctx.stroke();
              ctx.restore();
            }

            for (const sr of rt.shelter_routes) {
              if (sr.path.length < 2) continue;
              ctx.save();
              ctx.strokeStyle = sr.status === "DETOUR" ? "#f59e0b" : "#22c55e";
              ctx.lineWidth = sr.status === "DETOUR" ? 2.6 : 2.2;
              if (sr.status === "DETOUR") ctx.setLineDash([6, 4]);
              ctx.globalAlpha = 0.85;
              ctx.beginPath();
              sr.path.forEach(([x, y], i) => {
                const [px, py] = toPx(x, y);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              });
              ctx.stroke();
              ctx.restore();
            }

            // Staging Hub marker
            const [hx, hy] = toPx(rt.staging_hub[0], rt.staging_hub[1]);
            ctx.save();
            ctx.fillStyle = "#0ea5e9";
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(hx, hy, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = isLight ? "#0f172a" : "#f8fafc";
            ctx.font = "700 9px Inter, sans-serif";
            ctx.fillText("HUB", hx + 8, hy + 3);
            ctx.restore();
          }

          // Shelters with status rings + labels
          md.shelters.forEach((sh, sIdx) => {
            const [px, py] = toPx(sh.x, sh.y);
            const routeInfo = rt?.shelter_routes.find((r) => r.shelter_name === sh.name);
            const ringCol =
              routeInfo?.status === "ISOLATED"
                ? "#ef4444"
                : routeInfo?.status === "DETOUR"
                  ? "#f59e0b"
                  : "#22c55e";

            ctx.save();
            if (routeInfo) {
              ctx.strokeStyle = ringCol;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(px, py, 8, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.fillStyle = "#f8fafc";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 1.5;
            ctx.fillRect(px - 4, py - 4, 8, 8);
            ctx.strokeRect(px - 4, py - 4, 8, 8);

            ctx.fillStyle = isLight ? "#0f172a" : "#f1f5f9";
            ctx.font = "700 9px Inter, sans-serif";
            ctx.fillText(`S${sIdx + 1}`, px + 9, py - 5);
            ctx.restore();
          });

          for (const br of md.bridges) {
            const [px, py] = toPx(br.x, br.y);
            ctx.save();
            ctx.fillStyle = br.status === "broken" ? "#ef4444" : "#94a3b8";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 1.2;
            ctx.fillRect(px - 7, py - 3, 14, 6);
            ctx.strokeRect(px - 7, py - 3, 14, 6);
            ctx.restore();
          }

          // 3. Strips + curved planned lanes
          sts.forEach((st, idx) => {
            const [sx0, syTop] = toPx(st.x_min, WORLD_Y_MAX);
            const [sx1, syBot] = toPx(st.x_max, WORLD_Y_MIN);
            ctx.save();
            ctx.strokeStyle = DRONE_COLORS[idx % DRONE_COLORS.length];
            ctx.globalAlpha = 0.25;
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            ctx.strokeRect(sx0, syTop, sx1 - sx0, syBot - syTop);

            ctx.globalAlpha = 0.18;
            ctx.setLineDash([2, 4]);
            ctx.beginPath();
            st.waypoints.forEach(([wx, wy], i) => {
              const [px, py] = toPx(wx, wy);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
            ctx.restore();
          });

          // 4. Grid lines & A-J, 1-8 labels
          ctx.save();
          ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.12)" : "rgba(255, 255, 255, 0.08)";
          ctx.lineWidth = 1;
          ctx.fillStyle = isLight ? "#475569" : "#8f8f8f";
          ctx.font = "600 10px Inter, sans-serif";
          const cols = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
          for (let c = 0; c <= 10; c++) {
            const [px] = toPx(WORLD_X_MIN + c * 10, WORLD_Y_MAX);
            ctx.beginPath();
            ctx.moveTo(px, padT);
            ctx.lineTo(px, padT + plotH);
            ctx.stroke();
            if (c < 10) ctx.fillText(cols[c], px + (10 * scaleX) / 2 - 4, padT - 7);
          }
          for (let r = 0; r <= 8; r++) {
            const [, py] = toPx(WORLD_X_MIN, WORLD_Y_MAX - r * 10);
            ctx.beginPath();
            ctx.moveTo(padL, py);
            ctx.lineTo(padL + plotW, py);
            ctx.stroke();
            if (r < 8) ctx.fillText(String(r + 1), padL - 15, py + (10 * scaleY) / 2 + 3);
          }
          ctx.restore();

          // 5. Issue markers + discovery ripple pings
          for (const iss of issList) {
            const [px, py] = toPx(iss.x, iss.y);
            const isSelected = iss.id === selId;
            const isDismissed = iss.status === "dismissed";
            const color = iss.priority === 1 ? "#ef4444" : iss.priority === 2 ? "#f59e0b" : "#3b82f6";
            const letter = iss.priority === 1 ? "H" : iss.priority === 2 ? "M" : "L";

            const seenAt = issueSeenTimeRef.current.get(iss.id) ?? now;
            const ageS = (now - seenAt) / 1000;
            if (ageS < 1.6 && !isDismissed) {
              const prog = ageS / 1.6;
              ctx.save();
              ctx.beginPath();
              ctx.arc(px, py, 9 + prog * 22, 0, Math.PI * 2);
              ctx.strokeStyle = color;
              ctx.globalAlpha = 1 - prog;
              ctx.lineWidth = 2.2;
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            ctx.globalAlpha = isDismissed ? 0.35 : 1.0;
            if (isSelected) {
              ctx.beginPath();
              ctx.arc(px, py, 14, 0, Math.PI * 2);
              ctx.strokeStyle = isLight ? "#0f172a" : "#ffffff";
              ctx.lineWidth = 2.5;
              ctx.stroke();
            }
            ctx.fillStyle = color;
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(px, py, 8.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#ffffff";
            ctx.font = "800 10px Inter, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(letter, px, py + 0.5);

            if (iss.needs_verification && iss.status === "new") {
              ctx.fillStyle = "#fbbf24";
              ctx.strokeStyle = "#0f172a";
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(px + 7, py - 7, 4.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            ctx.restore();
          }

          // 6. Glowing flight trails + Animated 4-rotor quadcopters
          drs.forEach((d, idx) => {
            const s = smoothMap.get(d.id);
            if (!s) return;
            const col = d.state === "failed" ? "#ef4444" : DRONE_COLORS[idx % DRONE_COLORS.length];

            if (s.trail.length > 1) {
              ctx.save();
              ctx.strokeStyle = col;
              ctx.lineWidth = 2.2;
              ctx.lineCap = "round";
              ctx.lineJoin = "round";
              ctx.globalAlpha = d.state === "failed" ? 0.25 : 0.5;
              ctx.beginPath();
              s.trail.forEach(([tx, ty], ti) => {
                const [tpx, tpy] = toPx(tx, ty);
                if (ti === 0) ctx.moveTo(tpx, tpy);
                else ctx.lineTo(tpx, tpy);
              });
              ctx.stroke();
              ctx.restore();
            }

            const [px, py] = toPx(s.x, s.y);
            const radPx = radM * scaleX;

            if (d.state !== "failed") {
              ctx.save();
              ctx.beginPath();
              ctx.arc(px, py, radPx, 0, Math.PI * 2);
              ctx.fillStyle = col;
              ctx.globalAlpha = d.state === "flying" ? 0.14 : 0.05;
              ctx.fill();
              ctx.globalAlpha = 0.85;
              ctx.strokeStyle = col;
              ctx.lineWidth = 1.5;
              ctx.stroke();

              if (d.state === "flying") {
                const pulseFrac = (now / 1000 + idx * 0.27) % 1.0;
                ctx.beginPath();
                ctx.arc(px, py, radPx * pulseFrac, 0, Math.PI * 2);
                ctx.globalAlpha = (1 - pulseFrac) * 0.45;
                ctx.lineWidth = 1.2;
                ctx.stroke();
              }
              ctx.restore();
            }

            const altScale = 0.82 + ((s.z - 2.2) / 6.3) * 0.34;
            const ang = (-s.yawDeg * Math.PI) / 180;
            ctx.save();
            ctx.translate(px, py);

            const shadowOff = Math.max(2, (s.z - 2.0) * 1.1);
            ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
            ctx.beginPath();
            ctx.ellipse(shadowOff, shadowOff + 2, 7 * altScale, 5 * altScale, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.rotate(ang);
            ctx.scale(altScale, altScale);

            const arm = 9.5;
            ctx.strokeStyle = d.state === "failed" ? "#ef4444" : "#e2e8f0";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(-arm, -arm);
            ctx.lineTo(arm, arm);
            ctx.moveTo(-arm, arm);
            ctx.lineTo(arm, -arm);
            ctx.stroke();

            const motors: [number, number, number][] = [
              [arm, -arm, 1],
              [arm, arm, -1],
              [-arm, -arm, 1],
              [-arm, arm, -1],
            ];
            const bladeLen = 6.2;
            for (const [mx, my, dir] of motors) {
              ctx.save();
              ctx.translate(mx, my);
              if (s.rotorRpm > 50) {
                ctx.beginPath();
                ctx.arc(0, 0, bladeLen, 0, Math.PI * 2);
                ctx.fillStyle = "rgba(226, 232, 240, 0.22)";
                ctx.fill();
              }
              ctx.rotate(s.rotorAngle * dir);
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(-bladeLen, 0);
              ctx.lineTo(bladeLen, 0);
              ctx.stroke();
              ctx.restore();
            }

            ctx.fillStyle = "#0f172a";
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(6.5, 0);
            ctx.lineTo(-4.5, -3.5);
            ctx.lineTo(-4.5, 3.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = d.state === "flying" ? "#22c55e" : d.state === "failed" ? "#ef4444" : "#94a3b8";
            ctx.beginPath();
            ctx.arc(4.5, 0, 1.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.save();
            ctx.fillStyle = isLight ? "#0f172a" : "#ffffff";
            ctx.font = "700 11px Inter, sans-serif";
            const label = d.state === "failed" ? `D${idx + 1} [FAULT]` : `D${idx + 1} (${s.z.toFixed(1)}m)`;
            ctx.fillText(label, px + 14, py - 12);
            ctx.restore();
          });
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || issues.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    const { padL, padT, plotW, plotH } = plotBoundsRef.current;
    let bestId: string | null = null;
    let bestDist = 18;
    for (const iss of issues) {
      const px = padL + ((iss.x - WORLD_X_MIN) / (WORLD_X_MAX - WORLD_X_MIN)) * plotW;
      const py = padT + ((WORLD_Y_MAX - iss.y) / (WORLD_Y_MAX - WORLD_Y_MIN)) * plotH;
      const d = Math.hypot(cx - px, cy - py);
      if (d < bestDist) {
        bestDist = d;
        bestId = iss.id;
      }
    }
    if (bestId) onSelectIssue(bestId);
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !mapData) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const { padL, padT, plotW, plotH } = plotBoundsRef.current;

    for (const iss of issues) {
      const px = padL + ((iss.x - WORLD_X_MIN) / (WORLD_X_MAX - WORLD_X_MIN)) * plotW;
      const py = padT + ((WORLD_Y_MAX - iss.y) / (WORLD_Y_MAX - WORLD_Y_MIN)) * plotH;
      if (Math.hypot(cx - px, cy - py) < 14) {
        setHoverInfo({
          x: cx,
          y: cy,
          title: `${iss.title} (${iss.grid_ref}) · ${iss.priority_label}`,
          sub: `${iss.cause} · ${(iss.confidence * 100).toFixed(0)}% conf`,
        });
        return;
      }
    }

    for (const sh of mapData.shelters) {
      const px = padL + ((sh.x - WORLD_X_MIN) / (WORLD_X_MAX - WORLD_X_MIN)) * plotW;
      const py = padT + ((WORLD_Y_MAX - sh.y) / (WORLD_Y_MAX - WORLD_Y_MIN)) * plotH;
      if (Math.hypot(cx - px, cy - py) < 12) {
        const sr = routing?.shelter_routes.find((r) => r.shelter_name === sh.name);
        setHoverInfo({
          x: cx,
          y: cy,
          title: sh.name,
          sub: sr ? `${sr.status} · ${sr.note}` : "Cyclone Shelter",
        });
        return;
      }
    }

    setHoverInfo(null);
  };

  const isLight = theme === "light";

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: isLight ? "#eef2f6" : "#121212",
      }}
    >
      <div ref={containerRef} style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMove}
          onMouseLeave={() => setHoverInfo(null)}
          style={{ width: "100%", height: "100%", display: "block", cursor: issues.length ? "pointer" : "default" }}
          aria-label="Live post-cyclone coastal survey coverage map"
        />
        {hoverInfo && (
          <div
            style={{
              position: "absolute",
              left: Math.min(hoverInfo.x + 12, (containerRef.current?.clientWidth || 400) - 240),
              top: Math.max(8, hoverInfo.y - 46),
              pointerEvents: "none",
              background: "var(--surface-100)",
              border: "1px solid var(--border-strong)",
              borderRadius: 6,
              padding: "6px 10px",
              maxWidth: 240,
              zIndex: 8,
              boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text)" }}>{hoverInfo.title}</div>
            <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>{hoverInfo.sub}</div>
          </div>
        )}
      </div>

      <div className="map-key-bar" aria-label="Map Legend">
        <span className="map-key-label">Map Key</span>
        <span className="legend-item">
          <span className="legend-dot" style={{ background: isLight ? "#cbd5e1" : "#1c1c1c" }} /> Unsurveyed
        </span>
        <span className="legend-item">
          <span className="legend-dot" style={{ background: isLight ? "#22c55e" : "#3ecf8e" }} /> Surveyed
        </span>
        <span className="legend-item">
          <span className="legend-dot" style={{ background: isLight ? "#38bdf8" : "#1982c4" }} /> Sea
        </span>
        <span className="legend-item">
          <span className="legend-pin" style={{ background: "#ef4444" }}>H</span> High
        </span>
        <span className="legend-item">
          <span className="legend-pin" style={{ background: "#f59e0b" }}>M</span> Medium
        </span>
        {showRoutes && (
          <>
            <span className="legend-item">
              <span className="legend-line" style={{ background: "#22c55e" }} /> Clear Route
            </span>
            <span className="legend-item">
              <span className="legend-line-dashed" /> Detour
            </span>
          </>
        )}
      </div>
    </div>
  );
}
