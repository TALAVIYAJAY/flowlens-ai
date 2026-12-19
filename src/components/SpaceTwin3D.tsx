"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type SpaceBusinessType = "cafe" | "ev_station" | "gym" | "pharmacy" | "retail_shop";
export type SpaceThemeId = "japandi" | "industrial" | "botanical" | "cyber";
export type CameraViewMode = "orbit" | "blueprint" | "eye";

export type SpaceThemeSpec = {
  id: SpaceThemeId;
  name: string;
  tagline: string;
  swatch: string[];
  floorKind: "wood" | "concrete" | "terrazzo" | "asphalt";
  wallColor: number;
  accentWallColor: number;
  accentHex: string;
  secondaryHex: string;
  counterColor: number;
  furnitureColor: number;
  metalColor: number;
  bgColor: number;
  fogColor: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  sunIntensity: number;
  sunColor: number;
  pendantColor: number;
  neonMode: boolean;
  brickFeature: boolean;
  buildoutMultiplier: number;
};

export const SPACE_THEMES: Record<SpaceThemeId, SpaceThemeSpec> = {
  japandi: {
    id: "japandi",
    name: "Japandi Minimalist",
    tagline: "Warm oak planks, cream plaster & golden globe pendants",
    swatch: ["#d9b99b", "#f3ede2", "#10b981"],
    floorKind: "wood",
    wallColor: 0xeae1d3,
    accentWallColor: 0x3b2f26,
    accentHex: "#f59e0b",
    secondaryHex: "#10b981",
    counterColor: 0xc9a57e,
    furnitureColor: 0x7c5a3e,
    metalColor: 0x2c2c2c,
    bgColor: 0x0b1120,
    fogColor: 0x0b1120,
    ambientIntensity: 0.72,
    hemiSky: 0xfff5e4,
    hemiGround: 0x4b3c2d,
    sunIntensity: 1.35,
    sunColor: 0xffe4b8,
    pendantColor: 0xffd28a,
    neonMode: false,
    brickFeature: false,
    buildoutMultiplier: 1.0,
  },
  industrial: {
    id: "industrial",
    name: "Industrial Roastery",
    tagline: "Raw concrete, exposed brick wall & amber steel beams",
    swatch: ["#64748b", "#9a4b32", "#f59e0b"],
    floorKind: "concrete",
    wallColor: 0x3d4450,
    accentWallColor: 0x8f4632,
    accentHex: "#f59e0b",
    secondaryHex: "#fb923c",
    counterColor: 0x2a2f36,
    furnitureColor: 0x5c4033,
    metalColor: 0x181c21,
    bgColor: 0x080c14,
    fogColor: 0x080c14,
    ambientIntensity: 0.58,
    hemiSky: 0xdbeafe,
    hemiGround: 0x2a201b,
    sunIntensity: 1.25,
    sunColor: 0xffd29d,
    pendantColor: 0xffa63a,
    neonMode: false,
    brickFeature: true,
    buildoutMultiplier: 1.08,
  },
  botanical: {
    id: "botanical",
    name: "Botanical Courtyard",
    tagline: "Ivory terrazzo, sage glass accents & lush indoor canopy",
    swatch: ["#e2e8f0", "#34d399", "#059669"],
    floorKind: "terrazzo",
    wallColor: 0xdce6df,
    accentWallColor: 0x2d5a47,
    accentHex: "#10b981",
    secondaryHex: "#38bdf8",
    counterColor: 0xefe9df,
    furnitureColor: 0xb08b63,
    metalColor: 0x334155,
    bgColor: 0x0a141c,
    fogColor: 0x0a141c,
    ambientIntensity: 0.85,
    hemiSky: 0xe6fff5,
    hemiGround: 0x354d3e,
    sunIntensity: 1.45,
    sunColor: 0xfff8e7,
    pendantColor: 0xbdfce1,
    neonMode: false,
    brickFeature: false,
    buildoutMultiplier: 1.12,
  },
  cyber: {
    id: "cyber",
    name: "Neon Night-Lounge",
    tagline: "Obsidian slate, emerald & cyan LED coves, bold futuristic trim",
    swatch: ["#0f172a", "#38bdf8", "#10b981"],
    floorKind: "asphalt",
    wallColor: 0x161f30,
    accentWallColor: 0x0d1526,
    accentHex: "#38bdf8",
    secondaryHex: "#10b981",
    counterColor: 0x111827,
    furnitureColor: 0x1e293b,
    metalColor: 0x94a3b8,
    bgColor: 0x04070f,
    fogColor: 0x04070f,
    ambientIntensity: 0.45,
    hemiSky: 0x38bdf8,
    hemiGround: 0x064e3b,
    sunIntensity: 0.85,
    sunColor: 0x93c5fd,
    pendantColor: 0x38bdf8,
    neonMode: true,
    brickFeature: false,
    buildoutMultiplier: 1.2,
  },
};

