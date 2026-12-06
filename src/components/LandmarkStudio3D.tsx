"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export type Hotspot3D = {
  label: string;
  detail: string;
  x: number;
  y: number;
  z: number;
};

export type Landmark3DBlueprint = {
  archetype: string;
  primary_color: string;
  accent_color: string;
  trim_color?: string;
  glow_color?: string;
  stories?: number;
  width_m?: number;
  depth_m?: number;
  height_m?: number;
  bays_cols?: number;
  mood?: string;
  hotspots?: Hotspot3D[];
};

export type StudioPlace = {
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  summary: string;
  photo_url?: string | null;
  photos?: string[];
  blueprint_3d?: Landmark3DBlueprint | null;
  order?: number;
  day?: number;
  time_slot?: string;
  distance_from_prev_km?: number;
  transit_minutes?: number;
  transit_mode?: string;
  guardrail_status?: "CLEAR" | "CAUTION" | "HUMAN_CHECK";
  guardrail_note?: string;
};

type StudioTab = "model3d" | "satellite3d" | "photos";

function buildProceduralLandmark(
  group: THREE.Group,
  bp: Landmark3DBlueprint,
  wireframe: boolean,
  isNight: boolean
) {
  const primary = new THREE.MeshStandardMaterial({
    color: bp.primary_color || "#d9736a",
    roughness: 0.68,
    metalness: bp.archetype === "lattice_tower" || bp.archetype === "spire_skyscraper" ? 0.55 : 0.12,
    wireframe,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: bp.accent_color || "#f6c28b",
    roughness: 0.45,
    metalness: 0.25,
    wireframe,
  });
  const trim = new THREE.MeshStandardMaterial({
    color: bp.trim_color || "#f8fafc",
    roughness: 0.5,
    metalness: 0.15,
    wireframe,
  });
  const windowGlow = new THREE.MeshStandardMaterial({
    color: bp.glow_color || "#fbbf24",
    emissive: new THREE.Color(bp.glow_color || "#fbbf24"),
    emissiveIntensity: isNight ? 1.4 : 0.45,
    roughness: 0.25,
    wireframe,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    roughness: 0.15,
    metalness: 0.65,
    transparent: true,
    opacity: 0.72,
    wireframe,
  });

  // Base granite plaza plinth
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.28, 32), new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.85,
    wireframe,
  }));
  plinth.position.y = -0.14;
  plinth.receiveShadow = true;
  group.add(plinth);

  const arch = (bp.archetype || "modern_pavilion").toLowerCase();

  if (arch === "stepped_sandstone_palace") {
    // 5-story Rajasthani honeycomb facade (Hawa Mahal / City Palace style)
    const tiers = [
      { w: 5.4, h: 1.0, d: 2.6, y: 0.5, cols: 9 },
      { w: 4.8, h: 0.95, d: 2.1, y: 1.48, cols: 7 },
      { w: 4.1, h: 0.9, d: 1.7, y: 2.4, cols: 7 },
      { w: 3.1, h: 0.85, d: 1.35, y: 3.25, cols: 5 },
      { w: 1.85, h: 0.85, d: 1.05, y: 4.05, cols: 3 },
    ];
    tiers.forEach((tier, tIdx) => {
      const body = new THREE.Mesh(new THREE.BoxGeometry(tier.w, tier.h, tier.d), primary);
      body.position.y = tier.y;
      body.castShadow = true;
      group.add(body);

      // White sandstone horizontal chhajja cornice
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(tier.w + 0.24, 0.1, tier.d + 0.24), trim);
      ledge.position.y = tier.y + tier.h / 2;
      group.add(ledge);

      // Front & Back Jharokha semi-hexagonal bay windows
      for (let c = 0; c < tier.cols; c++) {
        const x = -tier.w * 0.41 + (c * (tier.w * 0.82)) / Math.max(1, tier.cols - 1);
        const bay = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, tier.h * 0.65, 6), accent);
        bay.position.set(x, tier.y, tier.d / 2 + 0.08);
        group.add(bay);

        const win = new THREE.Mesh(new THREE.BoxGeometry(0.16, tier.h * 0.36, 0.06), windowGlow);
        win.position.set(x, tier.y, tier.d / 2 + 0.21);
        group.add(win);

        // Curved bangla cupola on alternating upper bays
        if (tIdx >= 1 && (c % 2 === 0 || tIdx === tiers.length - 1)) {
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
            accent
          );
          dome.position.set(x, tier.y + tier.h / 2 + 0.04, tier.d / 2 + 0.06);
          group.add(dome);
        }
      }
    });

    // Rear courtyard garden pool & entry portico so back 180° view is richly detailed
    const courtyard = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 1.8), trim);
    courtyard.position.set(0, 0.06, -1.65);
    group.add(courtyard);
    const pool = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.9), glass);
    pool.position.set(0, 0.07, -1.65);
    group.add(pool);
  } else if (arch === "hilltop_fort") {
    // Stepped hill plinth + sandstone fort ramparts + corner bastions + central Sheesh Mahal pavilion
    const hill = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.1, 0.75, 8), new THREE.MeshStandardMaterial({
      color: "#57534e",
      roughness: 0.9,
      wireframe,
    }));
    hill.position.y = 0.37;
    group.add(hill);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.5, 3.8), primary);
    wall.position.y = 1.45;
    group.add(wall);

    // 4 Corner Bastions with Chhatri domes
    const corners = [
      [-2.1, -1.8],
      [2.1, -1.8],
      [-2.1, 1.8],
      [2.1, 1.8],
    ];
    corners.forEach(([cx, cz]) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 2.2, 12), primary);
      tower.position.set(cx, 1.8, cz);
      group.add(tower);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), accent);
      dome.position.set(cx, 2.9, cz);
      group.add(dome);
    });

    // Central courtyard palace & arched gateway
    const innerPalace = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.7, 1.8), accent);
    innerPalace.position.set(0, 2.55, -0.2);
    group.add(innerPalace);
    const roofDome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), trim);
    roofDome.position.set(0, 3.4, -0.2);
    group.add(roofDome);

    const gate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.4), windowGlow);
    gate.position.set(0, 1.35, 1.9);
    group.add(gate);
  } else if (arch === "lattice_tower") {
    // 4 swept piers converging upward + 2 observation decks + illuminated spire (Eiffel / Tokyo Skytree)
    const corners = [
      [-1.3, -1.3],
      [1.3, -1.3],
      [-1.3, 1.3],
      [1.3, 1.3],
    ];
    corners.forEach(([cx, cz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.34, 2.5, 8), primary);
      leg.position.set(cx * 0.65, 1.2, cz * 0.65);
      leg.lookAt(new THREE.Vector3(0, 3.1, 0));
      leg.rotateX(Math.PI / 2);
      group.add(leg);
    });

    const deck1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 2.1), accent);
    deck1.position.y = 1.65;
    group.add(deck1);

    const midShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 1.85, 4), primary);
    midShaft.rotation.y = Math.PI / 4;
    midShaft.position.y = 2.65;
    group.add(midShaft);

    const deck2 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 0.28, 16), windowGlow);
    deck2.position.y = 3.55;
    group.add(deck2);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.32, 2.0, 12), trim);
    spire.position.y = 4.6;
    group.add(spire);
  } else if (arch === "spire_skyscraper") {
    // Bundled setback skyscraper (Burj Khalifa style)
    const wingOffsets = [
      [0, 0.9],
      [-0.78, -0.45],
      [0.78, -0.45],
    ];
    const wingHeights = [2.4, 3.1, 2.0];
    wingOffsets.forEach(([wx, wz], idx) => {
      const wing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, wingHeights[idx], 8), primary);
      wing.position.set(wx, wingHeights[idx] / 2, wz);
      group.add(wing);
    });

    const tierHeights = [1.8, 1.5, 1.3, 1.1];
    let currentY = 1.6;
    tierHeights.forEach((h, i) => {
      const radius = 0.65 - i * 0.13;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius, h, 12), i % 2 === 0 ? glass : primary);
      col.position.y = currentY + h / 2;
      group.add(col);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.94, 0.03, 6, 20), windowGlow);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = currentY + h;
      group.add(ring);
      currentY += h * 0.85;
    });

    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.12, 1.4, 8), accent);
    needle.position.y = currentY + 0.65;
    group.add(needle);
  } else if (arch === "modern_frame") {
    // Monumental twin pillars + skybridge span (Dubai Frame / Patrika Gate)
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 4.1, 0.85), primary);
    leftPillar.position.set(-1.35, 2.05, 0);
    group.add(leftPillar);

    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 4.1, 0.85), primary);
    rightPillar.position.set(1.35, 2.05, 0);
    group.add(rightPillar);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.65, 0.95), accent);
    crown.position.set(0, 4.2, 0);
    group.add(crown);

    const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.3, 0.98), windowGlow);
    bridgeGlass.position.set(0, 4.2, 0);
    group.add(bridgeGlass);

    const pool = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 2.4), glass);
    pool.position.set(0, 0.06, 0.7);
    group.add(pool);
  } else if (arch === "glass_pyramid_museum") {
    // U-shaped limestone museum wings + glowing central glass pyramid (Louvre)
    const backWing = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.35, 1.15), primary);
    backWing.position.set(0, 0.68, -1.6);
    group.add(backWing);

    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 2.8), primary);
    leftWing.position.set(-2.05, 0.68, -0.35);
    group.add(leftWing);

    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 2.8), primary);
    rightWing.position.set(2.05, 0.68, -0.35);
    group.add(rightWing);

    const pyramid = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.55, 4), glass);
    pyramid.rotation.y = Math.PI / 4;
    pyramid.position.set(0, 0.78, 0.55);
    group.add(pyramid);

    const coreGlow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.0, 4), windowGlow);
    coreGlow.rotation.y = Math.PI / 4;
    coreGlow.position.set(0, 0.5, 0.55);
    group.add(coreGlow);
  } else if (arch === "pagoda_shrine") {
    // Three-tiered curved-eaves sanctuary + front torii pillars
    for (let t = 0; t < 3; t++) {
      const scale = 1 - t * 0.22;
      const yBase = 0.65 + t * 1.15;
      const hall = new THREE.Mesh(new THREE.BoxGeometry(2.6 * scale, 0.85, 2.2 * scale), primary);
      hall.position.y = yBase;
      group.add(hall);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.2 * scale, 0.52, 4), accent);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = yBase + 0.62;
      group.add(roof);
    }
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.1, 1.0, 8), trim);
    finial.position.y = 4.25;
    group.add(finial);

    // Torii entry gate in foreground
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.3, 8), primary);
    postL.position.set(-0.65, 0.65, 1.85);
    group.add(postL);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.3, 8), primary);
    postR.position.set(0.65, 0.65, 1.85);
    group.add(postR);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.18), accent);
    lintel.position.set(0, 1.3, 1.85);
    group.add(lintel);
  } else {
    // classical_colonade / modern_pavilion
    const mainHall = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.75, 2.7), primary);
    mainHall.position.y = 0.9;
    group.add(mainHall);

    for (let c = -3; c <= 3; c++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 1.65, 10), trim);
      col.position.set(c * 0.6, 0.85, 1.48);
      group.add(col);
    }
    const pediment = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 4.6, 3), accent);
    pediment.rotation.z = Math.PI / 2;
    pediment.position.set(0, 2.1, 0.1);
    group.add(pediment);

    const rotunda = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    rotunda.position.set(0, 2.15, -0.1);
    group.add(rotunda);
  }
}

