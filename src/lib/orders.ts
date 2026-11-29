import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Address } from "@/lib/delivery";
import { STATUS_FLOW, type Order, type OrderStatus } from "@/lib/store";

export type CloudOrder = Order & { riderName: string | null; riderPhone: string | null; riderUserId: string | null; landmark: string; lat: number | null; lng: number | null };

const SELECT = "id, customer_name, phone, location, total, status, receipt, rider_id, rider_name, rider_phone, created_at, address_landmark, delivery_lat, delivery_lng, order_items(product_id, seller_id, name, price, qty, ready), order_status_history(status, at)";

type Row = {
  id: string; customer_name: string; phone: string; location: string; total: number; status: string; receipt: string;
  rider_id: string | null; rider_name: string | null; rider_phone: string | null; created_at: string;
  address_landmark: string; delivery_lat: number | null; delivery_lng: number | null;
  order_items: { product_id: string; seller_id: string; name: string; price: number; qty: number; ready: boolean }[];
  order_status_history: { status: string; at: string }[];
};

const asStatus = (s: string): OrderStatus => (STATUS_FLOW.includes(s as OrderStatus) ? (s as OrderStatus) : "paid");

function map(r: Row): CloudOrder {
  return {
    id: r.id, customer: r.customer_name, phone: r.phone, location: r.location, total: r.total, status: asStatus(r.status), receipt: r.receipt,
    createdAt: new Date(r.created_at).getTime(), riderName: r.rider_name, riderPhone: r.rider_phone, riderUserId: r.rider_id,
    landmark: r.address_landmark, lat: r.delivery_lat, lng: r.delivery_lng,
    items: r.order_items.map((i) => ({ productId: i.product_id, sellerId: i.seller_id, name: i.name, price: i.price, qty: i.qty, ready: i.ready })),
    history: r.order_status_history.map((h) => ({ status: asStatus(h.status), at: new Date(h.at).getTime() })).sort((a, b) => a.at - b.at),
  };
}

export async function listMyOrders(userId: string): Promise<CloudOrder[]> {
  const { data, error } = await supabase.from("orders").select(SELECT).eq("customer_id", userId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as Row[]).map(map);
}

export async function getOrder(id: string): Promise<CloudOrder | null> {
  const { data, error } = await supabase.from("orders").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? map(data as unknown as Row) : null;
}

/** Orders containing this seller's products (RLS limits items to the seller's own). */
export async function listSellerOrders(sellerId: string): Promise<CloudOrder[]> {
  const { data, error } = await supabase.from("orders").select(SELECT.replace("order_items(", "order_items!inner(")).eq("order_items.seller_id", sellerId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as Row[]).map(map);
}

/** Admin: every order. Rider: assigned orders + free ready pool (RLS enforces both). */
export async function listVisibleOrders(): Promise<CloudOrder[]> {
  const { data, error } = await supabase.from("orders").select(SELECT).order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return (data as unknown as Row[]).map(map);
}

export type RiderRow = { userId: string; name: string; phone: string; zone: string; isActive: boolean; isAvailable: boolean };
export async function listRiders(): Promise<RiderRow[]> {
  const { data, error } = await supabase.from("riders").select("user_id, name, phone, zone, is_active, is_available").order("name");
  if (error) throw error;
  return data.map((r) => ({ userId: r.user_id, name: r.name, phone: r.phone, zone: r.zone, isActive: r.is_active, isAvailable: r.is_available }));
}

const rpc = async (fn: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await fn; if (error) throw new Error(error.message); };
export const claimOrder = (id: string) => rpc(supabase.rpc("claim_order", { p_order_id: id }));
export const advanceDelivery = (id: string) => rpc(supabase.rpc("advance_delivery", { p_order_id: id }));
export const setRiderAvailability = (available: boolean) => rpc(supabase.rpc("set_rider_availability", { p_available: available }));
/** riderId null = auto-assign the next free rider. */
export const adminAssignRider = (orderId: string, riderId: string | null) =>
  rpc(supabase.rpc("admin_assign_rider", { p_order_id: orderId, p_rider: riderId as string }));
