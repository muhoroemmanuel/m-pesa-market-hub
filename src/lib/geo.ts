/**
 * Pure geo helpers — no browser APIs, safe to import on server + client.
 * All distances in metres. Lat/lng kept at full double precision (6dp ≈ 11cm).
 */

export interface GeoFix {
  lat: number;
  lng: number;
  /** Browser-reported accuracy radius in metres (coords.accuracy). */
  accuracy: number;
  timestamp: number;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** Nairobi CBD — default map centre when GPS is unavailable. Never use IP location. */
export const NAIROBI: LatLng = { lat: -1.2921, lng: 36.8219 };

/**
 * Kenya bounding box (with a small margin). This marketplace only serves Kenya,
 * so a pin outside it is either a swapped lat/lng, a (0,0) "no fix" sentinel,
 * or a stale cached fix from another country — all should be rejected.
 */
export const KENYA_BBOX = { minLat: -5.0, maxLat: 5.1, minLng: 33.9, maxLng: 41.9 } as const;

export function isInKenya({ lat, lng }: LatLng): boolean {
  return lat >= KENYA_BBOX.minLat && lat <= KENYA_BBOX.maxLat && lng >= KENYA_BBOX.minLng && lng <= KENYA_BBOX.maxLng;
}

/**
 * Strict pin validation. Replaces the old check that accepted (0,0) — a point
 * in the Gulf of Guinea — and any coordinate on Earth.
 */
export function isValidPin(lat: number | null | undefined, lng: number | null | undefined): boolean {
  if (lat == null || lng == null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false; // "no fix" sentinel
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return isInKenya({ lat, lng });
}

/** Great-circle distance in metres. For display / small-list sorting only —
 *  use PostGIS ST_Distance for DB radius search at scale (see LOCATION_UPGRADE.md). */
export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  if (!Number.isFinite(m)) return "";
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

/** A fix is usable only if recent. Stale fixes are a top cause of wrong pins. */
export function isFresh(fix: GeoFix, staleAfterMs = 30_000): boolean {
  return Date.now() - fix.timestamp <= staleAfterMs;
}

/**
 * Weighted average of GPS fixes, weight = 1/accuracy².
 * A ±10m fix counts ~100× more than a ±100m fix. Standing still and
 * collecting 4 fixes typically cuts error from ~80m to ~15m.
 */
export function averageFixes(fixes: GeoFix[]): GeoFix {
  if (fixes.length === 0) throw new Error("averageFixes: no fixes");
  let wSum = 0;
  let latSum = 0;
  let lngSum = 0;
  let accSum = 0;
  for (const f of fixes) {
    const w = 1 / Math.max(f.accuracy, 1) ** 2;
    wSum += w;
    latSum += f.lat * w;
    lngSum += f.lng * w;
    accSum += f.accuracy * w;
  }
  return {
    lat: latSum / wSum,
    lng: lngSum / wSum,
    accuracy: accSum / wSum,
    timestamp: Math.max(...fixes.map((f) => f.timestamp)),
  };
}

/** Round for DISPLAY only (5dp ≈ 1.1m). Never round before storing. */
export const roundForDisplay = (n: number) => Math.round(n * 1e5) / 1e5;

/**
 * Live-tracking throttle: report a new rider position only when the rider
 * has moved `minMoveM` metres OR `minIntervalMs` has elapsed since the last
 * report (whichever comes first). Keeps GPS/battery/network sane while a
 * moving rider still updates every ~10–25m of travel.
 */
export function shouldSendPosition(
  last: GeoFix | null | undefined,
  next: GeoFix,
  opts?: { minIntervalMs?: number; minMoveM?: number },
): boolean {
  if (!last) return true;
  const minIntervalMs = opts?.minIntervalMs ?? 10_000;
  const minMoveM = opts?.minMoveM ?? 25;
  if (next.timestamp - last.timestamp >= minIntervalMs) return true;
  return haversineM(last, next) >= minMoveM;
}

/** Human age of a timestamp: "just now", "45 sec ago", "3 min ago", "2 h ago". */
export function formatAge(timestamp: number, now: number = Date.now()): string {
  const secs = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (secs < 15) return "just now";
  if (secs < 60) return `${secs} sec ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
