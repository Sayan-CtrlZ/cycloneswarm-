"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { DroneRecord, IssueRecord, RoutingSummary, ScenarioMapData } from "@/types/cyclone";

interface Twin3DViewProps {
  mapData: ScenarioMapData | null;
  drones: DroneRecord[];
  issues: IssueRecord[];
  routing?: RoutingSummary | null;
  showRoutes?: boolean;
  theme?: "dark" | "light";
  selectedIssue?: IssueRecord | null;
  focusTick?: number;
  sensorRadiusM: number;
}

const DRONE_HEX = [0x38bdf8, 0xf472b6, 0xa78bfa, 0x34d399, 0xfbbf24];

function floodTerrainZ(x: number, y: number, islands: { x: number; y: number; rx: number; ry: number; peak: number }[]): number {
  const cx = 22.0 + 7.2 * Math.sin(y * 0.07) + 2.4 * Math.cos(y * 0.13);
  if (x > cx) return Math.max(0.0, 0.25 - (x - cx) * 0.02);
  const ry = 3.0 + 6.5 * Math.sin(x * 0.08);
  const riverDist = Math.abs(y - ry);
  let z = 0.42;
  for (const isl of islands) {
    const norm = ((x - isl.x) / isl.rx) ** 2 + ((y - isl.y) / isl.ry) ** 2;
    if (norm < 1.35) {
      z = Math.max(z, 0.38 + isl.peak * Math.exp(-norm * 1.85));
    }
  }
  if (cx - x < 11.0) {
    const shelf = Math.max(0.0, (cx - x) / 11.0);
    z = Math.min(z, 0.15 + 0.5 * shelf);
  }
  if (riverDist < 5.6) {
    z = Math.min(z, 0.2 + (riverDist / 5.6) * 0.25);
  }
  return z;
}

interface DroneMeshBundle {
  root: THREE.Group;
  rotors: THREE.Group[];
  discs: THREE.Mesh[];
  cone: THREE.Mesh;
  groundRing: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  rotorAngle: number;
  rpm: number;
}