export const adminUpsertRider = (r: { email: string; name: string; phone: string; zone: string; active: boolean }) =>
  rpc(supabase.rpc("admin_upsert_rider", { p_email: r.email, p_name: r.name, p_phone: r.phone, p_zone: r.zone, p_active: r.active }));

export async function placeCloudOrder(input: { customer: string; phone: string; address: Address; receipt: string; items: { productId: string; qty: number }[] }) {
  const a = input.address;
  const { data, error } = await supabase.rpc("place_order_v2", { p_customer_name: input.customer, p_phone: input.phone, p_area: a.area, p_street: a.street, p_building: a.building, p_landmark: a.landmark, p_lat: a.lat as number, p_lng: a.lng as number, p_receipt: input.receipt, p_items: input.items });
  if (error) throw new Error(error.message);
  return data as string;
}

export type Pickup = { sellerId: string; name: string; location: string; phone: string; lat: number | null; lng: number | null };
export async function getOrderPickups(orderId: string): Promise<Pickup[]> {
  const { data, error } = await supabase.rpc("get_order_pickups", { p_order_id: orderId });
  if (error) throw error;
  return (data ?? []).map((r) => ({ sellerId: r.seller_id, name: r.name, location: r.location, phone: r.phone, lat: r.lat, lng: r.lng }));
}
/** Customer only, while the order is on the way. */
export async function getDeliveryCode(orderId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("get_delivery_code", { p_order_id: orderId });
  if (error) throw error;
  return (data as string | null) ?? null;
}
/** Returns -1 when delivered, otherwise tries left. */
export async function confirmDelivery(orderId: string, code: string): Promise<number> {
  const { data, error } = await supabase.rpc("confirm_delivery", { p_order_id: orderId, p_code: code });
  if (error) throw new Error(error.message);
  return data as number;
}
export async function listMyPayouts(): Promise<{ amount: number; createdAt: string }[]> {
  const { data, error } = await supabase.from("rider_payouts").select("amount, created_at").order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((p) => ({ amount: p.amount, createdAt: p.created_at }));
}

export async function markCloudItemsReady(orderId: string) {
  const { error } = await supabase.rpc("mark_order_items_ready", { p_order_id: orderId });
  if (error) throw new Error(error.message);
}

export type Notice = { id: string; orderId: string | null; title: string; body: string; read: boolean; createdAt: string };
export async function listNotifications(userId: string): Promise<Notice[]> {
  const { data, error } = await supabase.from("notifications").select("id, order_id, title, body, read, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(30);
  if (error) throw error;
  return data.map((n) => ({ id: n.id, orderId: n.order_id, title: n.title, body: n.body, read: n.read, createdAt: n.created_at }));
}
export async function markNotificationsRead(userId: string) {
  await supabase.from("notifications").update({ read: true }).eq("user_id", userId).eq("read", false);
}

/** Live refresh: refetch the given keys when a matching row changes. */
export function useLiveTable(table: "orders" | "notifications" | "riders", filter: string | null, keys: unknown[][], onInsert?: (row: Record<string, unknown>) => void) {
  const qc = useQueryClient();
  const keyStr = JSON.stringify(keys);
  useEffect(() => {
    if (!filter) return;
    const channel = supabase
      .channel(`${table}-${filter}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: table === "notifications" ? "INSERT" : "*", schema: "public", table, ...(filter === "*" ? {} : { filter }) }, (payload) => {
        (JSON.parse(keyStr) as unknown[][]).forEach((k) => qc.invalidateQueries({ queryKey: k }));
        onInsert?.(payload.new as Record<string, unknown>);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, table, filter, keyStr]);
}

export function orderSubtotal(items: { price: number; qty: number }[]) {
  return items.reduce((a, i) => a + i.price * i.qty, 0);
}