export type SpaceMetrics = {
  areaSqm: number;
  unitLabel: string;
  unitCount: number;
  walkwayCompliancePct: number;
  estimatedBuildoutUsd: number;
  estMonthlyRevenueUsd: number;
  adjustedBreakEvenMonths: number;
  aiLayoutTip: string;
};

export function computeSpaceMetrics(params: {
  businessType: SpaceBusinessType;
  width: number;
  length: number;
  height: number;
  themeId: SpaceThemeId;
  viabilityScore: number;
  saturationPct: number;
}): SpaceMetrics {
  const { businessType, width, length, height, themeId, viabilityScore, saturationPct } = params;
  const theme = SPACE_THEMES[themeId];
  const areaSqm = Math.round(width * length);
  const cols = Math.max(1, Math.floor((width - 1.6) / 2.4));
  const rows = Math.max(1, Math.floor((length - 3.6) / 2.3));

  let unitLabel = "Seats";
  let unitCount = 0;
  let baseCostPerSqm = 680;
  let revenuePerUnit = 420;

  if (businessType === "cafe") {
    unitLabel = "Cafe Seats";
    unitCount = cols * rows * 2 + Math.max(2, Math.floor(width / 2.5));
    baseCostPerSqm = 720;
    revenuePerUnit = 460;
  } else if (businessType === "ev_station") {
    unitLabel = "Fast-Charge Bays";
    unitCount = Math.max(2, Math.min(10, Math.floor((width - 1.2) / 2.8) * Math.max(1, Math.floor(length / 7.5))));
    baseCostPerSqm = 920;
    revenuePerUnit = 2400;
  } else if (businessType === "gym") {
    unitLabel = "Training Stations";
    unitCount = Math.max(4, Math.floor((width - 1.8) / 2.1) * Math.max(2, Math.floor((length - 2.6) / 2.6)));
    baseCostPerSqm = 650;
    revenuePerUnit = 980;
  } else if (businessType === "pharmacy") {
    unitLabel = "Display Gondolas";
    unitCount = Math.max(3, Math.floor((width - 1.6) / 2.2) * Math.max(2, Math.floor((length - 3.2) / 2.6)));
    baseCostPerSqm = 600;
    revenuePerUnit = 1650;
  } else {
    unitLabel = "Retail Display Pods";
    unitCount = Math.max(3, Math.floor((width - 1.5) / 2.3) * Math.max(2, Math.floor((length - 2.8) / 2.4)));
    baseCostPerSqm = 640;
    revenuePerUnit = 1480;
  }

  const heightFactor = 1 + Math.max(0, height - 3.2) * 0.08;
  const estimatedBuildoutUsd = Math.round(areaSqm * baseCostPerSqm * theme.buildoutMultiplier * heightFactor);
  const demandMultiplier = 0.65 + (viabilityScore / 100) * 0.7;
  const saturationDrag = Math.max(0.72, 1 - saturationPct / 260);
  const estMonthlyRevenueUsd = Math.round(unitCount * revenuePerUnit * demandMultiplier * saturationDrag);
  const netMonthlyMargin = Math.max(1200, estMonthlyRevenueUsd * 0.28);
  const adjustedBreakEvenMonths = Math.max(5, Math.min(36, Math.round(estimatedBuildoutUsd / netMonthlyMargin)));
  const walkwayCompliancePct = Math.min(99, Math.max(78, Math.round(88 + (width >= 8 ? 6 : -4) + (length >= 10 ? 4 : -2))));

  const aiLayoutTip =
    saturationPct >= 55
      ? `High local saturation (${saturationPct}%) — prioritize fast-turn front counter, signature hero signage, and high-margin express zones.`
      : viabilityScore >= 78
      ? `Strong demand signal (${viabilityScore}/100) — maximize dwell-time comfort zones and premium flagship frontage.`
      : `Balanced neighborhood profile — keep flexible modular bays and wide central sightlines for faster break-even.`;

  return {
    areaSqm,
    unitLabel,
    unitCount,
    walkwayCompliancePct,
    estimatedBuildoutUsd,
    estMonthlyRevenueUsd,
    adjustedBreakEvenMonths,
    aiLayoutTip,
  };
}

