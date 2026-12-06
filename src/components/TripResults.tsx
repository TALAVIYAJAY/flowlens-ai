"use client";

import React, { useEffect, useState } from "react";
import CityMap3D from "@/components/CityMap3D";
import { usePi } from "@/components/PiProvider";

export type WeatherDay = {
  date: string;
  temp_max_c: number;
  temp_min_c: number;
  rain_probability: number;
  condition: string;
};

export type TripStop = {
  order: number;
  place_id: string;
  name: string;
  category: string;
  day: number;
  time_slot: string;
  latitude: number;
  longitude: number;
  why_visit: string;
  photo_url?: string | null;
  is_outdoor: boolean;
  distance_from_prev_km: number;
  transit_minutes: number;
  transit_mode: string;
  guardrail_status: "CLEAR" | "CAUTION" | "HUMAN_CHECK";
  guardrail_note: string;
};

export type CuratedPass = {
  id: string;
  title: string;
  provider: string;
  duration: string;
  price_pi: number;
  highlights: string;
};

export type AgentTraceStep = {
  step: number;
  tool: string;
  status: string;
  duration_ms: number;
  summary: string;
};

export type TripResult = {
  trip_id?: number | null;
  is_public?: boolean;
  title: string;
  overview: string;
  local_tip: string;
  city: string;
  country: string;
  timezone: string;
  center: { latitude: number; longitude: number };
  days: number;
  interests: string[];
  weather: {
    ok?: boolean;
    days: WeatherDay[];
    summary: string;
  };
  readiness_score: number;
  total_distance_km: number;
  total_transit_minutes: number;
  caution_count: number;
  stops: TripStop[];
  curated_passes?: CuratedPass[];
  agent_trace?: AgentTraceStep[];
  planner_model?: string;
  used_fallback?: boolean;
};

type BookingTicket = {
  booking_code: string;
  experience_title: string;
  city: string;
  amount_pi: number;
  status: string;
  note: string;
};

