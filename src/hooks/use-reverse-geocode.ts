"use client";

import { useEffect, useRef, useState } from "react";
import { isValidPin } from "@/lib/geo";
import type { ResolvedPlace } from "@/lib/reverse-geocode";
import { reverseGeocodePlace } from "@/lib/reverse-geocode.functions";

export type ReverseGeocodeStatus = "idle" | "loading" | "ready" | "error";

/**
 * Debounced reverse geocoding for a pin.
 *
 * - Waits `debounceMs` after the pin stops moving, so dragging across the
 *   map doesn't fire a Nominatim request per pixel (policy: ≤1 req/s).
 * - Caches results by 5dp-rounded coordinates (~1m) for the life of the
 *   mounted picker, so dragging back to the same spot is free.
 * - Never throws: failures set status "error" and place stays null; the
 *   form simply keeps whatever the user typed.
 */
export function useReverseGeocode(
  pin: { lat: number; lng: number } | null,
  opts?: { enabled?: boolean; debounceMs?: number },
) {
  const enabled = opts?.enabled ?? true;
  const debounceMs = opts?.debounceMs ?? 700;
  const [place, setPlace] = useState<ResolvedPlace | null>(null);
  const [status, setStatus] = useState<ReverseGeocodeStatus>("idle");
  const cacheRef = useRef(new Map<string, ResolvedPlace>());

  const lat = pin?.lat;
  const lng = pin?.lng;

  useEffect(() => {
    if (!enabled || lat == null || lng == null || !isValidPin(lat, lng)) {
      setPlace(null);
      setStatus("idle");
      return;
    }
    const key = `${Math.round(lat * 1e5)},${Math.round(lng * 1e5)}`;
    const cached = cacheRef.current.get(key);
    if (cached) {
      setPlace(cached);
      setStatus("ready");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const resolved = await reverseGeocodePlace({ data: { lat, lng } });
          if (cancelled) return;
          if (resolved) {
            cacheRef.current.set(key, resolved);
            setPlace(resolved);
            setStatus("ready");
          } else {
            setPlace(null);
            setStatus("error");
          }
        } catch {
          if (cancelled) return;
          setPlace(null);
          setStatus("error");
        }
      })();
    }, debounceMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, lat, lng, debounceMs]);

  return { place, status };
}
