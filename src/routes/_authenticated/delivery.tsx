import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Bike, CheckCircle2, KeyRound, LoaderCircle, MapPin, MessageCircle, Navigation, Package, Phone, RadioTower, ShieldAlert, Store, Wallet } from "lucide-react";
import { toast } from "sonner";
import { STATUS_LABEL, type OrderStatus } from "@/lib/store";
import { advanceDelivery, claimOrder, confirmDelivery, getOrderPickups, listMyPayouts, listRiders, listVisibleOrders, setRiderAvailability, useLiveTable, type CloudOrder } from "@/lib/orders";
import { directionsUrl, earnings, formatAge, PER_DROP, pickupPins, whatsappUrl } from "@/lib/delivery";
import { useLiveRiderPublisher } from "@/hooks/use-live-rider";
import { normalizePhone } from "@/lib/mpesa";
import { DeliveryMap, type Pin } from "@/components/soko/DeliveryMap";
import { Input } from "@/components/ui/input";
import { kes } from "@/lib/format";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PanelHeader } from "@/components/soko/PanelHeader";
import { Stat, StatusBadge } from "@/components/soko/Timeline";

export const Route = createFileRoute("/_authenticated/delivery")({
  head: () => ({
    meta: [
      { title: "Delivery Panel — Soko" },
      { name: "description", content: "Riders claim and deliver Soko orders and track daily earnings." },
      { property: "og:title", content: "Delivery Panel — Soko" },
      { property: "og:description", content: "Riders claim and deliver Soko orders and track daily earnings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DeliveryPanel,
});

const NEXT: Partial<Record<OrderStatus, OrderStatus>> = { ready: "picked_up", picked_up: "on_the_way" };

function DeliveryPanel() {
  const { user, roles, loading } = useAuth();
  const qc = useQueryClient();
  const isRider = roles.includes("delivery");
  const ordersKey = ["rider-orders", user?.id];
  const riderKey = ["rider-self", user?.id];
  const { data: orders = [], isLoading } = useQuery({ queryKey: ordersKey, queryFn: listVisibleOrders, enabled: !!user && isRider });
  const { data: me } = useQuery({ queryKey: riderKey, queryFn: async () => (await listRiders()).find((r) => r.userId === user?.id) ?? null, enabled: !!user && isRider });
  const payKey = ["rider-payouts", user?.id];
  const { data: payouts = [] } = useQuery({ queryKey: payKey, queryFn: listMyPayouts, enabled: !!user && isRider });
  useLiveTable("orders", user && isRider ? "*" : null, [ordersKey]);
  useLiveTable("riders", user && isRider ? `user_id=eq.${user.id}` : null, [riderKey]);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ordersKey }), qc.invalidateQueries({ queryKey: riderKey }), qc.invalidateQueries({ queryKey: payKey })]);
  const act = useMutation({
    mutationFn: async (a: { kind: "claim" | "advance"; id: string }) => (a.kind === "claim" ? claimOrder(a.id) : advanceDelivery(a.id)),
    onSuccess: (_d, a) => { toast.success(a.kind === "claim" ? `${a.id} is yours` : `${a.id} updated`); void refresh(); },
    onError: (e) => { toast.error(e.message); void refresh(); },
  });
  const avail = useMutation({ mutationFn: setRiderAvailability, onSuccess: () => void refresh(), onError: (e) => toast.error(e.message) });

  if (loading) return <div className="mx-auto max-w-3xl px-4 py-16"><LoaderCircle className="size-7 animate-spin text-primary" /></div>;
  if (!isRider) return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><ShieldAlert className="mx-auto size-12 text-primary" /><h1 className="mt-4 text-3xl font-extrabold">Rider access required</h1><p className="mt-3 text-muted-foreground">This panel is for delivery riders. An administrator adds riders to the roster from the Admin panel.</p></div>;

  const mine = orders.filter((o) => o.riderUserId === user?.id);
  const active = mine.filter((o) => o.status !== "delivered");
  const pool = orders.filter((o) => o.status === "ready" && !o.riderUserId);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const today = earnings(payouts, start);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <PanelHeader eyebrow="Delivery panel" title={`Habari, ${(me?.name ?? "rider").split(" ")[0]}`}>
        {me && <label className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-semibold">
          <Switch checked={me.isAvailable} disabled={avail.isPending || !me.isActive} onCheckedChange={(v) => avail.mutate(v)} aria-label="Available for deliveries" />
          {me.isAvailable ? "Available" : "Off duty"}
        </label>}
      </PanelHeader>
      {me && !me.isActive && <p className="mb-4 rounded-2xl bg-destructive/10 p-3 text-sm text-destructive">Your rider account is paused by an administrator.</p>}

      <div className="rounded-3xl bg-hero p-5 text-primary-foreground shadow-lift">
        <p className="flex items-center gap-2 text-sm text-primary-foreground/80"><Wallet className="size-4" /> Today's earnings</p>
        <p className="mt-1 font-display text-4xl font-extrabold">{kes(today.total)}</p>
        <p className="text-sm text-primary-foreground/80">{today.count} drops × {kes(PER_DROP)}{me?.zone ? ` · zone ${me.zone}` : ""}</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Stat label="Active" value={String(active.length)} icon={<Bike className="size-4" />} />
        <Stat label="All-time drops" value={String(payouts.length)} icon={<CheckCircle2 className="size-4" />} />
      </div>

      {isLoading && <LoaderCircle className="mx-auto mt-8 size-7 animate-spin text-primary" />}

      <h2 className="mt-8 mb-3 text-xl font-bold">My deliveries</h2>
      {active.length === 0 && <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">No active delivery. {me?.isAvailable ? "The next ready order is assigned to you automatically, or claim one below." : "Switch to Available to receive orders."}</p>}
      <div className="space-y-4">
        {active.map((o) => {
          const next = NEXT[o.status];
          return <OrderCard key={o.id} o={o} detailed>
            {next && <Button size="lg" className="mt-4 h-14 w-full rounded-2xl text-base" disabled={act.isPending} onClick={() => act.mutate({ kind: "advance", id: o.id })}>Mark "{STATUS_LABEL[next]}"</Button>}
            {o.status === "on_the_way" && <CodeForm orderId={o.id} onDone={() => void refresh()} />}
          </OrderCard>;
        })}
      </div>

      <h2 className="mt-8 mb-3 text-xl font-bold">Ready for pickup <span className="text-sm font-normal text-muted-foreground">({pool.length})</span></h2>
      {pool.length === 0 && <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">No orders waiting for a rider.</p>}
      <div className="space-y-4">
        {pool.map((o) => <OrderCard key={o.id} o={o}><Button size="lg" variant="outline" className="mt-4 h-12 w-full rounded-2xl" disabled={act.isPending || active.length > 0 || !me?.isAvailable} onClick={() => act.mutate({ kind: "claim", id: o.id })}>{active.length > 0 ? "Finish your current delivery first" : !me?.isAvailable ? "Go available to claim" : "Claim & deliver"}</Button></OrderCard>)}
      </div>
    </div>
  );
}

function CodeForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [locked, setLocked] = useState(false);
  const m = useMutation({
    mutationFn: () => confirmDelivery(orderId, code),
    onSuccess: (left) => {
      if (left < 0) { toast.success(`${orderId} delivered — ${kes(PER_DROP)} earned`); onDone(); }
      else { setLocked(left === 0); toast.error(left > 0 ? `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left` : "Wrong code. No tries left — contact an admin"); setCode(""); }
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <form className="mt-4 rounded-2xl bg-muted p-3" onSubmit={(e) => { e.preventDefault(); if (code.length === 4 && !locked && !m.isPending) m.mutate(); }}>
      <label htmlFor={`code-${orderId}`} className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="size-4 text-primary" /> Customer's delivery code</label>
      <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Input id={`code-${orderId}`} inputMode="numeric" maxLength={4} disabled={locked || m.isPending} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="4 digits" className="h-12 text-center text-lg" />
        <Button type="submit" size="lg" className="h-12 rounded-xl" disabled={locked || code.length !== 4 || m.isPending}>Confirm delivered</Button>
      </div>
      {locked && <p role="alert" className="mt-2 text-sm text-destructive">No attempts left. Contact an administrator.</p>}
    </form>
  );
}

function ContactLinks({ phone }: { phone: string }) {
  if (!phone) return null;
  const tel = normalizePhone(phone);
  return (
    <span className="flex flex-wrap gap-3">
      <a href={`tel:+${tel}`} className="inline-flex items-center gap-1 font-semibold text-primary"><Phone className="size-4" /> Call</a>
      <a href={whatsappUrl(phone)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary"><MessageCircle className="size-4" /> WhatsApp</a>
    </span>
  );
}

function DirectionsButton({ lat, lng, text, label }: { lat: number | null; lng: number | null; text: string; label: string }) {
  return <Button asChild variant="outline" size="sm" className="rounded-full"><a href={directionsUrl({ lat, lng, text })} target="_blank" rel="noreferrer"><Navigation className="size-4" /> {label}</a></Button>;
}

function OrderCard({ o, children, detailed = false }: { o: CloudOrder; children?: React.ReactNode; detailed?: boolean }) {
  const { data: pickups = [] } = useQuery({ queryKey: ["pickups", o.id], queryFn: () => getOrderPickups(o.id) });
  const toPickup = o.status === "ready";
  // Live sharing is opt-in per order: GPS watches only while the rider has it on.
  const [sharing, setSharing] = useState(false);
  const live = useLiveRiderPublisher(detailed ? o.id : null, detailed && sharing);
  const pins: Pin[] = [
    ...pickupPins(pickups),
    ...(o.lat != null && o.lng != null ? [{ lat: o.lat, lng: o.lng, label: o.customer, kind: "dropoff" as const }] : []),
    ...(detailed && live.position ? [{ lat: live.position.lat, lng: live.position.lng, label: "You (live)", kind: "rider" as const, accuracy: live.position.accuracy }] : []),
  ];
  return (
    <div className="rounded-3xl border bg-card p-5 shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0"><p className="truncate font-display text-xl font-bold">{o.customer}</p><p className="text-xs text-muted-foreground">{o.id} · {kes(o.total)} paid via M-Pesa</p></div>
        <StatusBadge status={o.status} />
      </div>
      {detailed && <div className="mt-4"><DeliveryMap pins={pins} /></div>}
      {detailed && (
        <div className="mt-3 rounded-2xl border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold"><RadioTower className="size-4 text-primary" /> Live location for customer</p>
            <Button type="button" size="sm" variant={sharing ? "destructive" : "outline"} className="rounded-full" disabled={o.status === "delivered"} onClick={() => setSharing((v) => !v)}>
              {sharing ? "Stop sharing" : "Share my live location"}
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {sharing
              ? live.status === "watching" && live.position
                ? `Sharing now · ±${Math.round(live.position.accuracy)}m · updated ${formatAge(live.position.timestamp)}`
                : live.status === "poor-accuracy"
                  ? "GPS is too weak to share yet — move outdoors. Your exact position is not being sent."
                  : "Waiting for GPS… keep this page open."
              : "Off — the customer can only see you while you share, and only on this order."}
          </p>
          {sharing && live.error && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{live.error}</p>}
        </div>
      )}
      <ol className="mt-4 space-y-3 text-sm">
        {pickups.map((p, idx) => {
          const items = o.items.filter((i) => i.sellerId === p.sellerId);
          return (
            <li key={p.sellerId} className={`rounded-2xl border p-3 ${toPickup ? "border-primary/40 bg-primary/5" : "opacity-70"}`}>
              <p className="flex items-center gap-2 font-semibold"><Store className="size-4 shrink-0 text-primary" /> Pick up {pickups.length > 1 ? `${idx + 1}/${pickups.length}` : ""} · {p.name}</p>
              <p className="mt-1 flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{p.location || "Address not set — call the shop"}</p>
              <p className="mt-1 flex items-start gap-2"><Package className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
              {detailed && <div className="mt-2 flex flex-wrap items-center gap-3"><ContactLinks phone={p.phone} />{(p.location || p.lat != null) && <DirectionsButton lat={p.lat} lng={p.lng} text={p.location} label="Directions to shop" />}</div>}
            </li>
          );
        })}
        <li className={`rounded-2xl border p-3 ${!toPickup ? "border-primary/40 bg-primary/5" : ""}`}>
          <p className="flex items-center gap-2 font-semibold"><Bike className="size-4 shrink-0 text-gold" /> Deliver to {o.customer}</p>
          <p className="mt-1 flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{o.location}{o.lat != null && <span className="text-xs text-muted-foreground">(pinned)</span>}</p>
          {detailed && <div className="mt-2 flex flex-wrap items-center gap-3"><ContactLinks phone={o.phone} /><DirectionsButton lat={o.lat} lng={o.lng} text={o.location} label="Directions to customer" /></div>}
        </li>
      </ol>
      {children}
    </div>
  );
}
