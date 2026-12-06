"use client";

import React, { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export type MapStopPoint = {
  order: number;
  name: string;
  category: string;
  day: number;
  time_slot: string;
  latitude: number;
  longitude: number;
  guardrail_status: "CLEAR" | "CAUTION" | "HUMAN_CHECK";
};

type CityMap3DProps = {
  center: { latitude: number; longitude: number };
  stops: MapStopPoint[];
  activeOrder: number;
  onSelectStop: (order: number) => void;
};

const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

export default function CityMap3D({
  center,
  stops,
  activeOrder,
  onSelectStop,
}: CityMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<number, { marker: maplibregl.Marker; el: HTMLButtonElement }>>(new Map());
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const stopsSignature = stops.map((s) => `${s.order}:${s.latitude.toFixed(4)},${s.longitude.toFixed(4)}`).join("|");

  // Initialize MapLibre 3D instance once per trip stop set
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setMapReady(false);
    setMapError(null);

    let map: maplibregl.Map;
    try {
      const initialStop = stops.find((s) => s.order === activeOrder) || stops[0];
      const startLng = initialStop ? initialStop.longitude : center.longitude;
      const startLat = initialStop ? initialStop.latitude : center.latitude;

      map = new maplibregl.Map({
        container,
        style: OPENFREEMAP_STYLE,
        center: [startLng, startLat],
        zoom: stops.length ? 14.4 : 12.2,
        pitch: 58,
        bearing: -22,
        attributionControl: false,
      });
    } catch (err) {
      setMapError(err instanceof Error ? err.message : "3D WebGL map could not initialize.");
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    mapRef.current = map;

    map.on("load", () => {
      // Ensure 3D buildings layer is prominent
      try {
        const style = map.getStyle();
        const layers = style?.layers || [];
        const has3dLayer = layers.some((layer: maplibregl.LayerSpecification) => layer.id === "flowlens-3d-buildings");
        if (!has3dLayer) {
          const sources = style?.sources || {};
          const vectorSourceName = Object.keys(sources).find((k) => {
            const src = sources[k] as { type?: string };
            return src?.type === "vector";
          });
          const labelLayerId = layers.find(
            (l: maplibregl.LayerSpecification) =>
              l.type === "symbol" && Boolean((l.layout as Record<string, unknown> | undefined)?.["text-field"])
          )?.id;

          if (vectorSourceName) {
            map.addLayer(
              {
                id: "flowlens-3d-buildings",
                source: vectorSourceName,
                "source-layer": "building",
                type: "fill-extrusion",
                minzoom: 13,
                paint: {
                  "fill-extrusion-color": "#cbd5e1",
                  "fill-extrusion-height": [
                    "coalesce",
                    ["get", "render_height"],
                    ["get", "height"],
                    18,
                  ],
                  "fill-extrusion-base": [
                    "coalesce",
                    ["get", "render_min_height"],
                    ["get", "min_height"],
                    0,
                  ],
                  "fill-extrusion-opacity": 0.72,
                },
              },
              labelLayerId
            );
          }
        }
      } catch {
        // Style may already include buildings or lack building layer on rare zoom tiles.
      }

      // Add glowing route trail GeoJSON
      const coordinates = stops.map((s) => [s.longitude, s.latitude]);
      if (coordinates.length >= 2) {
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
            "line-color": "#0284c7",
            "line-width": 7,
            "line-opacity": 0.35,
          },
        });
        map.addLayer({
          id: "flowlens-route-core",
          type: "line",
          source: "flowlens-route",
          paint: {
            "line-color": "#38bdf8",
            "line-width": 3,
            "line-dasharray": [2, 1.5],
          },
        });
      }

      setMapReady(true);
    });

    map.on("error", (e: maplibregl.ErrorEvent) => {
      if (e?.error?.message?.toLowerCase().includes("webgl")) {
        setMapError("WebGL 3D context is unavailable in this browser session.");
      }
    });

    // Clear and rebuild numbered interactive DOM markers
    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current.clear();

    for (const stop of stops) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.title = `${stop.order}. ${stop.name}`;
      btn.setAttribute("aria-label", `Stop ${stop.order}: ${stop.name}`);
      btn.textContent = String(stop.order);
      btn.style.width = "32px";
      btn.style.height = "32px";
      btn.style.borderRadius = "9999px";
      btn.style.fontWeight = "700";
      btn.style.fontSize = "13px";
      btn.style.display = "flex";
      btn.style.alignItems = "center";
      btn.style.justifyContent = "center";
      btn.style.cursor = "pointer";
      btn.style.transition = "transform 180ms ease, background-color 180ms ease, box-shadow 180ms ease";
      btn.style.border = "2px solid #ffffff";
      btn.onclick = () => onSelectStop(stop.order);

      const marker = new maplibregl.Marker({ element: btn })
        .setLngLat([stop.longitude, stop.latitude])
        .addTo(map);
      markersRef.current.set(stop.order, { marker, el: btn });
    }

    return () => {
      markersRef.current.forEach(({ marker }) => marker.remove());
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsSignature, center.latitude, center.longitude]);

  // Update active marker styling and smoothly fly camera when activeOrder changes
  useEffect(() => {
    markersRef.current.forEach(({ el }, orderNum) => {
      const isActive = orderNum === activeOrder;
      const stop = stops.find((s) => s.order === orderNum);
      if (isActive) {
        el.style.backgroundColor = "#10b981";
        el.style.color = "#022c22";
        el.style.transform = "scale(1.24)";
        el.style.boxShadow = "0 0 0 6px rgba(16, 185, 129, 0.35), 0 8px 20px rgba(0,0,0,0.45)";
        el.style.zIndex = "20";
      } else {
        el.style.backgroundColor =
          stop?.guardrail_status === "CAUTION" ? "#f59e0b" : "#0f172a";
        el.style.color = stop?.guardrail_status === "CAUTION" ? "#1e293b" : "#f8fafc";
        el.style.transform = "scale(1)";
        el.style.boxShadow = "0 4px 12px rgba(0,0,0,0.35)";
        el.style.zIndex = "5";
      }
    });

    const map = mapRef.current;
    const activeStop = stops.find((s) => s.order === activeOrder);
    if (map && activeStop) {
      map.flyTo({
        center: [activeStop.longitude, activeStop.latitude],
        zoom: 15.2,
        pitch: 58,
        bearing: ((activeOrder - 1) * 38 - 22) % 360,
        duration: 1450,
        essential: true,
      });
    }
  }, [activeOrder, stops]);

  const handleFitOverview = () => {
    const map = mapRef.current;
    if (!map || stops.length === 0) return;
    if (stops.length === 1) {
      map.flyTo({
        center: [stops[0].longitude, stops[0].latitude],
        zoom: 13.5,
        pitch: 42,
        bearing: 0,
        duration: 1200,
      });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    stops.forEach((s) => bounds.extend([s.longitude, s.latitude]));
    map.fitBounds(bounds, {
      padding: { top: 60, bottom: 60, left: 60, right: 60 },
      pitch: 45,
      bearing: -12,
      duration: 1300,
    });
  };

  const activeStop = stops.find((s) => s.order === activeOrder) || stops[0];

  return (
    <div className="relative h-[410px] sm:h-[470px] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top HUD Bar */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-700/90 bg-slate-950/85 px-3 py-1.5 text-xs text-slate-200 backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-semibold">3D City Lens</span>
          {activeStop && (
            <span className="hidden text-slate-400 sm:inline">
              · {activeStop.latitude.toFixed(4)}, {activeStop.longitude.toFixed(4)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleFitOverview}
          className="pointer-events-auto rounded-full border border-slate-700/90 bg-slate-950/85 px-3 py-1.5 text-xs font-medium text-sky-300 backdrop-blur transition hover:border-sky-400 hover:text-sky-200"
        >
          Fit All Stops
        </button>
      </div>

      {!mapReady && !mapError && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur">
          Loading OpenFreeMap 3D buildings...
        </div>
      )}

      {mapError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center">
          <p className="text-sm font-semibold text-amber-300">3D Map Preview Unavailable</p>
          <p className="mt-1 max-w-sm text-xs text-slate-400">{mapError}</p>
        </div>
      )}
    </div>
  );
}
