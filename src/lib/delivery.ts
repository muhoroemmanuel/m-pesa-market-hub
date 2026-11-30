/** Pure delivery helpers shared by checkout, rider and customer screens. */
export const PER_DROP = 150;
export const MAX_CODE_TRIES = 5;

export type Address = { area: string; street: string; building: string; landmark: string; lat: number | null; lng: number | null };
export const emptyAddress: Address = { area: "", street: "", building: "", landmark: "", lat: null, lng: null };

export function validPin(lat: number | null, lng: number | null): boolean {
  return lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function pickupPins(pickups: { lat: number | null; lng: number | null; name: string }[]) {
  return pickups.flatMap((p) => p.lat !== null && p.lng !== null && validPin(p.lat, p.lng)
    ? [{ lat: p.lat, lng: p.lng, label: p.name, kind: "pickup" as const }] : []);
}

export function addressError(a: Address): string | null {
  if (a.area.trim().length < 2) return "Enter your area or town";
  if (a.street.trim().length < 2) return "Enter your estate, road or street";
  if ((a.lat !== null || a.lng !== null) && !validPin(a.lat, a.lng)) return "Invalid map pin — update your location";
  return null;
}

/** Same format the database saves as the order's one-line location. */
export function composeAddress(a: Pick<Address, "area" | "street" | "building" | "landmark">): string {
  const main = [a.building, a.street, a.area].map((s) => s.trim()).filter(Boolean).join(", ");
  return a.landmark.trim() ? `${main} (${a.landmark.trim()})` : main;
}

export function directionsUrl(dest: { lat: number | null; lng: number | null; text: string }): string {
  const d = validPin(dest.lat, dest.lng) ? `${dest.lat},${dest.lng}` : dest.text;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d)}&travelmode=driving`;
}

/** Accepts 2547…, 07…, +2547… */
export function whatsappUrl(phone: string): string {
  let p = phone.replace(/\D/g, "");
  if (p.startsWith("0")) p = "254" + p.slice(1);
  return `https://wa.me/${p}`;
}

export function earnings(payouts: { amount: number; createdAt: string }[], since: Date) {
  const list = payouts.filter((p) => new Date(p.createdAt).getTime() >= since.getTime());
  return { count: list.length, total: list.reduce((a, p) => a + p.amount, 0) };
}