function makeProceduralTexture(kind: "wood" | "terrazzo" | "concrete" | "brick" | "asphalt"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  if (kind === "wood") {
    ctx.fillStyle = "#c9a57e";
    ctx.fillRect(0, 0, 512, 512);
    const plankH = 64;
    for (let y = 0; y < 512; y += plankH) {
      const shade = 185 + ((y * 17) % 28) - 14;
      ctx.fillStyle = `rgb(${shade + 18}, ${shade - 16}, ${shade - 52})`;
      ctx.fillRect(0, y, 512, plankH - 2);
      ctx.fillStyle = "rgba(65, 42, 22, 0.22)";
      ctx.fillRect(0, y + plankH - 2, 512, 2);
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = "rgba(95, 62, 32, 0.08)";
        ctx.fillRect(0, y + i * 4, 512, 1);
      }
      const jointX = ((y / plankH) % 2 === 0 ? 180 : 340);
      ctx.fillStyle = "rgba(60, 38, 18, 0.24)";
      ctx.fillRect(jointX, y, 2, plankH);
    }
  } else if (kind === "terrazzo") {
    ctx.fillStyle = "#e6e3dc";
    ctx.fillRect(0, 0, 512, 512);
    const palette = ["#10b981", "#38bdf8", "#94a3b8", "#b45309", "#334155", "#d6d3d1"];
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % 512;
      const y = (i * 137) % 512;
      const r = 2 + (i % 6);
      ctx.fillStyle = palette[i % palette.length];
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(100, 116, 139, 0.14)";
    ctx.lineWidth = 2;
    for (let g = 0; g <= 512; g += 128) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(512, g);
      ctx.stroke();
    }
  } else if (kind === "brick") {
    ctx.fillStyle = "#4b3832";
    ctx.fillRect(0, 0, 512, 512);
    const bw = 64;
    const bh = 32;
    for (let row = 0; row < 16; row++) {
      const offset = row % 2 === 0 ? 0 : bw / 2;
      for (let col = -1; col < 9; col++) {
        const shade = 120 + ((row * 31 + col * 17) % 36);
        ctx.fillStyle = `rgb(${shade + 22}, ${Math.round(shade * 0.56)}, ${Math.round(shade * 0.42)})`;
        ctx.fillRect(col * bw + offset + 2, row * bh + 2, bw - 4, bh - 4);
      }
    }
  } else if (kind === "asphalt") {
    ctx.fillStyle = "#1c222d";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1600; i++) {
      const x = (i * 97) % 512;
      const y = (i * 53) % 512;
      const lum = 28 + (i % 24);
      ctx.fillStyle = `rgb(${lum}, ${lum + 3}, ${lum + 8})`;
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    ctx.fillStyle = "#646d7a";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 700; i++) {
      const x = (i * 89) % 512;
      const y = (i * 47) % 512;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.05)";
      ctx.fillRect(x, y, 8, 8);
    }
    ctx.strokeStyle = "rgba(30,41,59,0.22)";
    ctx.lineWidth = 2;
    for (let g = 0; g <= 512; g += 256) {
      ctx.strokeRect(g, 0, 256, 256);
      ctx.strokeRect(g, 256, 256, 256);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlanter(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28 * scale, 0.22 * scale, 0.42 * scale, 16),
    new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.75 })
  );
  pot.position.y = 0.21 * scale;
  pot.castShadow = true;
  g.add(pot);

  const foliageColors = [0x15803d, 0x16a34a, 0x22c55e];
  for (let i = 0; i < 4; i++) {
    const ball = new THREE.Mesh(
      new THREE.DodecahedronGeometry((0.26 - i * 0.03) * scale, 1),
      new THREE.MeshStandardMaterial({ color: foliageColors[i % 3], roughness: 0.85 })
    );
    const angle = (i * Math.PI * 2) / 3;
    ball.position.set(
      Math.cos(angle) * (i === 0 ? 0 : 0.14 * scale),
      (0.68 + i * 0.09) * scale,
      Math.sin(angle) * (i === 0 ? 0 : 0.14 * scale)
    );
    ball.castShadow = true;
    g.add(ball);
  }
  g.position.set(x, 0, z);
  return g;
}

