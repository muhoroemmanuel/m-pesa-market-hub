/** Pure delivery helpers shared by checkout, rider and customer screens. */
export const PER_DROP = 150;
export const MAX_CODE_TRIES = 5;

export type Address = { area: string; street: string; building: string; landmark: string; lat: number | null; lng: number | null };
export const emptyAddress: Address = { area: "", street: "", building: "", landmark: "", lat: null, lng: null };

export function addressError(a: Address): string | null {
  if (a.area.trim().length < 2) return "Enter your area or town";
  if (a.street.trim().length < 2) return "Enter your estate, road or street";
  return null;
}

/** Same format the database saves as the order's one-line location. */
export function composeAddress(a: Pick<Address, "area" | "street" | "building" | "landmark">): string {
  const main = [a.building, a.street, a.area].map((s) => s.trim()).filter(Boolean).join(", ");
  return a.landmark.trim() ? `${main} (${a.landmark.trim()})` : main;
}

export function directionsUrl(dest: { lat: number | null; lng: number | null; text: string }): string {
  const d = dest.lat != null && dest.lng != null ? `${dest.lat},${dest.lng}` : dest.text;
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