export default function Twin3DView({
  mapData,
  drones,
  issues,
  routing = null,
  showRoutes = true,
  theme = "dark",
  selectedIssue = null,
  focusTick = 0,
  sensorRadiusM,
}: Twin3DViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [camTarget, setCamTarget] = useState<string>("overview");
  const camTargetRef = useRef<string>("overview");
  camTargetRef.current = camTarget;

  const latestRef = useRef({ mapData, drones, issues, routing, showRoutes, theme, selectedIssue, sensorRadiusM });
  latestRef.current = { mapData, drones, issues, routing, showRoutes, theme, selectedIssue, sensorRadiusM };

  useEffect(() => {
    if (focusTick > 0 && selectedIssue) {
      setCamTarget("issue");
    }
  }, [focusTick, selectedIssue]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = Math.max(180, container.clientHeight || 430);

    const scene = new THREE.Scene();
    const bgDark = new THREE.Color(0x111111);
    const bgLight = new THREE.Color(0xdce8f2);
    scene.background = bgDark.clone();
    scene.fog = new THREE.FogExp2(0x111111, 0.004);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 400);
    camera.up.set(0, 0, 1);

    let orbitTheta = -Math.PI * 0.65;
    let orbitPhi = 0.68;
    let orbitDist = 82;
    const panTarget = new THREE.Vector3(-4, 0, 2);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xbbe6ff, 0x1e293b, 0.85));
    const sun = new THREE.DirectionalLight(0xfff7ed, 1.35);
    sun.position.set(35, -45, 55);
    sun.castShadow = true;
    scene.add(sun);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const routeGroup = new THREE.Group();
    scene.add(routeGroup);

    const waterMat = new THREE.MeshPhongMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.72,
      shininess: 85,
      specular: 0xbae6fd,
    });
    let waterMesh: THREE.Mesh | null = null;
    let builtSeed: number | null = null;
    let lastRouteSig = "";

    const rebuildWorld = (md: ScenarioMapData) => {
      while (worldGroup.children.length > 0) worldGroup.remove(worldGroup.children[0]);

      const geo = new THREE.PlaneGeometry(100, 80, 64, 52);
      const pos = geo.attributes.position;
      const colors: number[] = [];
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = floodTerrainZ(vx, vy, md.islands);
        pos.setZ(i, vz);
        if (vz > 1.15) {
          colors.push(0.46, 0.74, 0.36);
        } else if (vz > 0.86) {
          colors.push(0.76, 0.72, 0.52);
        } else {
          colors.push(0.18, 0.34, 0.42);
        }
      }
      geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const terrainMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
      terrainMesh.receiveShadow = true;
      worldGroup.add(terrainMesh);

      const wGeo = new THREE.PlaneGeometry(100, 80, 24, 20);
      waterMesh = new THREE.Mesh(wGeo, waterMat);
      waterMesh.position.z = 0.85;
      worldGroup.add(waterMesh);

      const roadPts = md.highway_polyline.map(
        ([hx, hy]) => new THREE.Vector3(hx, hy, Math.max(0.92, floodTerrainZ(hx, hy, md.islands) + 0.08))
      );
      const roadGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(roadPts), 48, 0.75, 6, false);
      const roadMesh = new THREE.Mesh(roadGeo, new THREE.MeshLambertMaterial({ color: 0x475569 }));
      worldGroup.add(roadMesh);

      const shGeo = new THREE.BoxGeometry(2.6, 2.2, 1.8);
      const roofGeo = new THREE.ConeGeometry(2.0, 0.9, 4);
      for (const sh of md.shelters) {
        const tz = floodTerrainZ(sh.x, sh.y, md.islands);
        const g = new THREE.Group();
        const body = new THREE.Mesh(shGeo, new THREE.MeshLambertMaterial({ color: 0xf1f5f9 }));
        body.position.z = 0.9;
        const roof = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
        roof.rotation.x = Math.PI / 2;
        roof.rotation.y = Math.PI / 4;
        roof.position.z = 2.25;
        g.add(body, roof);
        g.position.set(sh.x, sh.y, tz);
        worldGroup.add(g);
      }

      for (const br of md.bridges) {
        if (br.status === "broken") {
          for (let p = -2; p <= 2; p++) {
            const slab = new THREE.Mesh(
              new THREE.BoxGeometry(1.4, 2.0, 0.45),
              new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
            );
            slab.position.set(br.x + p * 0.9, br.y + p * 1.4, 0.95 + (p === 0 ? -0.3 : 0.25));
            slab.rotation.set(p * 0.14, p * 0.12, p * 0.2);
            worldGroup.add(slab);
          }
        } else {
          const intact = new THREE.Mesh(
            new THREE.BoxGeometry(2.2, 7.5, 0.5),
            new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
          );
          intact.position.set(br.x, br.y, 1.45);
          worldGroup.add(intact);
        }
      }

      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
      const crownMat = new THREE.MeshLambertMaterial({ color: 0x15803d });
      for (let idx = 0; idx < md.islands.length; idx++) {
        const isl = md.islands[idx];
        for (let k = 0; k < 3; k++) {
          const tx = isl.x + (k - 1) * 4.2;
          const ty = isl.y + ((idx + k) % 2 === 0 ? 3.0 : -3.0);
          const tz = floodTerrainZ(tx, ty, md.islands);
          if (tz < 1.0) continue;
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6), trunkMat);
          trunk.rotation.x = Math.PI / 2;
          trunk.position.set(tx, ty, tz + 1.3);
          const crown = new THREE.Mesh(new THREE.SphereGeometry(1.35, 8, 6), crownMat);
          crown.position.set(tx, ty, tz + 2.8);
          worldGroup.add(trunk, crown);
        }
      }
      builtSeed = md.seed;
    };

    const droneMeshes = new Map<string, DroneMeshBundle>();
    const createDroneMesh = (idx: number, radiusM: number): DroneMeshBundle => {
      const hex = DRONE_HEX[idx % DRONE_HEX.length];
      const root = new THREE.Group();

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.55, 0.24),
        new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 60 })
      );
      root.add(body);

      const nose = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 10, 10),
        new THREE.MeshBasicMaterial({ color: hex })
      );
      nose.position.set(0.5, 0, 0.05);
      root.add(nose);

      const armGeo = new THREE.BoxGeometry(1.65, 0.09, 0.06);
      const armMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const arm1 = new THREE.Mesh(armGeo, armMat);
      arm1.rotation.z = Math.PI / 4;
      const arm2 = new THREE.Mesh(armGeo, armMat);
      arm2.rotation.z = -Math.PI / 4;
      root.add(arm1, arm2);

      const rotors: THREE.Group[] = [];
      const discs: THREE.Mesh[] = [];
      const corners: [number, number][] = [
        [0.58, 0.58],
        [0.58, -0.58],
        [-0.58, 0.58],
        [-0.58, -0.58],
      ];
      const bladeGeo = new THREE.BoxGeometry(0.82, 0.08, 0.02);
      const bladeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      const discGeo = new THREE.CircleGeometry(0.44, 18);
      const discMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
      });

      for (const [cx, cy] of corners) {
        const motorMount = new THREE.Group();
        motorMount.position.set(cx, cy, 0.14);

        const rotorGrp = new THREE.Group();
        const bladeA = new THREE.Mesh(bladeGeo, bladeMat);
        const bladeB = new THREE.Mesh(bladeGeo, bladeMat);
        bladeB.rotation.z = Math.PI / 2;
        rotorGrp.add(bladeA, bladeB);

        const disc = new THREE.Mesh(discGeo, discMat.clone());
        disc.visible = false;

        motorMount.add(rotorGrp, disc);
        root.add(motorMount);
        rotors.push(rotorGrp);
        discs.push(disc);
      }

      const coneGeo = new THREE.ConeGeometry(radiusM, 7.6, 24, 1, true);
      const coneMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = -3.8;
      root.add(cone);

      const ringGeo = new THREE.RingGeometry(radiusM - 0.35, radiusM, 36);
      const ringMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      });
      const groundRing = new THREE.Mesh(ringGeo, ringMat);
      groundRing.position.z = 1.05;
      scene.add(groundRing);
      scene.add(root);

      return {
        root,
        rotors,
        discs,
        cone,
        groundRing,
        x: 0,
        y: 0,
        z: 2.2,
        yaw: 90,
        pitch: 0,
        roll: 0,
        rotorAngle: 0,
        rpm: 0,
      };
    };

    const issueGroup = new THREE.Group();
    scene.add(issueGroup);
    const issueMeshes = new Map<string, THREE.Mesh>();

    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      orbitTheta -= (e.clientX - prevX) * 0.008;
      orbitPhi = Math.max(0.18, Math.min(1.42, orbitPhi - (e.clientY - prevY) * 0.007));
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitDist = Math.max(20, Math.min(140, orbitDist + e.deltaY * 0.05));
    };
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const onResize = () => {
      const nw = Math.max(200, container.clientWidth || 720);
      const nh = Math.max(180, container.clientHeight || 430);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let lastNow = performance.now();
    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const {
        mapData: md,
        drones: drs,
        issues: issList,
        routing: rt,
        showRoutes: drawRoutes,
        theme: curTheme,
        selectedIssue: selIss,
        sensorRadiusM: radM,
      } = latestRef.current;

      const targetBg = curTheme === "light" ? bgLight : bgDark;
      scene.background = targetBg;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(targetBg);
      }

      if (md && builtSeed !== md.seed) {
        rebuildWorld(md);
        for (const m of issueMeshes.values()) issueGroup.remove(m);
        issueMeshes.clear();
      }

      // Sync 3D relief corridor lines
      const routeSig = drawRoutes && rt ? JSON.stringify(rt.shelter_routes.map((s) => `${s.status}:${s.path.length}`)) : "off";
      if (routeSig !== lastRouteSig) {
        lastRouteSig = routeSig;
        while (routeGroup.children.length > 0) routeGroup.remove(routeGroup.children[0]);
        if (drawRoutes && rt && md) {
          for (const sr of rt.shelter_routes) {
            if (sr.path.length < 2) continue;
            const pts = sr.path.map(
              ([rx, ry]) => new THREE.Vector3(rx, ry, Math.max(1.2, floodTerrainZ(rx, ry, md.islands) + 0.35))
            );
            const geo = new THREE.BufferGeometry().setFromPoints(pts);
            const mat = new THREE.LineBasicMaterial({
              color: sr.status === "DETOUR" ? 0xf59e0b : 0x22c55e,
            });
            routeGroup.add(new THREE.Line(geo, mat));
          }
        }
      }

      if (waterMesh) {
        waterMesh.position.z = 0.85 + Math.sin(now * 0.0018) * 0.035;
      }

      const alpha = 1 - Math.exp(-16 * dt);
      const liveIds = new Set<string>();
      drs.forEach((d, idx) => {
        liveIds.add(d.id);
        let bundle = droneMeshes.get(d.id);
        if (!bundle) {
          bundle = createDroneMesh(idx, radM);
          bundle.x = d.x;
          bundle.y = d.y;
          bundle.z = d.z;
          bundle.yaw = d.yaw_deg;
          droneMeshes.set(d.id, bundle);
        } else if (Math.hypot(d.x - bundle.x, d.y - bundle.y) > 22) {
          bundle.x = d.x;
          bundle.y = d.y;
          bundle.z = d.z;
        }

        bundle.x += (d.x - bundle.x) * alpha;
        bundle.y += (d.y - bundle.y) * alpha;
        bundle.z += (d.z - bundle.z) * alpha;

        const yawDiff = ((((d.yaw_deg - bundle.yaw) % 360) + 540) % 360) - 180;
        bundle.yaw += yawDiff * alpha;
        bundle.pitch += ((d.pitch_deg ?? 0) - bundle.pitch) * alpha;
        bundle.roll += ((d.roll_deg ?? 0) - bundle.roll) * alpha;
        bundle.rpm += ((d.rotor_rpm ?? (d.state === "flying" ? 5400 : 0)) - bundle.rpm) * alpha;

        const spinSpeed = d.state === "flying" ? 36.0 : (bundle.rpm / 5400) * 36.0;
        bundle.rotorAngle += spinSpeed * dt;

        bundle.root.position.set(bundle.x, bundle.y, bundle.z);
        bundle.root.rotation.set(
          THREE.MathUtils.degToRad(bundle.roll),
          THREE.MathUtils.degToRad(bundle.pitch),
          THREE.MathUtils.degToRad(bundle.yaw),
          "ZYX"
        );

        bundle.rotors.forEach((rot, rIdx) => {
          rot.rotation.z = bundle!.rotorAngle * (rIdx % 2 === 0 ? 1 : -1);
          bundle!.discs[rIdx].visible = bundle!.rpm > 80;
        });

        const airborne = d.state === "flying" || bundle.z > 3.2;
        bundle.cone.visible = airborne;
        bundle.groundRing.visible = airborne;
        bundle.groundRing.position.set(bundle.x, bundle.y, 1.02);
      });

      for (const [id, b] of Array.from(droneMeshes.entries())) {
        if (!liveIds.has(id)) {
          scene.remove(b.root);
          scene.remove(b.groundRing);
          droneMeshes.delete(id);
        }
      }

      const issIds = new Set(issList.map((i) => i.id));
      for (const [id, m] of Array.from(issueMeshes.entries())) {
        if (!issIds.has(id)) {
          issueGroup.remove(m);
          issueMeshes.delete(id);
        }
      }
      for (const iss of issList) {
        let pin = issueMeshes.get(iss.id);
        const isSel = selIss?.id === iss.id;
        if (!pin) {
          const pinGeo = new THREE.OctahedronGeometry(0.85, 0);
          const pinMat = new THREE.MeshPhongMaterial({
            color: iss.priority === 1 ? 0xef4444 : 0xf59e0b,
            emissive: iss.priority === 1 ? 0x991b1b : 0x78350f,
          });
          pin = new THREE.Mesh(pinGeo, pinMat);
          pin.position.set(iss.x, iss.y, 3.2);
          issueGroup.add(pin);
          issueMeshes.set(iss.id, pin);
        }
        pin.scale.setScalar(isSel ? 1.55 : iss.status === "dismissed" ? 0.55 : 1.0);
        pin.rotation.z = now * 0.0022;
        pin.position.z = (isSel ? 4.2 : 3.0) + Math.sin(now * 0.004 + iss.x) * 0.35;
      }

      const targetMode = camTargetRef.current;
      if (targetMode === "issue" && selIss) {
        panTarget.lerp(new THREE.Vector3(selIss.x, selIss.y, 2.5), alpha);
      } else if (targetMode !== "overview" && drs.some((d) => d.id === targetMode)) {
        const b = droneMeshes.get(targetMode);
        if (b) panTarget.lerp(new THREE.Vector3(b.x, b.y, b.z * 0.55), alpha);
      } else {
        panTarget.lerp(new THREE.Vector3(-4, 0, 2), alpha);
      }

      const cx = panTarget.x + orbitDist * Math.cos(orbitPhi) * Math.cos(orbitTheta);
      const cy = panTarget.y + orbitDist * Math.cos(orbitPhi) * Math.sin(orbitTheta);
      const cz = panTarget.z + orbitDist * Math.sin(orbitPhi);
      camera.position.set(cx, cy, Math.max(4, cz));
      camera.lookAt(panTarget);

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, []);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: theme === "light" ? "#dce8f2" : "#111111" }}>
      <div
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          zIndex: 4,
          display: "flex",
          gap: 10,
          alignItems: "center",
          background: "var(--surface-100)",
          border: "1px solid var(--border-strong)",
          padding: "6px 12px",
          borderRadius: 8,
          color: "var(--text)",
          fontSize: 13,
          opacity: 0.94,
        }}
      >
        <span style={{ fontWeight: 600 }}>3D Twin</span>
        <select
          className="sb-select sb-select-sm"
          aria-label="3D Camera Target"
          value={camTarget}
          onChange={(e) => setCamTarget(e.target.value)}
        >
          <option value="overview">Full Coast</option>
          {drones.map((d, i) => (
            <option key={d.id} value={d.id}>
              Chase D{i + 1}
            </option>
          ))}
          {selectedIssue && <option value="issue">Issue ({selectedIssue.grid_ref})</option>}
        </select>
        <span style={{ color: "var(--text-muted)", fontSize: 12 }}>Drag to orbit · Scroll to zoom</span>
      </div>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}
