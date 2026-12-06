"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
  archetype?: string;
  primary_color?: string;
  accent_color?: string;
  panorama_url?: string;
  sketchfab_uid?: string;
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

// Three clear views matching user architecture:
// View 1: 360° Street View (Google Street View embed + full Street View link)
// View 2: 3D / AR / VR View (Sketchfab 3D/VR interactive model, Satellite 3D Orbit, or 360° VR Sphere)
// View 3: Original Pictures (Verified Wikimedia Commons multi-angle gallery)
type StudioTab = "streetview360" | "vr3d" | "photos";
type VrSubMode = "sketchfab" | "satellite3d" | "vr_sphere";

export default function LandmarkStudio3D({ place }: { place: StudioPlace }) {
  const bp = useMemo<Landmark3DBlueprint>(
    () => place.blueprint_3d || { hotspots: [] },
    [place.blueprint_3d]
  );
  const sketchfabUid = bp.sketchfab_uid;
  const hotspots = bp.hotspots || [];

  const photos = useMemo(() => {
    const list: string[] = [];
    if (bp.panorama_url) list.push(bp.panorama_url);
    for (const u of place.photos || []) {
      if (u && !list.includes(u)) list.push(u);
    }
    if (place.photo_url && !list.includes(place.photo_url)) {
      list.push(place.photo_url);
    }
    return list;
  }, [bp.panorama_url, place.photos, place.photo_url]);

  // View 1 (360° Street View) is default primary experience
  const [tab, setTab] = useState<StudioTab>("streetview360");
  const [vrSubMode, setVrSubMode] = useState<VrSubMode>(sketchfabUid ? "sketchfab" : "satellite3d");
  const [satelliteSpin, setSatelliteSpin] = useState(true);
  const [vrSphereSpin, setVrSphereSpin] = useState(true);
  const [activeHotspotIdx, setActiveHotspotIdx] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);

  const satMountRef = useRef<HTMLDivElement | null>(null);
  const sphereMountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVrSubMode(bp.sketchfab_uid ? "sketchfab" : "satellite3d");
    setPhotoIdx(0);
    setActiveHotspotIdx(0);
  }, [place.name, bp.sketchfab_uid]);

  // Google Street View URLs (embedded svembed + official universal Street View action URL)
  const streetViewEmbedUrl = `https://maps.google.com/maps?q=&layer=c&cbll=${place.latitude},${place.longitude}&cbp=12,0,,0,0&output=svembed`;
  const googleMapsPanoUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${place.latitude},${place.longitude}`;
  const googleEarth3dUrl = `https://earth.google.com/web/search/${encodeURIComponent(place.name)}/@${place.latitude},${place.longitude},140a,450d,35y,0h,60t,0r`;
  const sketchfabSearchUrl = `https://sketchfab.com/search?q=${encodeURIComponent(place.name)}&type=models`;

  // Mount Satellite 3D Aerial Orbit (real Earth satellite view rotating 360° over the landmark)
  useEffect(() => {
    if (tab !== "vr3d" || vrSubMode !== "satellite3d") return;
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
          labels: {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
          },
        },
        layers: [
          { id: "sat-layer", type: "raster", source: "sat", minzoom: 0, maxzoom: 19 },
          { id: "sat-labels", type: "raster", source: "labels", minzoom: 0, maxzoom: 19 },
        ],
      },
      center: [place.longitude, place.latitude],
      zoom: 17.7,
      pitch: 64,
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
        bearing = (bearing + 0.28) % 360;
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
  }, [tab, vrSubMode, place.latitude, place.longitude, satelliteSpin]);

  // Mount True 360° VR Panorama Sphere when selected inside View 2
  useEffect(() => {
    if (tab !== "vr3d" || vrSubMode !== "vr_sphere") return;
    const mount = sphereMountRef.current;
    if (!mount || photos.length === 0) return;

    const width = mount.clientWidth || 560;
    const height = mount.clientHeight || 380;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#050a16");

    const camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 100);
    camera.position.set(0, 0, 0.15);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.rotateSpeed = -0.4;
    controls.minDistance = 0.1;
    controls.maxDistance = 0.8;
    controls.autoRotate = vrSphereSpin;
    controls.autoRotateSpeed = 0.65;

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    const targetImg = bp.panorama_url || photos[0];
    loader.load(targetImg, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.SphereGeometry(12, 48, 32);
      geo.scale(-1, 1, 1);
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      scene.add(new THREE.Mesh(geo, mat));
    });

    let frameId = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      controls.autoRotate = vrSphereSpin;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!mount) return;
      const w = mount.clientWidth || 560;
      const h = mount.clientHeight || 380;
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
  }, [tab, vrSubMode, photos, bp.panorama_url, vrSphereSpin]);

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/90 shadow-2xl">
      {/* Three Core Visual Mode Tabs: View 1 (360 Street View) | View 2 (3D / VR View) | View 3 (Original Pictures) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("streetview360")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              tab === "streetview360"
                ? "bg-emerald-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-400"
            }`}
          >
            View 1 · 360° Street View
          </button>
          <button
            type="button"
            onClick={() => setTab("vr3d")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              tab === "vr3d"
                ? "bg-violet-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-violet-400"
            }`}
          >
            View 2 · 3D / AR / VR
          </button>
          <button
            type="button"
            onClick={() => setTab("photos")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              tab === "photos"
                ? "bg-amber-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400"
            }`}
          >
            View 3 · Original Pictures ({photos.length})
          </button>
        </div>
      </div>

      {/* Main Immersive Viewport */}
      <div className="relative h-[370px] sm:h-[410px] w-full bg-slate-950">
        {/* VIEW 1: Real Interactive Google Street View 360° + Full-Screen Launchers */}
        {tab === "streetview360" && (
          <div className="relative h-full w-full">
            <iframe
              key={`${place.name}-${place.latitude}-${place.longitude}`}
              title={`${place.name} 360° Google Street View`}
              src={streetViewEmbedUrl}
              className="h-full w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <div className="pointer-events-auto rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-1.5 text-[11px] text-slate-200 backdrop-blur">
                Google 360° Street View · {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
              </div>
              <div className="pointer-events-auto flex flex-wrap gap-1.5">
                <a
                  href={googleMapsPanoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-lg hover:bg-emerald-300"
                >
                  Open Full Street View ↗
                </a>
                <a
                  href={googleEarth3dUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-sky-300 backdrop-blur hover:border-sky-400"
                >
                  Google Earth 3D ↗
                </a>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: 3D / AR / VR Experience (Sketchfab 3D/VR Model OR Aerial 3D Satellite Orbit OR 360° VR Sphere) */}
        {tab === "vr3d" && (
          <div className="relative h-full w-full">
            {/* Sub-mode switcher */}
            <div className="absolute left-3 top-3 z-20 flex flex-wrap items-center gap-1.5">
              {sketchfabUid && (
                <button
                  type="button"
                  onClick={() => setVrSubMode("sketchfab")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold backdrop-blur transition ${
                    vrSubMode === "sketchfab"
                      ? "bg-violet-400 text-slate-950"
                      : "border border-slate-700 bg-slate-950/85 text-slate-200"
                  }`}
                >
                  Sketchfab 3D / VR
                </button>
              )}
              <button
                type="button"
                onClick={() => setVrSubMode("satellite3d")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold backdrop-blur transition ${
                  vrSubMode === "satellite3d"
                    ? "bg-sky-400 text-slate-950"
                    : "border border-slate-700 bg-slate-950/85 text-slate-200"
                }`}
              >
                3D Aerial Orbit
              </button>
              <button
                type="button"
                onClick={() => setVrSubMode("vr_sphere")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold backdrop-blur transition ${
                  vrSubMode === "vr_sphere"
                    ? "bg-emerald-400 text-slate-950"
                    : "border border-slate-700 bg-slate-950/85 text-slate-200"
                }`}
              >
                360° VR Sphere
              </button>
            </div>

            {vrSubMode === "sketchfab" && sketchfabUid && (
              <iframe
                title={`${place.name} Sketchfab 3D/VR`}
                src={`https://sketchfab.com/models/${sketchfabUid}/embed?autospin=0.35&autostart=1&ui_theme=dark&ui_infos=0`}
                className="h-full w-full border-0"
                allow="autoplay; fullscreen; xr-spatial-tracking"
                allowFullScreen
              />
            )}

            {vrSubMode === "satellite3d" && (
              <>
                <div ref={satMountRef} className="h-full w-full" />
                <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSatelliteSpin((s) => !s)}
                    className="rounded-lg border border-slate-700 bg-slate-950/90 px-2.5 py-1 text-[11px] font-semibold text-sky-300 backdrop-blur"
                  >
                    {satelliteSpin ? "Pause 3D Orbit" : "Resume Orbit"}
                  </button>
                  <a
                    href={sketchfabSearchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-violet-400 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                  >
                    Find on Sketchfab ↗
                  </a>
                </div>
              </>
            )}

            {vrSubMode === "vr_sphere" && (
              <>
                <div ref={sphereMountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
                <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVrSphereSpin((v) => !v)}
                    className="rounded-lg border border-slate-700 bg-slate-950/90 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur"
                  >
                    {vrSphereSpin ? "Pause 360°" : "Spin 360°"}
                  </button>
                  <a
                    href={sketchfabSearchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-violet-400 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                  >
                    Sketchfab 3D/VR ↗
                  </a>
                </div>
              </>
            )}
          </div>
        )}

        {/* VIEW 3: Real Original Photographs (Wikimedia Commons High-Res Multi-Angle Gallery) */}
        {tab === "photos" && (
          <div className="relative flex h-full w-full items-center justify-center bg-slate-950">
            {photos.length > 0 ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photos[photoIdx] || photos[0]}
                  alt={`${place.name} photo ${photoIdx + 1}`}
                  className="h-full w-full object-cover"
                />
                {photos.length > 1 && (
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPhotoIdx((i) => (i - 1 + photos.length) % photos.length)}
                      className="rounded-xl bg-slate-950/85 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur"
                    >
                      ← Prev Picture
                    </button>
                    <span className="rounded-full bg-slate-950/85 px-3 py-1 text-xs font-semibold text-amber-300 backdrop-blur">
                      Original Photo {photoIdx + 1} / {photos.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPhotoIdx((i) => (i + 1) % photos.length)}
                      className="rounded-xl bg-slate-950/85 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur"
                    >
                      Next Picture →
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="px-6 text-center text-xs text-slate-400">
                No external photography URL returned for this landmark — use View 1 (Street View 360°) or View 2 (3D Aerial Orbit).
              </div>
            )}
          </div>
        )}
      </div>

      {/* Landmark Summary, Multi-Angle Thumbnails, & Architectural Highlights */}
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

        {/* Quick Original Photo Strip */}
        {photos.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {photos.map((url, idx) => (
              <button
                key={url}
                type="button"
                onClick={() => {
                  setPhotoIdx(idx);
                  setTab("photos");
                }}
                className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border transition ${
                  tab === "photos" && photoIdx === idx
                    ? "border-amber-400 ring-2 ring-amber-400/40"
                    : "border-slate-700 hover:border-amber-400"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`${place.name} ${idx + 1}`} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {hotspots.length > 0 && (
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/85 p-3">
            <div className="flex flex-wrap gap-1.5">
              {hotspots.map((hs, idx) => (
                <button
                  key={hs.label}
                  type="button"
                  onClick={() => setActiveHotspotIdx(idx)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    activeHotspotIdx === idx
                      ? "border border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                      : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600"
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-400">
          <span>
            {place.order && place.order > 1
              ? `+${place.distance_from_prev_km} km (${place.transit_minutes} min ${place.transit_mode})`
              : place.guardrail_note || "Verified OpenStreetMap + Wikipedia coordinates"}
          </span>
          <div className="flex items-center gap-3">
            <a
              href={googleMapsPanoUrl}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-emerald-300 hover:text-emerald-200"
            >
              Street View ↗
            </a>
            <a
              href={sketchfabSearchUrl}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-violet-300 hover:text-violet-200"
            >
              Sketchfab 3D ↗
            </a>
            <a
              href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-sky-400 hover:text-sky-300"
            >
              OSM ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
