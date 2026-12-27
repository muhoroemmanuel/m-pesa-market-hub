"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { averageFixes, isFresh, isValidPin, type GeoFix } from "@/lib/geo";

export type LocationStatus =
  | "idle"
  | "requesting"
  | "watching"
  | "denied"
  | "unavailable"
  | "timeout"
  | "poor-accuracy";

export interface PreciseLocation {
  lat: number;
  lng: number;
  /** Always show this to the user — a pin without accuracy is a guess. */
  accuracy: number;
  timestamp: number;
  source: "gps" | "manual";
}

/**
 * High-accuracy location hook.
 *
 * The old checkout/seller code called getCurrentPosition() once with
 * { enableHighAccuracy: true, timeout: 10000 } — no maximumAge (so a cached
 * fix could be returned), no accuracy check, and the reported accuracy was
 * thrown away. A single fix indoors in Nairobi CBD can be 200m+ off.
 *
 * This hook instead:
 *  - enableHighAccuracy: true, maximumAge: 0 (never accept a cached fix)
 *  - watchPosition, collecting up to `fixesToAverage` fixes
 *  - weighted-averages them by 1/accuracy² (see averageFixes in lib/geo)
 *  - rejects fixes worse than `maxAccuracyM` and pins outside Kenya
 *  - exposes permission state so the UI can fall back to a manual pin
 */
export function usePreciseLocation(opts?: {
  maxAccuracyM?: number;
  fixesToAverage?: number;
  staleAfterMs?: number;
}) {
  const maxAccuracyM = opts?.maxAccuracyM ?? 100;
  const fixesToAverage = opts?.fixesToAverage ?? 4;
  const staleAfterMs = opts?.staleAfterMs ?? 30_000;

  const [location, setLocation] = useState<PreciseLocation | null>(null);
  const [status, setStatus] = useState<LocationStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const watchId = useRef<number | null>(null);
  const fixes = useRef<GeoFix[]>([]);

  const stop = useCallback(() => {
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  const requestLocation = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setStatus("unavailable");
      setError("Geolocation is not supported on this device/browser.");
      return;
    }
    setStatus("requesting");
    setError(null);
    fixes.current = [];

    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const fix: GeoFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp,
        };
        if (!isFresh(fix, staleAfterMs)) return;
        if (!isValidPin(fix.lat, fix.lng)) return;
        if (fix.accuracy > maxAccuracyM) {
          // Keep watching — accuracy often improves within seconds.
          setStatus("poor-accuracy");
          return;
        }
        fixes.current.push(fix);
        if (fixes.current.length > fixesToAverage) fixes.current.shift();
        const avg = averageFixes(fixes.current);
        setLocation({ lat: avg.lat, lng: avg.lng, accuracy: avg.accuracy, timestamp: avg.timestamp, source: "gps" });
        setStatus("watching");
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus("denied");
          setError("Location permission denied. Drag the pin on the map instead.");
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatus("unavailable");
          setError("Position unavailable. Drag the pin on the map instead.");
        } else {
          setStatus("timeout");
          setError("Location timed out. Drag the pin on the map instead.");
        }
        stop();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  }, [maxAccuracyM, fixesToAverage, staleAfterMs, stop]);

  // Never track in the background without consent.
  useEffect(() => stop, [stop]);

  /** Call after the user confirms a pin on the map. */
  const setManualLocation = useCallback((lat: number, lng: number) => {
    if (!isValidPin(lat, lng)) return;
    setLocation({ lat, lng, accuracy: 0, timestamp: Date.now(), source: "manual" });
    setStatus("watching");
  }, []);

  return { location, status, error, requestLocation, setManualLocation, stop };
}
