"use client";

import React, { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export type CandidateSitePin = {
  slot: number;
  label: string;
  latitude: number;
  longitude: number;
  score: number;
};

export type NearbyPlacePin = {
  name: string;
  kind: string;
  role: "competitor" | "demand_anchor";
  distance_m: number;
  latitude: number;
  longitude: number;
};

type UrbanMapProps = {
  cityName: string;
  center: { latitude: number; longitude: number };
  candidates: CandidateSitePin[];
  activeSlot: number;
  nearbyPlaces: NearbyPlacePin[];
  onMapClick: (lat: number, lng: number) => void;
  onSelectSlot: (slot: number) => void;
};

type BasemapMode = "street" | "satellite" | "dark";

function buildStyle(mode: BasemapMode): maplibregl.StyleSpecification {
  if (mode === "satellite") {
    return {
      version: 8,
      sources: {
        sat: {
          type: "raster",
          tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
        },
        ref: {
          type: "raster",
          tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
        },
      },
      layers: [
        { id: "sat-base", type: "raster", source: "sat", minzoom: 0, maxzoom: 19 },
        { id: "sat-ref", type: "raster", source: "ref", minzoom: 0, maxzoom: 19 },
      ],
    };
  }
  if (mode === "dark") {
    return {
      version: 8,
      sources: {
        dark: {
          type: "raster",
          tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
        },
        ref: {
          type: "raster",
          tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
        },
      },
      layers: [
        { id: "dark-base", type: "raster", source: "dark", minzoom: 0, maxzoom: 19 },
        { id: "dark-ref", type: "raster", source: "ref", minzoom: 0, maxzoom: 19 },
      ],
    };
  }
  return {
    version: 8,
    sources: {
      street: {
        type: "raster",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
      },
    },
    layers: [{ id: "street-base", type: "raster", source: "street", minzoom: 0, maxzoom: 19 }],
  };
}

export default function UrbanMap({
  cityName,
  center,
  candidates,
  activeSlot,
  nearbyPlaces,
  onMapClick,
  onSelectSlot,
}: UrbanMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onClickRef = useRef(onMapClick);
  onClickRef.current = onMapClick;

  const [mode, setMode] = useState<BasemapMode>("street");
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    setMapError(null);

    let map: maplibregl.Map;
    try {
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
      map = new maplibregl.Map({
        container,
        style: buildStyle(mode),
        center: [center.longitude, center.latitude],
        zoom: 13.8,
        pitch: 35,
        attributionControl: false,
      });

      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
      map.on("click", (ev: maplibregl.MapMouseEvent) => {
        onClickRef.current(ev.lngLat.lat, ev.lngLat.lng);
      });
      map.on("error", (ev: maplibregl.ErrorEvent) => {
        if (ev?.error?.message?.toLowerCase().includes("webgl")) {
          setMapError("WebGL unavailable in this browser.");
        }
      });
    } catch (err) {
      setMapError(err instanceof Error ? err.message : "Map init failed.");
      return;
    }

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({ center: [center.longitude, center.latitude], zoom: 14.0, essential: true });
  }, [center.latitude, center.longitude]);

  // Sync candidate markers + nearby competitors / demand anchors
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    // Nearby competitors (amber) & demand anchors (sky)
    nearbyPlaces.forEach((np) => {
      const dot = document.createElement("div");
      dot.title = `${np.name} (${np.role === "competitor" ? "Competitor" : "Demand Anchor"} · ${np.distance_m}m)`;
      dot.style.width = "14px";
      dot.style.height = "14px";
      dot.style.borderRadius = "9999px";
      dot.style.border = "2px solid #ffffff";
      dot.style.backgroundColor = np.role === "competitor" ? "#f59e0b" : "#38bdf8";
      dot.style.boxShadow = "0 2px 6px rgba(0,0,0,0.45)";
      const marker = new maplibregl.Marker({ element: dot })
        .setLngLat([np.longitude, np.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });

    // Candidate target pins (P1, P2, P3)
    candidates.forEach((cand) => {
      const isActive = cand.slot === activeSlot;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = `P${cand.slot}`;
      btn.title = `${cand.label} · Score ${cand.score}/100`;
      btn.style.width = isActive ? "38px" : "32px";
      btn.style.height = isActive ? "38px" : "32px";
      btn.style.borderRadius = "9999px";
      btn.style.fontWeight = "800";
      btn.style.fontSize = "12px";
      btn.style.border = "2.5px solid #ffffff";
      btn.style.cursor = "pointer";
      btn.style.backgroundColor = isActive ? "#10b981" : "#6366f1";
      btn.style.color = isActive ? "#022c22" : "#ffffff";
      btn.style.boxShadow = isActive
        ? "0 0 0 6px rgba(16, 185, 129, 0.35), 0 8px 20px rgba(0,0,0,0.5)"
        : "0 4px 12px rgba(0,0,0,0.45)";
      btn.onclick = (e) => {
        e.stopPropagation();
        onSelectSlot(cand.slot);
      };
      const marker = new maplibregl.Marker({ element: btn })
        .setLngLat([cand.longitude, cand.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });

    const activeCand = candidates.find((c) => c.slot === activeSlot);
    if (activeCand) {
      map.flyTo({
        center: [activeCand.longitude, activeCand.latitude],
        zoom: 14.3,
        pitch: 38,
        duration: 950,
      });
    }
  }, [candidates, activeSlot, nearbyPlaces, onSelectSlot]);

  return (
    <div className="relative h-[430px] sm:h-[520px] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl">
      <div ref={containerRef} className="h-full w-full cursor-crosshair" />

      <div className="pointer-events-none absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-xs text-slate-200 backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-semibold">{cityName} · Tap any street to score</span>
        </div>

        <button
          type="button"
          onClick={() =>
            setMode((m) => (m === "street" ? "satellite" : m === "satellite" ? "dark" : "street"))
          }
          className="pointer-events-auto rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-amber-300 backdrop-blur hover:border-amber-400"
        >
          {mode === "street" ? "Layer: Street" : mode === "satellite" ? "Layer: Satellite" : "Layer: Dark"}
        </button>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 right-12">
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
          <span>
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400 mr-1" />
            Target Pin
          </span>
          <span>
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400 mr-1" />
            Competitors
          </span>
          <span>
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-400 mr-1" />
            Demand Anchors
          </span>
        </div>
      </div>

      {mapError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/95 p-6 text-center text-xs text-amber-300">
          {mapError}
        </div>
      )}
    </div>
  );
}
