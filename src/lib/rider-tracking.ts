import { supabase } from "@/integrations/supabase/client";
import { isValidPin, type GeoFix } from "@/lib/geo";

/**
 * Live rider location — data boundary (same pattern as lib/orders.ts).
 *
 * Two transports, deliberately:
 *  1. **Realtime broadcast** on channel `live-delivery-<orderId>` — instant,
 *     ephemeral, works today with no schema change. Payload is coordinates
 *     only, no PII.
 *  2. **Persisted last-known position** via the `update_rider_location` /
 *     `get_rider_live_position` RPCs (see docs/phase3-live-rider-tracking.sql).
 *     These are SECURITY DEFINER because `riders` RLS only lets a rider read
 *     their OWN row — a customer polling the table directly would see nothing.
 *     Until that SQL is applied via Lovable, persistence calls fail softly
 *     (return false/null) and broadcast still carries the live updates.
 */

export function riderChannelName(orderId: string): string {
  return `live-delivery-${orderId}`;
}

/** Persist the rider's current position. Returns false if storage isn't live yet. */
export async function reportRiderPosition(orderId: string, pos: GeoFix): Promise<boolean> {
  if (!isValidPin(pos.lat, pos.lng)) return false;
  try {
    // RPC is added by docs/phase3-live-rider-tracking.sql — not in generated types yet.
    const { error } = await (supabase as never as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    }).rpc("update_rider_location", {
      p_order_id: orderId,
      p_lat: pos.lat,
      p_lng: pos.lng,
      p_accuracy_m: pos.accuracy,
    });
    return !error;
  } catch {
    return false;
  }
}

/** Last-known rider position for an order (polling fallback). Null if unavailable/stale-row absent. */
export async function getRiderLivePosition(orderId: string): Promise<GeoFix | null> {
  try {
    const { data, error } = await (supabase as never as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    }).rpc("get_rider_live_position", { p_order_id: orderId });
    if (error || !data) return null;
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
    if (!row) return null;
    const lat = Number(row["lat"] ?? row["current_lat"]);
    const lng = Number(row["lng"] ?? row["current_lng"]);
    if (!isValidPin(lat, lng)) return null;
    const updated = row["updated_at"] ?? row["location_updated_at"];
    return {
      lat,
      lng,
      accuracy: Number(row["accuracy_m"] ?? row["current_accuracy_m"] ?? 0) || 0,
      timestamp: updated ? new Date(String(updated)).getTime() : Date.now(),
    };
  } catch {
    return null;
  }
}
