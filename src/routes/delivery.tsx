import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Bike, CheckCircle2, MapPin, Package, Phone, Wallet } from "lucide-react";
import { toast } from "sonner";
import { setOrderStatus, STATUS_LABEL, useStore, type OrderStatus } from "@/lib/store";
import { kes } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PanelHeader } from "@/components/soko/PanelHeader";
import { Stat, StatusBadge } from "@/components/soko/Timeline";

export const Route = createFileRoute("/delivery")({
  head: () => ({
    meta: [
      { title: "Delivery Panel — Soko" },
      { name: "description", content: "Riders manage assigned Soko deliveries and daily earnings." },
      { property: "og:title", content: "Delivery Panel — Soko" },
      { property: "og:description", content: "Riders manage assigned Soko deliveries and daily earnings." },
    ],
  }),
  component: DeliveryPanel,
});

const PER_DROP = 150;
const NEXT: Partial<Record<OrderStatus, OrderStatus>> = { ready: "picked_up", paid: "picked_up", picked_up: "on_the_way", on_the_way: "delivered" };

function DeliveryPanel() {
  const riders = useStore((s) => s.riders);
  const orders = useStore((s) => s.orders);
  const [riderId, setRiderId] = useState("r1");
  const rider = riders.find((r) => r.id === riderId)!;
  const mine = orders.filter((o) => o.riderId === riderId);
  const active = mine.filter((o) => o.status !== "delivered");
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const today = mine.filter((o) => o.status === "delivered" && (o.history.find((h) => h.status === "delivered")?.at ?? 0) >= start.getTime());

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <PanelHeader eyebrow="Delivery panel" title={`Habari, ${rider.name.split(" ")[0]}`}>
        <Select value={riderId} onValueChange={setRiderId}>
          <SelectTrigger className="w-52 rounded-full"><SelectValue /></SelectTrigger>
          <SelectContent>{riders.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
        </Select>
      </PanelHeader>

      <div className="rounded-3xl bg-hero p-5 text-primary-foreground shadow-lift">
        <p className="flex items-center gap-2 text-sm text-primary-foreground/80"><Wallet className="size-4" /> Today's earnings</p>
        <p className="mt-1 font-display text-4xl font-extrabold">{kes(today.length * PER_DROP)}</p>
        <p className="text-sm text-primary-foreground/80">{today.length} drops × {kes(PER_DROP)} · zone {rider.zone}</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Stat label="Active" value={String(active.length)} icon={<Bike className="size-4" />} />
        <Stat label="All-time drops" value={String(mine.length - active.length)} icon={<CheckCircle2 className="size-4" />} />
      </div>

      <h2 className="mt-8 mb-3 text-xl font-bold">Assigned deliveries</h2>
      {active.length === 0 && <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">No active deliveries. Admin will assign new orders here.</p>}
      <div className="space-y-4">
        {active.map((o) => {
          const next = NEXT[o.status];
          return (
            <div key={o.id} className="rounded-3xl border bg-card p-5 shadow-card animate-in fade-in slide-in-from-bottom-2">
              <div className="flex items-start justify-between">
                <div><p className="font-display text-xl font-bold">{o.customer}</p><p className="text-xs text-muted-foreground">{o.id} · {kes(o.total)} paid via M-Pesa</p></div>
                <StatusBadge status={o.status} />
              </div>
              <div className="mt-4 space-y-2 text-sm">
                <p className="flex items-center gap-2"><MapPin className="size-4 text-primary" /> {o.location}</p>
                <a href={`tel:+${o.phone}`} className="flex items-center gap-2 font-semibold text-primary"><Phone className="size-4" /> +{o.phone}</a>
                <p className="flex items-start gap-2"><Package className="mt-0.5 size-4 text-primary" /> {o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
              </div>
              {o.status === "paid" && <p className="mt-3 rounded-xl bg-accent p-2 text-xs text-accent-foreground">Seller is still preparing this order.</p>}
              {next && (
                <Button size="lg" className="mt-4 h-14 w-full rounded-2xl text-base" disabled={o.status === "paid"} onClick={() => { setOrderStatus(o.id, next); toast.success(`${o.id}: ${STATUS_LABEL[next]}`); }}>
                  Mark "{STATUS_LABEL[next]}"
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
