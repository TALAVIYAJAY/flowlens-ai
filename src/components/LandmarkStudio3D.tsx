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

type StudioTab = "vr360" | "ar" | "sketchfab" | "satellite3d" | "photos";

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

  // Prefer Sketchfab photogrammetry model when verified UID exists, otherwise 360 VR Photo Dome
  const [tab, setTab] = useState<StudioTab>(sketchfabUid ? "sketchfab" : "vr360");
  const [autoPan, setAutoPan] = useState(true);
  const [activeHotspotIdx, setActiveHotspotIdx] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [satelliteSpin, setSatelliteSpin] = useState(true);
  const [arCameraActive, setArCameraActive] = useState(false);
  const [arError, setArError] = useState<string | null>(null);
  const [vrLoadError, setVrLoadError] = useState<string | null>(null);

  const vrMountRef = useRef<HTMLDivElement | null>(null);
  const satMountRef = useRef<HTMLDivElement | null>(null);
  const arVideoRef = useRef<HTMLVideoElement | null>(null);
  const arStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    setTab(bp.sketchfab_uid ? "sketchfab" : "vr360");
    setPhotoIdx(0);
    setActiveHotspotIdx(0);
    setVrLoadError(null);
  }, [place.name, bp.sketchfab_uid]);

  // Mount Three.js 360° Photographic VR Surround Dome (real Wikimedia multi-angle photography inside 360° curved theatre!)
  useEffect(() => {
    if (tab !== "vr360") return;
    const mount = vrMountRef.current;
    if (!mount) return;
    setVrLoadError(null);

    const width = mount.clientWidth || 560;
    const height = mount.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#050a16");

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 100);
    // Position slightly off-center inside the VR cylinder so OrbitControls smoothly looks around 360°
    camera.position.set(0, 0.2, 0.25);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.rotateSpeed = -0.45;
    controls.minDistance = 0.2;
    controls.maxDistance = 4.2;
    controls.autoRotate = autoPan;
    controls.autoRotateSpeed = 0.75;

    scene.add(new THREE.AmbientLight(0xffffff, 1.15));

    // Floor compass ring for spatial VR orientation
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.35, 64),
      new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -2.4;
    scene.add(floorRing);

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");

    const sourceList = photos.length > 0 ? photos.slice(0, 4) : [];

    if (sourceList.length === 1) {
      // Single wide panorama wrapped smoothly along a 320° curved surround cyclorama
      const cylGeo = new THREE.CylinderGeometry(8.5, 8.5, 7.2, 64, 1, true, 0, Math.PI * 1.85);
      cylGeo.scale(-1, 1, 1);
      loader.load(
        sourceList[0],
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          const mesh = new THREE.Mesh(
            cylGeo,
            new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide })
          );
          mesh.rotation.y = Math.PI * 0.6;
          scene.add(mesh);
        },
        undefined,
        () => setVrLoadError("Unable to load WebGL texture; try Real Photos or Satellite Orbit tabs.")
      );
    } else if (sourceList.length >= 2) {
      // Arrange real multi-angle landmark photographs seamlessly around a full 360° VR theatre
      const panelCount = sourceList.length;
      const arcPerPanel = (Math.PI * 2) / panelCount;
      const gap = 0.04;

      sourceList.forEach((imgUrl, idx) => {
        const thetaStart = idx * arcPerPanel + gap / 2;
        const thetaLength = arcPerPanel - gap;
        const segGeo = new THREE.CylinderGeometry(8.5, 8.5, 6.8, 32, 1, true, thetaStart, thetaLength);
        segGeo.scale(-1, 1, 1);

        loader.load(
          imgUrl,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            const segMesh = new THREE.Mesh(
              segGeo,
              new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide })
            );
            scene.add(segMesh);
          },
          undefined,
          () => {}
        );
      });
    } else {
      setVrLoadError("No verified landmark photos available for VR projection.");
    }

    let frameId = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      controls.autoRotate = autoPan;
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
  }, [tab, place.name, photos, autoPan]);

  // Live WebAR Camera Lifecycle
  const stopArCamera = () => {
    if (arStreamRef.current) {
      arStreamRef.current.getTracks().forEach((t) => t.stop());
      arStreamRef.current = null;
    }
    setArCameraActive(false);
  };

  const startArCamera = async () => {
    setArError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setArError("Camera AR is unsupported in this browser context. Showing HUD simulation instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      arStreamRef.current = stream;
      if (arVideoRef.current) {
        arVideoRef.current.srcObject = stream;
      }
      setArCameraActive(true);
    } catch {
      setArError("Camera access was declined or unavailable — HUD preview active without webcam.");
      setArCameraActive(false);
    }
  };

  useEffect(() => {
    if (tab !== "ar") {
      stopArCamera();
    }
    return () => stopArCamera();
  }, [tab]);

  // Mount Satellite 3D Orbit (ESRI World Imagery)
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
      zoom: 17.6,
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
      {/* Immersive Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {sketchfabUid && (
            <button
              type="button"
              onClick={() => setTab("sketchfab")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                tab === "sketchfab"
                  ? "bg-emerald-400 text-slate-950"
                  : "border border-slate-700 bg-slate-900 text-emerald-300 hover:border-emerald-500"
              }`}
            >
              3D / VR Mesh
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("vr360")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === "vr360"
                ? "bg-emerald-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            360° VR Panorama
          </button>
          <button
            type="button"
            onClick={() => setTab("ar")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === "ar"
                ? "bg-violet-400 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-violet-300 hover:border-violet-400"
            }`}
          >
            AR Camera Lens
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
            Satellite 3D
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
            Photos ({photos.length})
          </button>
        </div>
      </div>

      {/* Main Immersive Viewport */}
      <div className="relative h-[350px] sm:h-[385px] w-full bg-slate-950">
        {tab === "sketchfab" && sketchfabUid && (
          <iframe
            title={`${place.name} Interactive 3D / VR Model`}
            src={`https://sketchfab.com/models/${sketchfabUid}/embed?autospin=0.35&autostart=1&ui_theme=dark&ui_infos=0`}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; xr-spatial-tracking"
            allowFullScreen
          />
        )}

        {tab === "vr360" && (
          <>
            <div ref={vrMountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
            <div className="absolute left-3 top-3 rounded-full bg-slate-950/85 px-3 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur">
              360° VR Photographic Dome · Drag to look all around
            </div>
            <div className="absolute right-3 top-3 flex gap-1.5">
              <button
                type="button"
                onClick={() => setAutoPan((v) => !v)}
                className="rounded-lg border border-slate-700 bg-slate-950/85 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur"
              >
                {autoPan ? "Pause 360°" : "Auto Pan"}
              </button>
            </div>
            {vrLoadError && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6 text-center text-xs text-amber-300">
                {vrLoadError}
              </div>
            )}
          </>
        )}

        {tab === "ar" && (
          <div className="relative h-full w-full overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950/40 to-slate-950">
            {/* Live Webcam / Rear Phone AR Feed */}
            <video
              ref={arVideoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${arCameraActive ? "opacity-100" : "opacity-0"}`}
            />
            {!arCameraActive && photos[0] && (
              // Ambient photographic AR depth stage behind translucent HUD before webcam starts
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photos[0]}
                alt={place.name}
                className="absolute inset-0 h-full w-full object-cover opacity-35 blur-[2px]"
              />
            )}

            {/* Spatial WebAR Telemetry HUD Overlay */}
            <div className="absolute inset-0 flex flex-col justify-between p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="rounded-full border border-violet-400/50 bg-slate-950/80 px-3 py-1 text-[11px] font-semibold text-violet-200 backdrop-blur">
                  AR SPATIAL HUD · {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
                </div>
                <button
                  type="button"
                  onClick={() => (arCameraActive ? stopArCamera() : void startArCamera())}
                  className="rounded-full bg-violet-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-lg hover:bg-violet-300"
                >
                  {arCameraActive ? "Stop Camera" : "Activate Live Camera AR"}
                </button>
              </div>

              {/* Floating AR Hologram Card */}
              <div className="mx-auto w-full max-w-sm rounded-2xl border border-emerald-400/50 bg-slate-950/75 p-4 backdrop-blur-md shadow-2xl space-y-2">
                <div className="flex items-center gap-3">
                  {photos[0] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photos[0]}
                      alt={place.name}
                      className="h-14 w-20 rounded-xl border border-slate-700 object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      AR Landmark Lock · Verified GPS
                    </div>
                    <div className="truncate text-sm font-bold text-white">{place.name}</div>
                    <div className="text-[11px] text-slate-300">{place.category}</div>
                  </div>
                </div>
                {hotspots[activeHotspotIdx] && (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-slate-200">
                    <span className="font-semibold text-amber-300">
                      {hotspots[activeHotspotIdx].label}:
                    </span>{" "}
                    {hotspots[activeHotspotIdx].detail}
                  </div>
                )}
              </div>

              {arError ? (
                <div className="text-center text-[11px] text-amber-300 bg-slate-950/80 rounded-lg py-1 px-2">
                  {arError}
                </div>
              ) : (
                <div className="text-center text-[11px] text-slate-300">
                  Point mobile or laptop camera to overlay landmark spatial markers live.
                </div>
              )}
            </div>
          </div>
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
                No external photo URL returned for this spot — switch to Satellite 3D or AR Lens above.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Landmark Metadata, Hotspots & Direct Sketchfab 3D Portal Link */}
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
              href={`https://sketchfab.com/search?q=${encodeURIComponent(place.name)}&type=models`}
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
