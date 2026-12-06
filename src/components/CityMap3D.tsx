"use client";

import React, { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export type MapPinPoint = {
  key: string;
  order?: number;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  guardrail_status?: "CLEAR" | "CAUTION" | "HUMAN_CHECK";
  isRouteStop: boolean;
};

type CityMap3DProps = {
  cityName: string;
  center: { latitude: number; longitude: number };
  pins: MapPinPoint[];
  activeKey: string;
  onSelectPin: (pin: MapPinPoint) => void;
};

type BasemapMode = "street" | "dark" | "satellite";

function buildWatermarkFreeStyle(mode: BasemapMode): maplibregl.StyleSpecification {
  if (mode === "satellite") {
    return {
      version: 8,
      sources: {
        esri_sat: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
        },
        esri_labels: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
        },
      },
      layers: [
        { id: "sat-base", type: "raster", source: "esri_sat", minzoom: 0, maxzoom: 19 },
        { id: "sat-labels", type: "raster", source: "esri_labels", minzoom: 0, maxzoom: 19 },
      ],
    };
  }

  if (mode === "dark") {
    return {
      version: 8,
      sources: {
        esri_dark: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
        },
        esri_ref: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
        },
      },
      layers: [
        { id: "dark-base", type: "raster", source: "esri_dark", minzoom: 0, maxzoom: 19 },
        { id: "dark-ref", type: "raster", source: "esri_ref", minzoom: 0, maxzoom: 19 },
      ],
    };
  }

  // Default: crisp watermark-free ESRI World Street Map
  return {
    version: 8,
    sources: {
      esri_street: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
      },
    },
    layers: [
      { id: "street-base", type: "raster", source: "esri_street", minzoom: 0, maxzoom: 19 },
    ],
  };
}