function makePendantLamp(x: number, z: number, ceilingY: number, colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const wireLen = Math.max(0.5, ceilingY - 2.35);
  const wire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, wireLen, 8),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 })
  );
  wire.position.y = ceilingY - wireLen / 2;
  g.add(wire);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 16, 12),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  bulb.position.y = ceilingY - wireLen;
  g.add(bulb);
  g.position.set(x, 0, z);
  return g;
}

function buildBusinessInterior(
  root: THREE.Group,
  businessType: SpaceBusinessType,
  width: number,
  length: number,
  height: number,
  theme: SpaceThemeSpec
) {
  const accentColor = new THREE.Color(theme.accentHex);
  const secColor = new THREE.Color(theme.secondaryHex);

  const metalMat = new THREE.MeshStandardMaterial({
    color: theme.metalColor,
    metalness: 0.65,
    roughness: 0.35,
  });
  const counterMat = new THREE.MeshStandardMaterial({
    color: theme.counterColor,
    roughness: 0.42,
    metalness: 0.08,
  });
  const furnMat = new THREE.MeshStandardMaterial({
    color: theme.furnitureColor,
    roughness: 0.55,
  });
  const glowAccentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: theme.neonMode ? 2.0 : 0.9,
    roughness: 0.2,
  });
  const glowSecMat = new THREE.MeshStandardMaterial({
    color: secColor,
    emissive: secColor,
    emissiveIntensity: theme.neonMode ? 1.8 : 0.8,
    roughness: 0.2,
  });

  if (businessType === "cafe") {
    // Espresso bar counter along back wall
    const barW = Math.min(width * 0.68, 6.2);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(barW, 1.05, 0.95), counterMat);
    bar.position.set(0, 0.525, -length / 2 + 1.45);
    bar.castShadow = true;
    bar.receiveShadow = true;
    root.add(bar);

    const barTop = new THREE.Mesh(
      new THREE.BoxGeometry(barW + 0.14, 0.08, 1.08),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
    );
    barTop.position.set(0, 1.08, -length / 2 + 1.45);
    barTop.castShadow = true;
    root.add(barTop);

    // Glowing toe-kick strip
    const kick = new THREE.Mesh(new THREE.BoxGeometry(barW - 0.1, 0.07, 0.05), glowAccentMat);
    kick.position.set(0, 0.08, -length / 2 + 1.94);
    root.add(kick);

    // Espresso machine
    const machine = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 0.55), metalMat);
    machine.position.set(-barW * 0.22, 1.35, -length / 2 + 1.38);
    machine.castShadow = true;
    root.add(machine);

    // Pastry glass display case
    const caseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.52, 0.62),
      new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.42,
        roughness: 0.08,
        transmission: 0.45,
      })
    );
    caseMesh.position.set(barW * 0.22, 1.37, -length / 2 + 1.45);
    root.add(caseMesh);

    // Back menu board + shelves
    const menu = new THREE.Mesh(new THREE.BoxGeometry(Math.min(barW, 4.4), 0.72, 0.08), glowSecMat);
    menu.position.set(0, Math.min(height - 0.65, 2.45), -length / 2 + 0.18);
    root.add(menu);

    // Dining tables scaled to dimensions
    const cols = Math.max(1, Math.floor((width - 1.8) / 2.4));
    const rows = Math.max(1, Math.floor((length - 3.6) / 2.3));
    const startX = -((cols - 1) * 2.3) / 2;
    const startZ = -length / 2 + 3.45;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = startX + c * 2.3;
        const tz = startZ + r * 2.2;
        if (tz > length / 2 - 0.9) continue;

        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 20), furnMat);
        top.position.set(tx, 0.75, tz);
        top.castShadow = true;
        root.add(top);

        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.74, 12), metalMat);
        leg.position.set(tx, 0.37, tz);
        root.add(leg);

        // Two chairs per table
        [-0.62, 0.62].forEach((offset) => {
          const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.06, 14), counterMat);
          seat.position.set(tx + offset, 0.45, tz);
          seat.castShadow = true;
          root.add(seat);
          const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), metalMat);
          cLeg.position.set(tx + offset, 0.225, tz);
          root.add(cLeg);
        });

        // Pendant lamp over alternating tables
        if ((r + c) % 2 === 0) {
          root.add(makePendantLamp(tx, tz, height, theme.pendantColor));
        }
      }
    }

    root.add(makePlanter(-width / 2 + 0.65, -length / 2 + 0.7, 1.1));
    root.add(makePlanter(width / 2 - 0.65, -length / 2 + 0.7, 1.1));
    root.add(makePlanter(-width / 2 + 0.65, length / 2 - 0.75, 0.95));
  } else if (businessType === "ev_station") {
    // Sleek cantilevered solar canopy + fast chargers + EV silhouettes
    const bayCols = Math.max(2, Math.min(6, Math.floor((width - 1.2) / 2.8)));
    const canopyW = bayCols * 2.75 + 0.8;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(Math.min(canopyW, width - 0.4), 0.16, Math.min(5.2, length - 1.8)), metalMat);
    canopy.position.set(0, Math.min(height, 3.8), -0.4);
    canopy.castShadow = true;
    root.add(canopy);

    // Glowing canopy fascia trim
    const trim = new THREE.Mesh(new THREE.BoxGeometry(Math.min(canopyW, width - 0.4), 0.09, 0.08), glowSecMat);
    trim.position.set(0, Math.min(height, 3.8) - 0.02, -0.4 + Math.min(5.2, length - 1.8) / 2);
    root.add(trim);

    // Solar panels on canopy
    const solar = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(canopyW, width - 0.8) - 0.3, 0.05, Math.min(4.6, length - 2.3)),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.22 })
    );
    solar.position.set(0, Math.min(height, 3.8) + 0.1, -0.4);
    root.add(solar);

    const startX = -((bayCols - 1) * 2.6) / 2;
    for (let i = 0; i < bayCols; i++) {
      const bx = startX + i * 2.6;
      // Painted parking line
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 4.4), glowSecMat);
      line.position.set(bx - 1.25, 0.02, 0.3);
      root.add(line);

      // Charger pedestal
      const charger = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.85, 0.38), counterMat);
      charger.position.set(bx, 0.925, -length / 2 + 1.2);
      charger.castShadow = true;
      root.add(charger);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.05), glowAccentMat);
      led.position.set(bx, 1.38, -length / 2 + 1.4);
      root.add(led);

      // Support pillar every 2 bays
      if (i % 2 === 0) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, Math.min(height, 3.8), 12), metalMat);
        col.position.set(bx, Math.min(height, 3.8) / 2, -length / 2 + 0.55);
        col.castShadow = true;
        root.add(col);
      }

      // Docked stylized EV car silhouette in alternating bays
      if (i % 2 === 0) {
        const carBody = new THREE.Mesh(
          new THREE.BoxGeometry(1.75, 0.65, 3.6),
          new THREE.MeshStandardMaterial({
            color: i === 0 ? 0x38bdf8 : 0xe2e8f0,
            metalness: 0.65,
            roughness: 0.25,
          })
        );
        carBody.position.set(bx, 0.55, 0.55);
        carBody.castShadow = true;
        root.add(carBody);
        const cabin = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.48, 1.9),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.8 })
        );
        cabin.position.set(bx, 1.05, 0.45);
        cabin.castShadow = true;
        root.add(cabin);
      }
    }
    root.add(makePlanter(-width / 2 + 0.6, -length / 2 + 0.8, 1.1));
    root.add(makePlanter(width / 2 - 0.6, -length / 2 + 0.8, 1.1));
  } else if (businessType === "gym") {
    // Turf lane + treadmills + power racks + reception desk
    const turf = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(2.2, width * 0.26), length - 1.2),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.92 })
    );
    turf.rotation.x = -Math.PI / 2;
    turf.position.set(-width / 2 + 1.45, 0.02, 0);
    root.add(turf);

    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.75), counterMat);
    desk.position.set(width / 2 - 1.6, 0.5, length / 2 - 1.2);
    desk.castShadow = true;
    root.add(desk);

    const rackCount = Math.max(2, Math.floor((width - 3.0) / 2.2));
    for (let i = 0; i < rackCount; i++) {
      const rx = -width / 2 + 3.4 + i * 2.1;
      if (rx > width / 2 - 0.8) continue;
      // Squat rack uprights
      [-0.6, 0.6].forEach((ox) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.25, 0.1), metalMat);
        post.position.set(rx + ox, 1.125, -length / 2 + 1.4);
        post.castShadow = true;
        root.add(post);
      });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 10), glowAccentMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(rx, 1.35, -length / 2 + 1.4);
      root.add(bar);

      // Treadmill row
      const tm = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.22, 1.75), metalMat);
      tm.position.set(rx, 0.11, 0.6);
      tm.castShadow = true;
      root.add(tm);
      const consolePost = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.1, 0.12), furnMat);
      consolePost.position.set(rx, 0.72, -0.18);
      consolePost.castShadow = true;
      root.add(consolePost);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.04), glowSecMat);
      screen.position.set(rx, 1.18, -0.1);
      root.add(screen);
    }

    root.add(makePendantLamp(0, 0, height, theme.pendantColor));
    root.add(makePlanter(width / 2 - 0.6, -length / 2 + 0.6, 1.0));
  } else {
    // Pharmacy & Retail boutique: backlit counter + gondola aisles / display islands
    const counterW = Math.min(width * 0.56, 4.8);
    const rxCounter = new THREE.Mesh(new THREE.BoxGeometry(counterW, 1.05, 0.85), counterMat);
    rxCounter.position.set(0, 0.525, -length / 2 + 1.3);
    rxCounter.castShadow = true;
    root.add(rxCounter);

    const signMat = businessType === "pharmacy" ? glowSecMat : glowAccentMat;
    const signBar = new THREE.Mesh(new THREE.BoxGeometry(Math.min(counterW, 3.4), 0.58, 0.08), signMat);
    signBar.position.set(0, Math.min(height - 0.65, 2.35), -length / 2 + 0.18);
    root.add(signBar);

    const aisles = Math.max(2, Math.floor((width - 1.6) / 2.2));
    const rows = Math.max(1, Math.floor((length - 3.6) / 2.4));
    const startX = -((aisles - 1) * 2.15) / 2;
    const startZ = -length / 2 + 3.4;

    for (let r = 0; r < rows; r++) {
      for (let a = 0; a < aisles; a++) {
        const ax = startX + a * 2.15;
        const az = startZ + r * 2.25;
        if (az > length / 2 - 0.9) continue;

        const gondolaH = businessType === "pharmacy" ? 1.8 : 1.25;
        const gondola = new THREE.Mesh(
          new THREE.BoxGeometry(1.55, gondolaH, 0.68),
          furnMat
        );
        gondola.position.set(ax, gondolaH / 2, az);
        gondola.castShadow = true;
        root.add(gondola);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.06, 0.72), glowAccentMat);
        cap.position.set(ax, gondolaH + 0.03, az);
        root.add(cap);

        if (r === 0) {
          root.add(makePendantLamp(ax, az, height, theme.pendantColor));
        }
      }
    }

    root.add(makePlanter(-width / 2 + 0.65, length / 2 - 0.7, 1.05));
    root.add(makePlanter(width / 2 - 0.65, length / 2 - 0.7, 1.05));
  }
}

