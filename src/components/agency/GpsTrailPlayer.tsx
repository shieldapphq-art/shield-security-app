"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Map, { Marker, Source, Layer, NavigationControl } from "react-map-gl";
import type { MapRef } from "react-map-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { outerRing, type GeoJsonPolygon, type LatLng } from "@/lib/geo/polygon";
import type { EnrichedGpsPoint, GeofenceEventRow } from "@/lib/agency/gpsShiftAudit";

const MAP_STYLE = "mapbox://styles/mapbox/dark-v11";
const INSIDE_COLOR = "#10B981";
const OUTSIDE_COLOR = "#F43F5E";
const TRAIL_COLOR = "#38BDF8";
const SPEEDS = [1, 4, 16] as const;

type Props = {
  points: EnrichedGpsPoint[];
  events: GeofenceEventRow[];
  sitePolygon: GeoJsonPolygon | null;
  siteCenter: LatLng | null;
  radiusMeters: number | null;
  className?: string;
};

function circlePolygon(center: LatLng, radiusMeters: number): [number, number][] {
  const pts = 64;
  const coords: [number, number][] = [];
  for (let i = 0; i <= pts; i++) {
    const angle = (i / pts) * 2 * Math.PI;
    const latOffset = (radiusMeters / 111320) * Math.cos(angle);
    const lngOffset =
      (radiusMeters / (111320 * Math.cos((center.lat * Math.PI) / 180))) * Math.sin(angle);
    coords.push([center.lng + lngOffset, center.lat + latOffset]);
  }
  return coords;
}