export default function CityMap3D({
  cityName,
  center,
  pins,
  activeKey,
  onSelectPin,
}: CityMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement; pin: MapPinPoint }>>(
    new Map()
  );
  const [mapStyleMode, setMapStyleMode] = useState<BasemapMode>("street");
  const [mapError, setMapError] = useState<string | null>(null);

  const routePins = pins.filter((p) => p.isRouteStop).sort((a, b) => (a.order || 0) - (b.order || 0));
  const pinsSignature = pins
    .map((p) => `${p.key}:${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`)
    .join("|");

  const addRouteOverlay = (map: maplibregl.Map) => {
    const coordinates = routePins.map((s) => [s.longitude, s.latitude]);
    if (coordinates.length < 2) return;
    if (map.getSource("flowlens-route")) return;

    map.addSource("flowlens-route", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates,
        },
      },
    });
    map.addLayer({
      id: "flowlens-route-glow",
      type: "line",
      source: "flowlens-route",
      paint: {
        "line-color": "#059669",
        "line-width": 6,
        "line-opacity": 0.45,
      },
    });
    map.addLayer({
      id: "flowlens-route-core",
      type: "line",
      source: "flowlens-route",
      paint: {
        "line-color": "#0284c7",
        "line-width": 2.8,
        "line-dasharray": [2, 1.5],
      },
    });
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    setMapError(null);

    let map: maplibregl.Map;
    try {
      const bounds = new maplibregl.LngLatBounds();
      if (pins.length > 0) {
        pins.forEach((p) => bounds.extend([p.longitude, p.latitude]));
      }

      map = new maplibregl.Map({
        container,
        style: buildWatermarkFreeStyle(mapStyleMode),
        center: [center.longitude, center.latitude],
        zoom: 12.2,
        pitch: 42,
        bearing: -10,
        attributionControl: false,
      });

      map.on("load", () => {
        addRouteOverlay(map);
        if (pins.length >= 2) {
          map.fitBounds(bounds, {
            padding: { top: 64, bottom: 54, left: 48, right: 48 },
            pitch: 42,
            maxZoom: 14.2,
            duration: 900,
          });
        }
      });

      map.on("error", (e: maplibregl.ErrorEvent) => {
        if (e?.error?.message?.toLowerCase().includes("webgl")) {
          setMapError("WebGL context is unavailable in this browser.");
        }
      });
    } catch (err) {
      setMapError(err instanceof Error ? err.message : "Could not initialize map.");
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    mapRef.current = map;

    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current.clear();

    for (const pin of pins) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.title = pin.name;
      btn.setAttribute("aria-label", `${pin.name} (${pin.category})`);
      btn.textContent = pin.isRouteStop && pin.order ? String(pin.order) : "★";
      btn.style.width = pin.isRouteStop ? "32px" : "26px";
      btn.style.height = pin.isRouteStop ? "32px" : "26px";
      btn.style.borderRadius = "9999px";
      btn.style.fontWeight = "800";
      btn.style.fontSize = pin.isRouteStop ? "13px" : "11px";
      btn.style.display = "flex";
      btn.style.alignItems = "center";
      btn.style.justifyContent = "center";
      btn.style.cursor = "pointer";
      btn.style.transition = "transform 160ms ease, background-color 160ms ease, box-shadow 160ms ease";
      btn.style.border = "2px solid #ffffff";
      btn.onclick = () => onSelectPin(pin);

      const marker = new maplibregl.Marker({ element: btn })
        .setLngLat([pin.longitude, pin.latitude])
        .addTo(map);
      markersRef.current.set(pin.key, { marker, el: btn, pin });
    }

    return () => {
      markersRef.current.forEach(({ marker }) => marker.remove());
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinsSignature, center.latitude, center.longitude, mapStyleMode]);

  useEffect(() => {
    markersRef.current.forEach(({ el, pin }, key) => {
      const isSelected = key === activeKey;
      if (isSelected) {
        el.style.backgroundColor = "#10b981";
        el.style.color = "#022c22";
        el.style.transform = "scale(1.26)";
        el.style.boxShadow = "0 0 0 6px rgba(16, 185, 129, 0.38), 0 8px 20px rgba(0,0,0,0.5)";
        el.style.zIndex = "30";
      } else if (!pin.isRouteStop) {
        el.style.backgroundColor = "#f59e0b";
        el.style.color = "#0f172a";
        el.style.transform = "scale(1)";
        el.style.boxShadow = "0 4px 10px rgba(0,0,0,0.45)";
        el.style.zIndex = "10";
      } else {
        el.style.backgroundColor =
          pin.guardrail_status === "CAUTION" ? "#f59e0b" : "#0284c7";
        el.style.color = "#ffffff";
        el.style.transform = "scale(1)";
        el.style.boxShadow = "0 4px 12px rgba(0,0,0,0.45)";
        el.style.zIndex = "15";
      }
    });

    const map = mapRef.current;
    const selected = pins.find((p) => p.key === activeKey);
    if (map && selected) {
      map.flyTo({
        center: [selected.longitude, selected.latitude],
        zoom: 14.3,
        pitch: 48,
        duration: 1100,
        essential: true,
      });
    }
  }, [activeKey, pins]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map || pins.length === 0) return;
    const bounds = new maplibregl.LngLatBounds();
    pins.forEach((p) => bounds.extend([p.longitude, p.latitude]));
    map.fitBounds(bounds, {
      padding: { top: 64, bottom: 54, left: 48, right: 48 },
      pitch: 42,
      maxZoom: 14.2,
      duration: 1000,
    });
  };

  const selectedPin = pins.find((p) => p.key === activeKey) || pins[0];

  const cycleMode = () => {
    setMapStyleMode((prev) =>
      prev === "street" ? "satellite" : prev === "satellite" ? "dark" : "street"
    );
  };

  return (
    <div className="relative h-[430px] sm:h-[540px] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top HUD */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-xs text-slate-200 backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-semibold">{cityName} Destinations</span>
          <span className="text-slate-400">· {pins.length} pins</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={cycleMode}
            className="rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-amber-300 backdrop-blur transition hover:border-amber-400"
          >
            {mapStyleMode === "street"
              ? "Map: Street (Switch Satellite)"
              : mapStyleMode === "satellite"
              ? "Map: Satellite (Switch Dark)"
              : "Map: Dark (Switch Street)"}
          </button>
          <button
            type="button"
            onClick={handleFitAll}
            className="rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-sky-300 backdrop-blur transition hover:border-sky-400"
          >
            Fit City
          </button>
        </div>
      </div>

      {/* Bottom Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-12 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
          Click any <span className="font-bold text-sky-300">route pin</span> or{" "}
          <span className="font-bold text-amber-300">★ premium spot</span> to launch its 360° VR / AR lens →{" "}
          {selectedPin && <span className="font-semibold text-emerald-300">{selectedPin.name}</span>}
        </div>
      </div>

      {mapError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center">
          <p className="text-sm font-semibold text-amber-300">City Map Unavailable</p>
          <p className="mt-1 max-w-sm text-xs text-slate-400">{mapError}</p>
        </div>
      )}
    </div>
  );
}