function guardrailBadge(status: TripStop["guardrail_status"]) {
  if (status === "CAUTION") {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  if (status === "HUMAN_CHECK") {
    return "border-sky-500/40 bg-sky-500/15 text-sky-300";
  }
  return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
}

export default function TripResults({ trip }: { trip: TripResult }) {
  const { user, sdkLoaded } = usePi();
  const [activeOrder, setActiveOrder] = useState<number>(trip.stops[0]?.order || 1);
  const [isPlayingTour, setIsPlayingTour] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(Boolean(trip.is_public));
  const [publishMsg, setPublishMsg] = useState<string | null>(null);
  const [bookingBusyId, setBookingBusyId] = useState<string | null>(null);
  const [ticket, setTicket] = useState<BookingTicket | null>(null);
  const [showTrace, setShowTrace] = useState(false);

  // Reset active stop when a new trip is generated
  useEffect(() => {
    setActiveOrder(trip.stops[0]?.order || 1);
    setIsPlayingTour(false);
    setPublished(Boolean(trip.is_public));
    setPublishMsg(null);
    setTicket(null);
  }, [trip]);

  // Auto-advance 3D camera tour when Play 3D Flow is active
  useEffect(() => {
    if (!isPlayingTour || trip.stops.length <= 1) return;
    const timer = setInterval(() => {
      setActiveOrder((current) => {
        const idx = trip.stops.findIndex((s) => s.order === current);
        const nextIdx = (idx + 1) % trip.stops.length;
        return trip.stops[nextIdx]?.order || 1;
      });
    }, 3600);
    return () => clearInterval(timer);
  }, [isPlayingTour, trip.stops]);

  const activeIndex = Math.max(
    0,
    trip.stops.findIndex((s) => s.order === activeOrder)
  );
  const activeStop = trip.stops[activeIndex] || trip.stops[0];

  const handleStep = (delta: number) => {
    if (!trip.stops.length) return;
    setIsPlayingTour(false);
    const nextIdx = (activeIndex + delta + trip.stops.length) % trip.stops.length;
    setActiveOrder(trip.stops[nextIdx].order);
  };

  const handlePublish = async () => {
    if (!trip.trip_id) {
      setPublishMsg("Trip is preview-only without database ID.");
      return;
    }
    setPublishing(true);
    setPublishMsg(null);
    try {
      const res = await fetch(`/api/py/trips/${trip.trip_id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user?.id ?? null }),
      });
      if (!res.ok) throw new Error("Could not publish trip.");
      setPublished(true);
      setPublishMsg("Published to the public 3D Community Library.");
    } catch (err) {
      setPublishMsg(err instanceof Error ? err.message : "Publish failed.");
    } finally {
      setPublishing(false);
    }
  };

  const handleReservePass = async (pass: CuratedPass) => {
    setBookingBusyId(pass.id);
    try {
      const res = await fetch("/api/py/bookings/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trip_id: trip.trip_id ?? null,
          user_id: user?.id ?? null,
          experience_title: pass.title,
          city: trip.city,
          amount_pi: pass.price_pi,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.detail || "Booking preview failed.");
      }
      setTicket({
        booking_code: json.booking.booking_code,
        experience_title: json.booking.experience_title,
        city: json.booking.city,
        amount_pi: json.booking.amount_pi,
        status: json.booking.status,
        note: json.note,
      });
    } catch (err) {
      setTicket({
        booking_code: "FL-PREVIEW",
        experience_title: pass.title,
        city: trip.city,
        amount_pi: pass.price_pi,
        status: "error",
        note: err instanceof Error ? err.message : "Reservation error.",
      });
    } finally {
      setBookingBusyId(null);
    }
  };

  const passes = trip.curated_passes || [];

  return (
    <section className="space-y-6">
      {/* Summary Header Card */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900/75 p-5 sm:p-7 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-semibold text-emerald-300">
                {trip.city}, {trip.country}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-slate-300">
                {trip.days} {trip.days === 1 ? "Day" : "Days"} · {trip.timezone}
              </span>
              {trip.planner_model && (
                <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-sky-300">
                  MCP Planner: {trip.planner_model}
                </span>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {trip.title}
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">{trip.overview}</p>
            <p className="text-xs text-amber-300/90">
              <span className="font-semibold">Local Lens Tip:</span> {trip.local_tip}
            </p>
          </div>

          {/* KPI Scorecard */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 shrink-0">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Flow Score</div>
              <div className="mt-0.5 text-xl font-bold text-emerald-400">
                {trip.readiness_score}/100
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Route Span</div>
              <div className="mt-0.5 text-xl font-bold text-sky-400">
                {trip.total_distance_km} km
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Transit Est.</div>
              <div className="mt-0.5 text-xl font-bold text-white">
                {trip.total_transit_minutes} min
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Verified Stops</div>
              <div className="mt-0.5 text-xl font-bold text-amber-300">
                {trip.stops.length} spots
              </div>
            </div>
          </div>
        </div>

        {/* Live Weather Strip */}
        {trip.weather?.days?.length > 0 && (
          <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                Live Open-Meteo Weather Guardrail
              </div>
              <div className="text-xs sm:text-sm text-slate-200 mt-0.5">{trip.weather.summary}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {trip.weather.days.map((d) => (
                <div
                  key={d.date}
                  className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300"
                >
                  <span className="font-semibold text-white">{d.date}:</span>{" "}
                  {Math.round(d.temp_min_c)}–{Math.round(d.temp_max_c)}°C · {d.rain_probability}% rain
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3D Map + Active Landmark Photo Lens */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-3">
          <CityMap3D
            center={trip.center}
            stops={trip.stops}
            activeOrder={activeStop?.order || 1}
            onSelectStop={(order) => {
              setIsPlayingTour(false);
              setActiveOrder(order);
            }}
          />

          {/* 3D Tour Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlayingTour((p) => !p)}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                {isPlayingTour ? "Pause 3D Tour" : "Play 3D Fly-Through"}
              </button>
              <button
                type="button"
                onClick={() => handleStep(-1)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => handleStep(1)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
              >
                Next Stop
              </button>
            </div>
            <div className="text-xs text-slate-400">
              Focusing stop <span className="font-semibold text-white">{activeIndex + 1}</span> of{" "}
              {trip.stops.length}
            </div>
          </div>
        </div>

        {/* Active Landmark Lens Card */}
        <div className="lg:col-span-5">
          {activeStop && (
            <div className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 shadow-xl">
              <div>
                <div className="relative h-56 w-full bg-slate-950">
                  {activeStop.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activeStop.photo_url}
                      alt={activeStop.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-950 to-sky-950/50 px-4 text-center">
                      <span className="text-xs uppercase tracking-widest text-sky-400">
                        Verified OpenStreetMap Coordinate
                      </span>
                      <span className="mt-1 text-lg font-bold text-white">{activeStop.name}</span>
                      <span className="mt-1 text-xs text-slate-400">
                        {activeStop.latitude.toFixed(4)}, {activeStop.longitude.toFixed(4)}
                      </span>
                    </div>
                  )}
                  <div className="absolute left-3 top-3 flex items-center gap-2">
                    <span className="rounded-full bg-slate-950/90 px-3 py-1 text-xs font-bold text-emerald-300 backdrop-blur">
                      Stop #{activeStop.order} · Day {activeStop.day}
                    </span>
                    <span className="rounded-full bg-slate-950/90 px-3 py-1 text-xs text-slate-200 backdrop-blur">
                      {activeStop.time_slot}
                    </span>
                  </div>
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-sky-400">{activeStop.category}</div>
                      <h3 className="text-xl font-bold text-white">{activeStop.name}</h3>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${guardrailBadge(
                        activeStop.guardrail_status
                      )}`}
                    >
                      {activeStop.guardrail_status}
                    </span>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-300">{activeStop.why_visit}</p>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-3 text-xs text-slate-300">
                    <span className="font-semibold text-slate-100">Spatial Guardrail:</span>{" "}
                    {activeStop.guardrail_note}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-800 bg-slate-950/70 px-5 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">
                  {activeStop.order === 1
                    ? "Starting landmark"
                    : `+${activeStop.distance_from_prev_km} km (${activeStop.transit_minutes} min ${activeStop.transit_mode})`}
                </span>
                <a
                  href={`https://www.openstreetmap.org/?mlat=${activeStop.latitude}&mlon=${activeStop.longitude}#map=16/${activeStop.latitude}/${activeStop.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-sky-400 hover:text-sky-300"
                >
                  Inspect on OSM ↗
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Clickable Stop Flow Timeline */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white">Ordered 3D Stop Sequence</h3>
            <p className="text-xs text-slate-400">
              Click any stop to fly the 3D city camera and inspect its landmark details.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTrace((v) => !v)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-500"
            >
              {showTrace ? "Hide MCP Tool Trace" : `View MCP Tool Trace (${trip.agent_trace?.length || 0})`}
            </button>
            <button
              type="button"
              disabled={publishing || published || !trip.trip_id}
              onClick={handlePublish}
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {published ? "Published in Community" : publishing ? "Publishing..." : "Publish 3D Route"}
            </button>
          </div>
        </div>

        {publishMsg && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
            {publishMsg}
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {trip.stops.map((stop) => {
            const isSelected = stop.order === activeStop?.order;
            return (
              <button
                key={`${stop.place_id}-${stop.order}`}
                type="button"
                onClick={() => {
                  setIsPlayingTour(false);
                  setActiveOrder(stop.order);
                }}
                className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                  isSelected
                    ? "border-emerald-400/70 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-950/75 hover:border-slate-700"
                }`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isSelected ? "bg-emerald-400 text-slate-950" : "bg-slate-800 text-slate-200"
                  }`}
                >
                  {stop.order}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-white">{stop.name}</span>
                    <span className="text-[11px] text-slate-400">
                      Day {stop.day} · {stop.time_slot}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-sky-400">{stop.category}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400">
                      {stop.order === 1
                        ? "Start"
                        : `${stop.distance_from_prev_km} km / ${stop.transit_minutes} min ${stop.transit_mode}`}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${guardrailBadge(
                        stop.guardrail_status
                      )}`}
                    >
                      {stop.guardrail_status}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Autonomous MCP Tool Execution Trace */}
        {showTrace && trip.agent_trace && trip.agent_trace.length > 0 && (
          <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-sky-300">
                Autonomous MCP Execution Trace
              </span>
              <a
                href="/api/py/mcp-info"
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 underline hover:text-slate-200"
              >
                Remote MCP JSON-RPC (/api/py/mcp)
              </a>
            </div>
            <div className="space-y-1.5">
              {trip.agent_trace.map((t) => (
                <div
                  key={`${t.step}-${t.tool}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                      #{t.step}
                    </span>
                    <span className="font-mono font-semibold text-white">{t.tool}</span>
                  </div>
                  <div className="text-slate-300">{t.summary}</div>
                  <span className="font-mono text-[11px] text-slate-400">{t.duration_ms}ms</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Curated Experience Pass Booking (Pi Testnet Demo Mode) */}
      <div className="rounded-3xl border border-amber-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/20 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
              <span>Pi Network Testnet Experience Passes</span>
              <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px]">
                {sdkLoaded ? "Pi SDK Detected" : "Testnet Demo Active"}
              </span>
            </div>
            <h3 className="mt-1 text-lg font-bold text-white">
              Reserve Curated Local Experiences in {trip.city}
            </h3>
            <p className="text-xs text-slate-400">
              Instant Testnet Pass reservation is active right now for testing; live Pi Developer Portal settlement activates once server PI_API_KEY is added.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {passes.map((pass) => (
            <div
              key={pass.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/85 p-4 space-y-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-bold text-white">{pass.title}</h4>
                  <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                    {pass.price_pi} Pi
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {pass.provider} · {pass.duration}
                </div>
                <p className="text-xs text-slate-300">{pass.highlights}</p>
              </div>
              <button
                type="button"
                disabled={bookingBusyId === pass.id}
                onClick={() => handleReservePass(pass)}
                className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
              >
                {bookingBusyId === pass.id
                  ? "Reserving Pass..."
                  : `Reserve Pass (${pass.price_pi} Pi Testnet Demo)`}
              </button>
            </div>
          ))}
        </div>

        {ticket && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs font-bold text-emerald-300">
                Pass Reserved · Code {ticket.booking_code}
              </div>
              <div className="text-sm font-semibold text-white">
                {ticket.experience_title} ({ticket.city})
              </div>
              <div className="text-xs text-slate-300 mt-0.5">{ticket.note}</div>
            </div>
            <span className="self-start rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-xs font-bold uppercase text-emerald-200">
              {ticket.status}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
