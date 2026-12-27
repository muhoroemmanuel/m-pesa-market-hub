import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { parseNominatimAddress, type ResolvedPlace } from "@/lib/reverse-geocode";

/**
 * Reverse geocode (lat/lng → road/suburb/town) via OpenStreetMap Nominatim.
 *
 * Runs server-side so we can send a proper identifying User-Agent
 * (Nominatim's usage policy requires it and blocks anonymous bulk use).
 * Callers must debounce — the hook does (700ms) and caches by rounded coords.
 * Any upstream failure resolves to `null` so the UI quietly falls back to
 * manual typing instead of surfacing an error toast mid-checkout.
 */
export const reverseGeocodePlace = createServerFn({ method: "GET" })
  .inputValidator(
    z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    }),
  )
  .handler(async ({ data }): Promise<ResolvedPlace | null> => {
    try {
      const url =
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
        `&lat=${data.lat}&lon=${data.lng}&zoom=18&addressdetails=1`;
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "Accept-Language": "en",
          "User-Agent": "m-pesa-market-hub/1.0 (Soko marketplace reverse geocoding)",
        },
      });
      if (!res.ok) return null;
      return parseNominatimAddress(await res.json().catch(() => null));
    } catch {
      return null;
    }
  });
