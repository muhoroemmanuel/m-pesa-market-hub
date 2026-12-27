/**
 * Pure reverse-geocoding helpers — no network, no browser APIs.
 * Safe to import from client components, TanStack server functions, and tests.
 *
 * Input shape is the OpenStreetMap Nominatim `reverse` JSON response
 * (format=jsonv2&addressdetails=1):
 * {
 *   display_name: "Rhapta Road, Westlands, Nairobi, Kenya",
 *   address: { road, suburb, city, county, ... }
 * }
 */

export interface ResolvedPlace {
  /** e.g. "12 Rhapta Road" (house number included when OSM knows it) */
  road: string;
  /** Estate/neighbourhood, e.g. "Westlands" */
  suburb: string;
  /** Town/city, e.g. "Nairobi" / "Thika" */
  area: string;
  /** County without the " County" suffix, e.g. "Nairobi" */
  county: string;
  /** Full Nominatim display name — last-resort fallback text */
  displayName: string;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const cleanCounty = (c: string): string => c.replace(/\s+County$/i, "").trim();

/** Parse an unknown Nominatim payload into a ResolvedPlace, or null if unusable. */
export function parseNominatimAddress(payload: unknown): ResolvedPlace | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const displayName = str(root["display_name"]);
  const raw = root["address"];
  if (!raw || typeof raw !== "object") {
    return displayName ? { road: "", suburb: "", area: "", county: "", displayName } : null;
  }
  const a = raw as Record<string, unknown>;
  const road = [str(a["house_number"]), str(a["road"])].filter(Boolean).join(" ");
  const suburb =
    str(a["suburb"]) || str(a["neighbourhood"]) || str(a["quarter"]) || str(a["residential"]) || str(a["city_district"]);
  const rawCounty = str(a["county"]) || str(a["state"]);
  const area =
    str(a["city"]) || str(a["town"]) || str(a["village"]) || str(a["municipality"]) || cleanCounty(rawCounty);
  const county = cleanCounty(rawCounty);
  const place: ResolvedPlace = { road, suburb, area, county, displayName };
  if (!road && !suburb && !area && !displayName) return null;
  return place;
}

function dedupe(parts: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    const key = t.toLowerCase();
    if (t && !seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

/** Checkout "Area / town" field. Falls back suburb → county → "". */
export function placeArea(p: ResolvedPlace): string {
  return p.area || p.suburb || p.county;
}

/** Checkout "Estate / road" (street) field: "Westlands, Rhapta Road". */
export function placeStreet(p: ResolvedPlace): string {
  return dedupe([p.suburb, p.road]).join(", ");
}

/** One-line address for single-line fields (seller shop location):
 *  "Rhapta Road, Westlands, Nairobi". Falls back to Nominatim's display name. */
export function composePlaceLine(p: ResolvedPlace): string {
  const line = dedupe([p.road, p.suburb, p.area]).join(", ");
  return line || p.displayName;
}