export default function SpaceTwin3D({
  businessType,
  width,
  length,
  height,
  themeId,
  cameraMode,
  autoRotate,
}: {
  businessType: SpaceBusinessType;
  width: number;
  length: number;
  height: number;
  themeId: SpaceThemeId;
  cameraMode: CameraViewMode;
  autoRotate: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const theme = useMemo(() => SPACE_THEMES[themeId], [themeId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    setWebglError(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : "WebGL unavailable in this browser.");
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.bgColor);
    scene.fog = new THREE.FogExp2(theme.fogColor, 0.018);

    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      120
    );
    camera.position.set(width * 0.95, height * 2.15 + 2.5, length * 1.05 + 2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 1.0, 0);
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 2.4;
    controls.maxDistance = 38;
    controls.autoRotate = autoRotate && cameraMode === "orbit";
    controls.autoRotateSpeed = 0.85;
    controlsRef.current = controls;

    // Lighting
    const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, theme.ambientIntensity);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity);
    sun.position.set(10, 14, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    scene.add(sun);

    const rim = new THREE.PointLight(theme.pendantColor, theme.neonMode ? 22 : 12, 24);
    rim.position.set(0, height - 0.4, 0);
    scene.add(rim);

    // Subtle architectural grid outside room
    const grid = new THREE.GridHelper(40, 40, 0x1e293b, 0x0f172a);
    grid.position.y = -0.02;
    scene.add(grid);

    // Floor with procedural texture
    const floorTex = makeProceduralTexture(theme.floorKind);
    floorTex.repeat.set(Math.max(2, width / 2.6), Math.max(2, length / 2.6));
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.14, length),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: theme.floorKind === "asphalt" ? 0.85 : 0.45,
        metalness: 0.06,
      })
    );
    floor.position.y = -0.07;
    floor.receiveShadow = true;
    scene.add(floor);

    // Back wall (optionally brick feature texture)
    const wallMat = new THREE.MeshStandardMaterial({
      color: theme.wallColor,
      roughness: 0.78,
    });
    const backWallMat = theme.brickFeature
      ? new THREE.MeshStandardMaterial({
          map: (() => {
            const bt = makeProceduralTexture("brick");
            bt.repeat.set(Math.max(2, width / 3), Math.max(1, height / 2.5));
            return bt;
          })(),
          roughness: 0.88,
        })
      : new THREE.MeshStandardMaterial({ color: theme.accentWallColor, roughness: 0.72 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.18), backWallMat);
    backWall.position.set(0, height / 2, -length / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    scene.add(backWall);

    // Left solid wall
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, length), wallMat);
    leftWall.position.set(-width / 2, height / 2, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    scene.add(leftWall);

    // Right cutaway glass storefront panel
    const glassWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, height * 0.82, length * 0.94),
      new THREE.MeshPhysicalMaterial({
        color: theme.neonMode ? 0x38bdf8 : 0xe0f2fe,
        transparent: true,
        opacity: 0.16,
        roughness: 0.05,
      })
    );
    glassWall.position.set(width / 2, height * 0.41, 0);
    scene.add(glassWall);

    // Top cove accent LED strip along back wall
    const cove = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.3, 0.08, 0.08),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(theme.accentHex),
        emissive: new THREE.Color(theme.accentHex),
        emissiveIntensity: theme.neonMode ? 2.2 : 0.9,
      })
    );
    cove.position.set(0, height - 0.12, -length / 2 + 0.14);
    scene.add(cove);

    // Build tailored business interior
    const interior = new THREE.Group();
    buildBusinessInterior(interior, businessType, width, length, height, theme);
    scene.add(interior);

    // Apply camera preset
    if (cameraMode === "blueprint") {
      camera.position.set(0, Math.max(width, length) * 1.48 + 4, 0.01);
      controls.target.set(0, 0, 0);
    } else if (cameraMode === "eye") {
      camera.position.set(width * 0.25, 1.65, length / 2 - 0.5);
      controls.target.set(0, 1.35, -length / 2 + 1.5);
    } else {
      camera.position.set(width * 0.92, height * 2.0 + 2.4, length * 1.02 + 2.2);
      controls.target.set(0, 0.95, 0);
    }
    controls.update();

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      camera.aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(rafId);
      controls.dispose();
      renderer.dispose();
    };
  }, [businessType, width, length, height, theme, cameraMode, autoRotate]);

  return (
    <div className="relative h-[460px] sm:h-[540px] w-full overflow-hidden rounded-3xl border border-slate-800 bg-[#060b16] shadow-2xl">
      <div ref={containerRef} className="h-full w-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6 text-center text-sm text-amber-200">
          {webglError}
        </div>
      )}

      <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-emerald-500/40 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-emerald-300 backdrop-blur">
          {width}m × {length}m × {height}m ({Math.round(width * length)} m²)
        </span>
        <span className="rounded-full border border-sky-500/40 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-sky-300 backdrop-blur">
          {theme.name}
        </span>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-4 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
        Drag to orbit · Scroll to zoom · Right-drag to pan
      </div>
    </div>
  );
}
