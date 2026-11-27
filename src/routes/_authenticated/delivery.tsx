import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Bike, CheckCircle2, LoaderCircle, MapPin, Package, Phone, ShieldAlert, Wallet } from "lucide-react";
import { toast } from "sonner";
import { STATUS_LABEL, type OrderStatus } from "@/lib/store";
import { advanceDelivery, claimOrder, listRiders, listVisibleOrders, setRiderAvailability, useLiveTable, type CloudOrder } from "@/lib/orders";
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
    ],
  }),
  component: DeliveryPanel,
});

const PER_DROP = 150;
const NEXT: Partial<Record<OrderStatus, OrderStatus>> = { ready: "picked_up", picked_up: "on_the_way", on_the_way: "delivered" };

function DeliveryPanel() {
  const { user, roles, loading } = useAuth();
  const qc = useQueryClient();
  const isRider = roles.includes("delivery");
  const ordersKey = ["rider-orders", user?.id];
  const riderKey = ["rider-self", user?.id];
  const { data: orders = [], isLoading } = useQuery({ queryKey: ordersKey, queryFn: listVisibleOrders, enabled: !!user && isRider });
  const { data: me } = useQuery({ queryKey: riderKey, queryFn: async () => (await listRiders()).find((r) => r.userId === user?.id) ?? null, enabled: !!user && isRider });
  useLiveTable("orders", user && isRider ? "*" : null, [ordersKey]);
  useLiveTable("riders", user && isRider ? `user_id=eq.${user.id}` : null, [riderKey]);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ordersKey }), qc.invalidateQueries({ queryKey: riderKey })]);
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
  const today = mine.filter((o) => o.status === "delivered" && (o.history.find((h) => h.status === "delivered")?.at ?? 0) >= start.getTime());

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
        <p className="mt-1 font-display text-4xl font-extrabold">{kes(today.length * PER_DROP)}</p>
        <p className="text-sm text-primary-foreground/80">{today.length} drops × {kes(PER_DROP)}{me?.zone ? ` · zone ${me.zone}` : ""}</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Stat label="Active" value={String(active.length)} icon={<Bike className="size-4" />} />
        <Stat label="All-time drops" value={String(mine.length - active.length)} icon={<CheckCircle2 className="size-4" />} />
      </div>

      {isLoading && <LoaderCircle className="mx-auto mt-8 size-7 animate-spin text-primary" />}

      <h2 className="mt-8 mb-3 text-xl font-bold">My deliveries</h2>
      {active.length === 0 && <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">No active delivery. {me?.isAvailable ? "The next ready order is assigned to you automatically, or claim one below." : "Switch to Available to receive orders."}</p>}
      <div className="space-y-4">
        {active.map((o) => {
          const next = NEXT[o.status];
          return <OrderCard key={o.id} o={o}>{next && <Button size="lg" className="mt-4 h-14 w-full rounded-2xl text-base" disabled={act.isPending} onClick={() => act.mutate({ kind: "advance", id: o.id })}>Mark "{STATUS_LABEL[next]}"</Button>}</OrderCard>;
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

function OrderCard({ o, children }: { o: CloudOrder; children?: React.ReactNode }) {
  return (
    <div className="rounded-3xl border bg-card p-5 shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0"><p className="truncate font-display text-xl font-bold">{o.customer}</p><p className="text-xs text-muted-foreground">{o.id} · {kes(o.total)} paid via M-Pesa</p></div>
        <StatusBadge status={o.status} />
      </div>
      <div className="mt-4 space-y-2 text-sm">
        <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-primary" /> {o.location}</p>
        <a href={`tel:+${o.phone}`} className="flex items-center gap-2 font-semibold text-primary"><Phone className="size-4" /> +{o.phone}</a>
        <p className="flex items-start gap-2"><Package className="mt-0.5 size-4 shrink-0 text-primary" /> {o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
      </div>
      {children}
    </div>
  );
}
