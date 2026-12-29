"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
type OverlayMode = "all" | "competitors" | "demand" | "heatmap";

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function makeCirclePolygon(lat: number, lon: number, radiusM: number, steps = 64) {
  const coords: [number, number][] = [];
  const earthR = 6378137;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const dx = Math.cos(angle) * radiusM;
    const dy = Math.sin(angle) * radiusM;
    const dLat = (dy / earthR) * (180 / Math.PI);
    const dLon = (dx / (earthR * Math.cos(latRad))) * (180 / Math.PI);
    coords.push([lon + dLon, lat + dLat]);
  }
  return {
    type: "Feature" as const,
    properties: { radiusM },
    geometry: { type: "Polygon" as const, coordinates: [coords] },
  };
}

function buildStyle(mode: BasemapMode): maplibregl.StyleSpecification {
  if (mode === "satellite") {
    return {
      version: 8,
      sources: {
        sat: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
        },
        ref: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
          ],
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
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
        },
        ref: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
          ],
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
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
        ],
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
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const onClickRef = useRef(onMapClick);
  onClickRef.current = onMapClick;

  const [mode, setMode] = useState<BasemapMode>("street");
  const [overlay, setOverlay] = useState<OverlayMode>("all");
  const [showWalkIso, setShowWalkIso] = useState(false);
  const [isoGeoJson, setIsoGeoJson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [styleReady, setStyleReady] = useState(0);
  const [mapError, setMapError] = useState<string | null>(null);

  // Cannibalization detection when two pinned sites are < 900m apart
  const cannibalWarning = (() => {
    if (candidates.length < 2) return null;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const d = haversineMeters(
          candidates[i].latitude,
          candidates[i].longitude,
          candidates[j].latitude,
          candidates[j].longitude
        );
        if (d < 900) {
          const overlapPct = Math.min(92, Math.max(15, Math.round((1 - d / 900) * 100)));
          return `Overlap warning: P${candidates[i].slot} & P${candidates[j].slot} are ${Math.round(d)}m apart (~${overlapPct}% cannibalization)`;
        }
      }
    }
    return null;
  })();

  // Fetch real OSRM street-network 5-min walk isochrone when toggled on
  useEffect(() => {
    if (!showWalkIso) {
      setIsoGeoJson(null);
      return;
    }
    const activeCand = candidates.find((c) => c.slot === activeSlot) || candidates[0];
    const lat = activeCand?.latitude ?? center.latitude;
    const lon = activeCand?.longitude ?? center.longitude;
    let cancelled = false;
    fetch(`/api/py/isochrone?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&minutes=5`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json?.ok && json?.polygon) {
          setIsoGeoJson({ type: "FeatureCollection", features: [json.polygon] });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showWalkIso, candidates, activeSlot, center.latitude, center.longitude]);

  const syncOverlays = useCallback(
    (map: maplibregl.Map) => {
      const beforeLabelId = map.getLayer("sat-ref")
        ? "sat-ref"
        : map.getLayer("dark-ref")
        ? "dark-ref"
        : undefined;

      const activeCand =
        candidates.find((c) => c.slot === activeSlot) ||
        candidates[0] || {
          slot: 1,
          label: cityName,
          latitude: center.latitude,
          longitude: center.longitude,
          score: 0,
        };

      // 1. Catchment rings (1.2km outer + 500m core walk zone)
      const catchGeoJson: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: [
          makeCirclePolygon(activeCand.latitude, activeCand.longitude, 1200),
          makeCirclePolygon(activeCand.latitude, activeCand.longitude, 500),
        ],
      };

      const catchSrc = map.getSource("fl-catchment") as maplibregl.GeoJSONSource | undefined;
      if (catchSrc) {
        catchSrc.setData(catchGeoJson);
      } else {
        map.addSource("fl-catchment", { type: "geojson", data: catchGeoJson });
        map.addLayer(
          {
            id: "fl-catchment-fill",
            type: "fill",
            source: "fl-catchment",
            paint: {
              "fill-color": [
                "case",
                ["==", ["get", "radiusM"], 500],
                "#10b981",
                "#38bdf8",
              ],
              "fill-opacity": [
                "case",
                ["==", ["get", "radiusM"], 500],
                0.08,
                0.045,
              ],
            },
          },
          beforeLabelId
        );
        map.addLayer(
          {
            id: "fl-catchment-line",
            type: "line",
            source: "fl-catchment",
            paint: {
              "line-color": [
                "case",
                ["==", ["get", "radiusM"], 500],
                "#10b981",
                "#38bdf8",
              ],
              "line-width": 1.6,
              "line-opacity": 0.72,
              "line-dasharray": [3, 2],
            },
          },
          beforeLabelId
        );
      }

      // 2. Heatmap wash (competitors warm amber/rose, demand anchors cool cyan/emerald)
      const heatFeatures: GeoJSON.Feature[] = [
        ...nearbyPlaces.map((np) => ({
          type: "Feature" as const,
          properties: {
            weight: np.role === "competitor" ? 1.0 : 0.85,
          },
          geometry: {
            type: "Point" as const,
            coordinates: [np.longitude, np.latitude],
          },
        })),
        {
          type: "Feature" as const,
          properties: { weight: 0.7 },
          geometry: {
            type: "Point" as const,
            coordinates: [activeCand.longitude, activeCand.latitude],
          },
        },
      ];
      const heatData: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: heatFeatures,
      };
      const heatSrc = map.getSource("fl-poi-heat") as maplibregl.GeoJSONSource | undefined;
      if (heatSrc) {
        heatSrc.setData(heatData);
      } else {
        map.addSource("fl-poi-heat", { type: "geojson", data: heatData });
        map.addLayer(
          {
            id: "fl-poi-heat-layer",
            type: "heatmap",
            source: "fl-poi-heat",
            paint: {
              "heatmap-weight": ["get", "weight"],
              "heatmap-intensity": 1.9,
              "heatmap-radius": 62,
              "heatmap-opacity": 0.85,
              "heatmap-color": [
                "interpolate",
                ["linear"],
                ["heatmap-density"],
                0,
                "rgba(15, 23, 42, 0)",
                0.18,
                "rgba(56, 189, 248, 0.48)",
                0.42,
                "rgba(16, 185, 129, 0.65)",
                0.7,
                "rgba(245, 158, 11, 0.8)",
                1,
                "rgba(244, 63, 94, 0.92)",
              ],
            },
          },
          beforeLabelId
        );
      }
      if (map.getLayer("fl-poi-heat-layer")) {
        map.setLayoutProperty(
          "fl-poi-heat-layer",
          "visibility",
          overlay === "heatmap" || overlay === "all" ? "visible" : "none"
        );
        map.setPaintProperty(
          "fl-poi-heat-layer",
          "heatmap-opacity",
          overlay === "heatmap" ? 0.88 : 0.34
        );
      }

      // 3. Nearest-competitor dashed distance line
      const competitors = nearbyPlaces
        .filter((p) => p.role === "competitor")
        .sort((a, b) => a.distance_m - b.distance_m);
      const nearest = competitors[0];
      const lineData: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features:
          nearest && overlay !== "demand"
            ? [
                {
                  type: "Feature",
                  properties: { dist: nearest.distance_m },
                  geometry: {
                    type: "LineString",
                    coordinates: [
                      [activeCand.longitude, activeCand.latitude],
                      [nearest.longitude, nearest.latitude],
                    ],
                  },
                },
              ]
            : [],
      };
      const lineSrc = map.getSource("fl-nearest-line") as maplibregl.GeoJSONSource | undefined;
      if (lineSrc) {
        lineSrc.setData(lineData);
      } else {
        map.addSource("fl-nearest-line", { type: "geojson", data: lineData });
        map.addLayer(
          {
            id: "fl-nearest-line-layer",
            type: "line",
            source: "fl-nearest-line",
            paint: {
              "line-color": "#f59e0b",
              "line-width": 2.4,
              "line-dasharray": [2, 2],
              "line-opacity": 0.92,
            },
          },
          beforeLabelId
        );
      }
      if (map.getLayer("fl-nearest-line-layer")) {
        // Keep layer cleanly ordered
      }

      // 4. OSRM real street-network walking isochrone polygon
      const isoData: GeoJSON.FeatureCollection = isoGeoJson || {
        type: "FeatureCollection",
        features: [],
      };
      const isoSrc = map.getSource("fl-walk-iso") as maplibregl.GeoJSONSource | undefined;
      if (isoSrc) {
        isoSrc.setData(isoData);
      } else {
        map.addSource("fl-walk-iso", { type: "geojson", data: isoData });
        map.addLayer(
          {
            id: "fl-walk-iso-fill",
            type: "fill",
            source: "fl-walk-iso",
            paint: {
              "fill-color": "#a855f7",
              "fill-opacity": 0.2,
            },
          },
          beforeLabelId
        );
        map.addLayer(
          {
            id: "fl-walk-iso-line",
            type: "line",
            source: "fl-walk-iso",
            paint: {
              "line-color": "#c084fc",
              "line-width": 2.2,
            },
          },
          beforeLabelId
        );
      }
    },
    [candidates, activeSlot, cityName, center.latitude, center.longitude, nearbyPlaces, overlay, isoGeoJson]
  );

  // Initialize map once per basemap mode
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
        pitch: 32,
        attributionControl: false,
      });

      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
      map.on("load", () => {
        setStyleReady((n) => n + 1);
      });
      map.on("click", (ev: maplibregl.MapMouseEvent) => {
        popupRef.current?.remove();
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
      popupRef.current?.remove();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [mode]);

  // Smooth flyTo when city center changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({ center: [center.longitude, center.latitude], zoom: 14.0, essential: true });
  }, [center.latitude, center.longitude]);

  // Sync layers, markers, hover/click popups, and nearest-rival midpoint pill
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (styleReady > 0 || map.isStyleLoaded()) {
      try {
        syncOverlays(map);
      } catch {
        // Style may still be initializing on first frame
      }
    }

    popupRef.current?.remove();
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const visiblePlaces = nearbyPlaces.filter((np) => {
      if (overlay === "competitors") return np.role === "competitor";
      if (overlay === "demand") return np.role === "demand_anchor";
      if (overlay === "heatmap") return false;
      return true;
    });

    const showPopup = (np: NearbyPlacePin) => {
      popupRef.current?.remove();
      const roleLabel = np.role === "competitor" ? "Competitor" : "Demand Anchor";
      const roleColor = np.role === "competitor" ? "#fbbf24" : "#38bdf8";
      const html = `
        <div style="background:#0b1120;color:#e2e8f0;padding:8px 10px;border-radius:10px;border:1px solid #334155;font-size:11px;line-height:1.35;min-width:155px;box-shadow:0 8px 24px rgba(0,0,0,0.5);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:3px;">
            <span style="font-weight:700;color:${roleColor};text-transform:uppercase;font-size:9px;letter-spacing:0.05em;">${roleLabel}</span>
            <span style="color:#94a3b8;font-weight:600;">${Math.round(np.distance_m)} m</span>
          </div>
          <div style="font-weight:700;color:#ffffff;">${escapeHtml(np.name)}</div>
          <div style="color:#94a3b8;text-transform:capitalize;margin-top:1px;">${escapeHtml(np.kind.replace(/_/g, " "))}</div>
        </div>
      `;
      popupRef.current = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
        className: "fl-clean-popup",
      })
        .setLngLat([np.longitude, np.latitude])
        .setHTML(html)
        .addTo(map);
    };

    visiblePlaces.forEach((np) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.style.width = "14px";
      dot.style.height = "14px";
      dot.style.borderRadius = "9999px";
      dot.style.border = "2px solid #ffffff";
      dot.style.cursor = "pointer";
      dot.style.transition = "transform 120ms ease";
      dot.style.backgroundColor = np.role === "competitor" ? "#f59e0b" : "#38bdf8";
      dot.style.boxShadow = "0 2px 8px rgba(0,0,0,0.5)";
      dot.onmouseenter = () => {
        dot.style.transform = "scale(1.35)";
        showPopup(np);
      };
      dot.onmouseleave = () => {
        dot.style.transform = "scale(1)";
        popupRef.current?.remove();
      };
      dot.onclick = (e) => {
        e.stopPropagation();
        showPopup(np);
      };
      const marker = new maplibregl.Marker({ element: dot })
        .setLngLat([np.longitude, np.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });

    // Nearest-rival distance pill at midpoint
    const activeCand = candidates.find((c) => c.slot === activeSlot);
    const nearest = nearbyPlaces
      .filter((p) => p.role === "competitor")
      .sort((a, b) => a.distance_m - b.distance_m)[0];
    if (activeCand && nearest && overlay !== "demand") {
      const pill = document.createElement("div");
      pill.textContent = `${Math.round(nearest.distance_m)} m rival`;
      pill.style.background = "rgba(15,23,42,0.92)";
      pill.style.color = "#fcd34d";
      pill.style.border = "1px solid rgba(245,158,11,0.55)";
      pill.style.borderRadius = "9999px";
      pill.style.padding = "2px 7px";
      pill.style.fontSize = "10px";
      pill.style.fontWeight = "700";
      pill.style.pointerEvents = "none";
      pill.style.boxShadow = "0 4px 12px rgba(0,0,0,0.45)";
      const midLng = (activeCand.longitude + nearest.longitude) / 2;
      const midLat = (activeCand.latitude + nearest.latitude) / 2;
      const pillMarker = new maplibregl.Marker({ element: pill })
        .setLngLat([midLng, midLat])
        .addTo(map);
      markersRef.current.push(pillMarker);
    }

    // Candidate target pins (P1, P2, P3)
    candidates.forEach((cand) => {
      const isActive = cand.slot === activeSlot;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = `P${cand.slot}`;
      btn.title = `${cand.label} · Score ${cand.score}/100`;
      btn.style.width = isActive ? "40px" : "32px";
      btn.style.height = isActive ? "40px" : "32px";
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
  }, [candidates, activeSlot, nearbyPlaces, overlay, styleReady, syncOverlays, onSelectSlot]);

  const handleFitAllPins = () => {
    const map = mapRef.current;
    if (!map || candidates.length === 0) return;
    if (candidates.length === 1) {
      map.flyTo({
        center: [candidates[0].longitude, candidates[0].latitude],
        zoom: 14.3,
        duration: 700,
      });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    candidates.forEach((c) => bounds.extend([c.longitude, c.latitude]));
    map.fitBounds(bounds, { padding: 70, maxZoom: 15, duration: 750 });
  };

    const competitorCount = nearbyPlaces.filter((np) => np.role === "competitor").length;
    const demandCount = nearbyPlaces.filter((np) => np.role === "demand_anchor").length;
    const emptyFilterNote =
      overlay === "competitors" && competitorCount === 0
        ? "0 competitors inside 1.2km"
        : overlay === "demand" && demandCount === 0
        ? "0 demand anchors inside 1.2km"
        : null;

    return (
      <div className="relative h-[450px] sm:h-[530px] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl">
      <style>{`.fl-clean-popup .maplibregl-popup-content{background:transparent;padding:0;box-shadow:none;} .fl-clean-popup .maplibregl-popup-tip{border-top-color:#334155 !important;border-bottom-color:#334155 !important;}`}</style>
      <div ref={containerRef} className="h-full w-full cursor-crosshair" />

      {/* Top Controls */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-xs text-slate-200 backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-semibold">{cityName} · Tap any street</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {candidates.length > 1 && (
            <button
              type="button"
              onClick={handleFitAllPins}
              className="rounded-full border border-emerald-500/40 bg-slate-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 backdrop-blur hover:border-emerald-400"
            >
              Fit All ({candidates.length})
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setMode((m) => (m === "street" ? "satellite" : m === "satellite" ? "dark" : "street"))
            }
            className="rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-[11px] font-semibold text-amber-300 backdrop-blur hover:border-amber-400"
          >
            {mode === "street" ? "Street" : mode === "satellite" ? "Satellite" : "Dark"}
          </button>
        </div>
      </div>

      {/* Cannibalization Overlap Warning */}
      {cannibalWarning && (
        <div className="pointer-events-none absolute left-3 right-3 top-14 flex justify-start">
          <div className="rounded-full border border-amber-500/50 bg-amber-950/90 px-3 py-1 text-[10px] font-bold text-amber-200 shadow-lg backdrop-blur">
            {cannibalWarning}
          </div>
        </div>
      )}

      {/* Empty Filter Notice */}
      {emptyFilterNote && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="rounded-full border border-slate-600 bg-slate-950/90 px-3.5 py-1.5 text-[11px] font-semibold text-slate-200 shadow-xl backdrop-blur">
            {emptyFilterNote}
          </div>
        </div>
      )}

      {/* Bottom Filter Toggles + Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-12 flex flex-col gap-1.5 items-start">
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-1 rounded-full border border-slate-700/90 bg-slate-950/90 p-1 text-[10px] font-semibold backdrop-blur">
          {(
            [
              { id: "all", label: `All (${nearbyPlaces.length})` },
              { id: "competitors", label: `Competitors (${competitorCount})` },
              { id: "demand", label: `Demand (${demandCount})` },
              { id: "heatmap", label: "Heatmap" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOverlay(item.id)}
              className={`rounded-full px-2.5 py-1 transition ${
                overlay === item.id
                  ? "bg-emerald-400 text-slate-950"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowWalkIso((v) => !v)}
            className={`rounded-full px-2.5 py-1 transition ${
              showWalkIso
                ? "bg-purple-400 text-slate-950"
                : "text-purple-300 hover:text-white"
            }`}
          >
            {showWalkIso ? "Walk 5m: ON" : "Walk 5m"}
          </button>
        </div>

        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-1 text-[10px] text-slate-300 backdrop-blur">
          <span>
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 mr-1" />
            Pin / 500m
          </span>
          <span>
            <span className="inline-block h-2 w-2 rounded-full bg-amber-400 mr-1" />
            Rivals
          </span>
          <span>
            <span className="inline-block h-2 w-2 rounded-full bg-sky-400 mr-1" />
            Demand / 1.2km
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