export default function LandmarkStudio3D({ place }: { place: StudioPlace }) {
  const [tab, setTab] = useState<StudioTab>("model3d");
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const [activeHotspotIdx, setActiveHotspotIdx] = useState<number>(0);
  const [photoIdx, setPhotoIdx] = useState<number>(0);
  const [satelliteSpin, setSatelliteSpin] = useState(true);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const satMountRef = useRef<HTMLDivElement | null>(null);

  const bp: Landmark3DBlueprint = place.blueprint_3d || {
    archetype: "modern_pavilion",
    primary_color: "#475569",
    accent_color: "#10b981",
    hotspots: [],
  };
  const hotspots = bp.hotspots || [];
  const photos = (place.photos && place.photos.length > 0
    ? place.photos
    : place.photo_url
    ? [place.photo_url]
    : []
  ).filter(Boolean);

  useEffect(() => {
    setPhotoIdx(0);
    setActiveHotspotIdx(0);
  }, [place.name]);

  // Mount Three.js 360° Rotating Architectural Canvas
  useEffect(() => {
    if (tab !== "model3d") return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const width = mount.clientWidth || 560;
    const height = mount.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(nightMode ? "#030712" : "#0b1324");

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(5.4, 3.8, 6.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 1.75, 0);
    controls.minDistance = 3.2;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.65;

    // Architectural studio lighting
    const ambient = new THREE.AmbientLight(nightMode ? 0x64748b : 0xfef3c7, nightMode ? 0.7 : 1.15);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight(nightMode ? 0x93c5fd : 0xfffbeb, nightMode ? 1.4 : 2.1);
    sun.position.set(6, 10, 5);
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0x38bdf8, 0.75);
    fill.position.set(-6, 3, -5);
    scene.add(fill);

    // Architectural Grid Ring
    const grid = new THREE.GridHelper(14, 18, 0x1e293b, 0x0f172a);
    grid.position.y = -0.28;
    scene.add(grid);

    const landmarkGroup = new THREE.Group();
    buildProceduralLandmark(landmarkGroup, bp, wireframe, nightMode);
    scene.add(landmarkGroup);

    // Add glowing 3D Hotspot Spheres directly onto architectural points
    hotspots.forEach((hs, idx) => {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 16, 16),
        new THREE.MeshBasicMaterial({
          color: idx === activeHotspotIdx ? 0x10b981 : 0xfbbf24,
        })
      );
      marker.position.set(hs.x, hs.y, hs.z);
      scene.add(marker);
    });

    let frameId = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      controls.autoRotate = autoRotate;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!mount) return;
      const w = mount.clientWidth || 560;
      const h = mount.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(frameId);
      controls.dispose();
      renderer.dispose();
      if (mount) mount.innerHTML = "";
    };
  }, [tab, place.name, bp, autoRotate, wireframe, nightMode, activeHotspotIdx, hotspots]);

  // Mount Live Satellite 360° Aerial Orbit around the actual GPS building coordinates
  useEffect(() => {
    if (tab !== "satellite3d") return;
    const mount = satMountRef.current;
    if (!mount) return;

    const map = new maplibregl.Map({
      container: mount,
      style: {
        version: 8,
        sources: {
          sat: {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
          },
        },
        layers: [{ id: "sat-layer", type: "raster", source: "sat", minzoom: 0, maxzoom: 19 }],
      },
      center: [place.longitude, place.latitude],
      zoom: 17.5,
      pitch: 62,
      bearing: 0,
      attributionControl: false,
    });

    new maplibregl.Marker({ color: "#10b981" })
      .setLngLat([place.longitude, place.latitude])
      .addTo(map);

    let frameId = 0;
    let bearing = 0;
    const orbit = () => {
      if (satelliteSpin) {
        bearing = (bearing + 0.25) % 360;
        map.setBearing(bearing);
      }
      frameId = requestAnimationFrame(orbit);
    };
    map.on("load", () => {
      frameId = requestAnimationFrame(orbit);
    });

    return () => {
      cancelAnimationFrame(frameId);
      map.remove();
    };
  }, [tab, place.latitude, place.longitude, satelliteSpin]);

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/90 shadow-2xl">
      {/* Studio Mode Switcher Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab("model3d")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === "model3d"
                ? "bg-emerald-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            360° 3D Architecture
          </button>
          <button
            type="button"
            onClick={() => setTab("satellite3d")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === "satellite3d"
                ? "bg-sky-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            Satellite 3D Orbit
          </button>
          <button
            type="button"
            onClick={() => setTab("photos")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === "photos"
                ? "bg-amber-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            Real Photos ({photos.length})
          </button>
        </div>

        <span className="text-[11px] text-slate-400">
          {tab === "model3d"
            ? "Drag to spin 360° · Scroll to zoom"
            : tab === "satellite3d"
            ? `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`
            : "Verified Wikimedia Commons"}
        </span>
      </div>

      {/* Viewport */}
      <div className="relative h-[340px] sm:h-[370px] w-full bg-slate-950">
        {tab === "model3d" && (
          <>
            <div ref={canvasMountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
            <div className="absolute right-3 top-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className="rounded-lg border border-slate-700 bg-slate-950/85 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur"
              >
                {autoRotate ? "Pause Spin" : "Spin 360°"}
              </button>
              <button
                type="button"
                onClick={() => setNightMode((v) => !v)}
                className="rounded-lg border border-slate-700 bg-slate-950/85 px-2.5 py-1 text-[11px] font-semibold text-amber-300 backdrop-blur"
              >
                {nightMode ? "Day Light" : "Night Glow"}
              </button>
              <button
                type="button"
                onClick={() => setWireframe((v) => !v)}
                className="rounded-lg border border-slate-700 bg-slate-950/85 px-2.5 py-1 text-[11px] font-semibold text-sky-300 backdrop-blur"
              >
                {wireframe ? "Solid" : "Wireframe"}
              </button>
            </div>
            <div className="pointer-events-none absolute bottom-2.5 left-3 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-300">
              MCP 3D Model: <span className="font-mono text-emerald-300">{bp.archetype}</span>
            </div>
          </>
        )}

        {tab === "satellite3d" && (
          <>
            <div ref={satMountRef} className="h-full w-full" />
            <button
              type="button"
              onClick={() => setSatelliteSpin((s) => !s)}
              className="absolute right-3 top-3 rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-sky-300 backdrop-blur"
            >
              {satelliteSpin ? "Pause Aerial Orbit" : "Resume Aerial Orbit"}
            </button>
          </>
        )}

        {tab === "photos" && (
          <div className="relative flex h-full w-full items-center justify-center bg-slate-950">
            {photos.length > 0 ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photos[photoIdx] || photos[0]}
                  alt={`${place.name} angle ${photoIdx + 1}`}
                  className="h-full w-full object-cover"
                />
                {photos.length > 1 && (
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPhotoIdx((i) => (i - 1 + photos.length) % photos.length)}
                      className="rounded-lg bg-slate-950/85 px-3 py-1.5 text-xs font-bold text-white backdrop-blur"
                    >
                      ← Prev Angle
                    </button>
                    <span className="rounded-full bg-slate-950/85 px-3 py-1 text-xs font-semibold text-amber-300 backdrop-blur">
                      Photo {photoIdx + 1} / {photos.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPhotoIdx((i) => (i + 1) % photos.length)}
                      className="rounded-lg bg-slate-950/85 px-3 py-1.5 text-xs font-bold text-white backdrop-blur"
                    >
                      Next Angle →
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="px-6 text-center text-xs text-slate-400">
                No external photo URL returned for this spot — switch to 360° 3D Architecture or Satellite Orbit above.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Landmark Metadata & Clickable 3D Hotspots */}
      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-sky-400">
              {place.category}
              {place.day ? ` · Day ${place.day} (${place.time_slot})` : " · City Premium Landmark"}
            </div>
            <h3 className="text-xl font-bold text-white">{place.name}</h3>
          </div>
          {place.guardrail_status && (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {place.guardrail_status}
            </span>
          )}
        </div>

        <p className="text-sm leading-relaxed text-slate-300">{place.summary}</p>

        {/* Thumbnail Strip so real photos stay visible right under the 3D model too */}
        {photos.length > 0 && tab !== "photos" && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {photos.map((url, idx) => (
              <button
                key={url}
                type="button"
                onClick={() => {
                  setPhotoIdx(idx);
                  setTab("photos");
                }}
                className="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-700 hover:border-amber-400"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`${place.name} ${idx + 1}`} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* 3D Architectural Hotspots */}
        {hotspots.length > 0 && (
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/85 p-3">
            <div className="flex flex-wrap gap-1.5">
              {hotspots.map((hs, idx) => (
                <button
                  key={hs.label}
                  type="button"
                  onClick={() => {
                    setActiveHotspotIdx(idx);
                    setTab("model3d");
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    activeHotspotIdx === idx
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/50"
                      : "bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-600"
                  }`}
                >
                  {hs.label}
                </button>
              ))}
            </div>
            {hotspots[activeHotspotIdx] && (
              <p className="text-xs text-slate-300">{hotspots[activeHotspotIdx].detail}</p>
            )}
          </div>
        )}

        <div className="flex items-center justify-between pt-1 text-xs text-slate-400">
          <span>
            {place.order && place.order > 1
              ? `+${place.distance_from_prev_km} km (${place.transit_minutes} min ${place.transit_mode})`
              : place.guardrail_note || "Verified OpenStreetMap + Wikipedia coordinates"}
          </span>
          <a
            href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-sky-400 hover:text-sky-300"
          >
            Open on OSM ↗
          </a>
        </div>
      </div>
    </div>
  );
}