export function GpsTrailPlayer({
  points,
  events,
  sitePolygon,
  siteCenter,
  radiusMeters,
  className = "",
}: Props) {
  const mapRef = useRef<MapRef | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(4);

  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

  const initialView = useMemo(() => {
    const first = points[0];
    const center = siteCenter ?? (first ? { lat: first.lat, lng: first.lng } : null);
    return {
      longitude: center?.lng ?? -0.1276,
      latitude: center?.lat ?? 51.5074,
      zoom: 16,
    };
  }, [points, siteCenter]);

  // Clamp index when the point set changes.
  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, points.length - 1)));
  }, [points.length]);

  // Playback loop — advance one point per tick, tick speeds up with `speed`.
  useEffect(() => {
    if (!playing || points.length < 2) return;
    const interval = setInterval(() => {
      setIndex((i) => {
        if (i >= points.length - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 600 / speed);
    return () => clearInterval(interval);
  }, [playing, speed, points.length]);

  // Fit to the whole trail + geofence on load / data change.
  const fitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const coords: [number, number][] = points.map((p) => [p.lng, p.lat]);
    const ring = outerRing(sitePolygon);
    if (ring) coords.push(...ring);
    if (siteCenter && radiusMeters) coords.push(...circlePolygon(siteCenter, radiusMeters));
    if (coords.length === 0) return;
    let minLng = Infinity,
      maxLng = -Infinity,
      minLat = Infinity,
      maxLat = -Infinity;
    for (const [lng, lat] of coords) {
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 60, duration: 800, maxZoom: 18 },
    );
  };

  const trailData = useMemo(() => {
    if (points.length < 2) return null;
    return {
      type: "FeatureCollection" as const,
      features: [
        {
          type: "Feature" as const,
          properties: {},
          geometry: {
            type: "LineString" as const,
            coordinates: points.map((p) => [p.lng, p.lat]),
          },
        },
      ],
    };
  }, [points]);

  // Progress line up to the playhead.
  const progressData = useMemo(() => {
    if (index < 1) return null;
    return {
      type: "FeatureCollection" as const,
      features: [
        {
          type: "Feature" as const,
          properties: {},
          geometry: {
            type: "LineString" as const,
            coordinates: points.slice(0, index + 1).map((p) => [p.lng, p.lat]),
          },
        },
      ],
    };
  }, [points, index]);

  const pointsData = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: points.map((p) => ({
        type: "Feature" as const,
        properties: {
          inside: p.insideGeofence === true ? 1 : p.insideGeofence === false ? 0 : -1,
        },
        geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
      })),
    }),
    [points],
  );

  const geofenceData = useMemo(() => {
    const ring = outerRing(sitePolygon);
    if (ring) {
      return {
        type: "FeatureCollection" as const,
        features: [
          {
            type: "Feature" as const,
            properties: {},
            geometry: { type: "Polygon" as const, coordinates: [ring] },
          },
        ],
      };
    }
    if (siteCenter && radiusMeters) {
      return {
        type: "FeatureCollection" as const,
        features: [
          {
            type: "Feature" as const,
            properties: {},
            geometry: {
              type: "Polygon" as const,
              coordinates: [circlePolygon(siteCenter, radiusMeters)],
            },
          },
        ],
      };
    }
    return null;
  }, [sitePolygon, siteCenter, radiusMeters]);

  const current = points[index];
  const first = points[0];
  const last = points[points.length - 1];

  if (!mapboxToken) {
    return (
      <div className={`flex items-center justify-center bg-zinc-900/50 ${className}`}>
        <p className="p-8 text-center text-sm text-zinc-400">
          Map requires NEXT_PUBLIC_MAPBOX_TOKEN in your environment.
        </p>
      </div>
    );
  }

  if (points.length === 0) {
    return (
      <div className={`flex flex-col items-center justify-center bg-zinc-900/50 p-8 text-center ${className}`}>
        <p className="text-3xl">📡</p>
        <p className="mt-3 text-sm text-zinc-400">No GPS points recorded for this shift.</p>
        <p className="mt-1 text-xs text-zinc-600">
          Points are captured when the guard has location enabled during the active shift window.
        </p>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <Map
        ref={mapRef}
        initialViewState={initialView}
        mapStyle={MAP_STYLE}
        mapboxAccessToken={mapboxToken}
        style={{ width: "100%", height: "100%" }}
        attributionControl={false}
        onLoad={fitAll}
      >
        <NavigationControl position="top-right" />

        {geofenceData && (
          <Source id="audit-geofence" type="geojson" data={geofenceData}>
            <Layer id="audit-geofence-fill" type="fill" paint={{ "fill-color": "#a78bfa", "fill-opacity": 0.12 }} />
            <Layer
              id="audit-geofence-line"
              type="line"
              paint={{ "line-color": "#a78bfa", "line-width": 2, "line-opacity": 0.7 }}
            />
          </Source>
        )}

        {trailData && (
          <Source id="audit-trail" type="geojson" data={trailData}>
            <Layer
              id="audit-trail-line"
              type="line"
              paint={{ "line-color": TRAIL_COLOR, "line-width": 2, "line-opacity": 0.35 }}
            />
          </Source>
        )}

        {progressData && (
          <Source id="audit-progress" type="geojson" data={progressData}>
            <Layer
              id="audit-progress-line"
              type="line"
              paint={{ "line-color": TRAIL_COLOR, "line-width": 3.5, "line-opacity": 0.95 }}
            />
          </Source>
        )}

        <Source id="audit-points" type="geojson" data={pointsData}>
          <Layer
            id="audit-points-dots"
            type="circle"
            paint={{
              "circle-radius": 3,
              "circle-color": [
                "match",
                ["get", "inside"],
                1,
                INSIDE_COLOR,
                0,
                OUTSIDE_COLOR,
                "#9CA3AF",
              ],
              "circle-opacity": 0.7,
            }}
          />
        </Source>

        {/* Enter/exit markers */}
        {events.map((e) => (
          <Marker key={e.id} longitude={e.lng} latitude={e.lat} anchor="center">
            <div
              className={`flex h-5 w-5 items-center justify-center rounded-full border-2 border-white text-[9px] font-bold shadow ${
                e.event_type === "enter" ? "bg-emerald-500 text-white" : "bg-rose-500 text-white"
              }`}
              title={`${e.event_type} · ${new Date(e.occurred_at).toLocaleString("en-GB")}`}
            >
              {e.event_type === "enter" ? "IN" : "EX"}
            </div>
          </Marker>
        ))}

        {first && (
          <Marker longitude={first.lng} latitude={first.lat} anchor="center">
            <div className="h-3 w-3 rounded-full border-2 border-white bg-emerald-500 shadow" title="Start" />
          </Marker>
        )}
        {last && (
          <Marker longitude={last.lng} latitude={last.lat} anchor="center">
            <div className="h-3 w-3 rounded-full border-2 border-white bg-zinc-300 shadow" title="End" />
          </Marker>
        )}

        {/* Playhead */}
        {current && (
          <Marker longitude={current.lng} latitude={current.lat} anchor="center">
            <div className="relative">
              <span
                className={`absolute inset-0 animate-ping rounded-full opacity-75 ${
                  current.insideGeofence === false ? "bg-rose-400" : "bg-sky-400"
                }`}
              />
              <div
                className={`relative h-4 w-4 rounded-full border-2 border-white shadow-lg ${
                  current.insideGeofence === false ? "bg-rose-500" : "bg-sky-500"
                }`}
              />
            </div>
          </Marker>
        )}
      </Map>

      {/* Playback controls */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (index >= points.length - 1) setIndex(0);
              setPlaying((p) => !p);
            }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-black shadow transition hover:scale-105"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? (
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                <rect x="5" y="4" width="3.5" height="12" rx="1" />
                <rect x="11.5" y="4" width="3.5" height="12" rx="1" />
              </svg>
            ) : (
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                <path d="M6 4l10 6-10 6V4z" />
              </svg>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <input
              type="range"
              min={0}
              max={Math.max(0, points.length - 1)}
              value={index}
              onChange={(e) => {
                setPlaying(false);
                setIndex(Number(e.target.value));
              }}
              className="w-full accent-sky-500"
            />
            <div className="mt-0.5 flex items-center justify-between text-[11px] text-zinc-300">
              <span>{current ? new Date(current.recorded_at).toLocaleString("en-GB") : "—"}</span>
              <span>
                {index + 1}/{points.length}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`rounded px-2 py-1 text-xs font-medium transition ${
                  speed === sp ? "bg-sky-500 text-white" : "bg-white/10 text-zinc-300 hover:bg-white/20"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Current-point zone badge */}
      {current && current.insideGeofence != null && (
        <div className="absolute left-3 top-3">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold shadow ${
              current.insideGeofence
                ? "bg-emerald-500/90 text-white"
                : "bg-rose-500/90 text-white"
            }`}
          >
            {current.insideGeofence ? "Inside geofence" : "Outside geofence"}
            {current.distanceMeters != null && !current.insideGeofence
              ? ` · ${current.distanceMeters}m out`
              : ""}
          </span>
        </div>
      )}
    </div>
  );
}
