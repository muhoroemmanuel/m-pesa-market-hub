import { createFileRoute } from "@tanstack/react-router";
import { Banknote, Bike, RotateCcw, ShoppingBag, Store } from "lucide-react";
import { toast } from "sonner";
import { assignRider, resetDemo, setSellerApproved, useStore } from "@/lib/store";
import { kes, timeAgo } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PanelHeader } from "@/components/soko/PanelHeader";
import { Stat, StatusBadge } from "@/components/soko/Timeline";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin Panel — Soko" },
      { name: "description", content: "Marketplace overview: GMV, M-Pesa transactions, sellers, riders and orders." },
      { property: "og:title", content: "Admin Panel — Soko" },
      { property: "og:description", content: "Marketplace overview for Soko admins." },
    ],
  }),
  component: AdminPanel,
});

function AdminPanel() {
  const { orders, txns, sellers, riders } = useStore((s) => s);
  const gmv = orders.reduce((a, o) => a + o.total, 0);
  const ok = txns.filter((t) => t.status === "success").length;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16">
      <PanelHeader eyebrow="Admin panel" title="Marketplace overview">
        <Button variant="outline" className="rounded-full" onClick={() => { resetDemo(); toast.success("Demo data reset"); }}><RotateCcw /> Reset demo</Button>
      </PanelHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total GMV" value={kes(gmv)} icon={<Banknote className="size-4" />} />
        <Stat label="Orders" value={String(orders.length)} icon={<ShoppingBag className="size-4" />} hint={`${orders.filter((o) => o.status !== "delivered").length} in progress`} />
        <Stat label="Sellers" value={String(sellers.length)} icon={<Store className="size-4" />} hint={`${sellers.filter((s) => !s.approved).length} pending approval`} />
        <Stat label="M-Pesa success" value={`${txns.length ? Math.round((ok / txns.length) * 100) : 0}%`} icon={<Bike className="size-4" />} hint={`${txns.length} transactions`} />
      </div>

      <Tabs defaultValue="orders" className="mt-6">
        <TabsList className="h-auto flex-wrap rounded-full p-1">
          {["orders", "mpesa", "sellers", "riders"].map((t) => <TabsTrigger key={t} value={t} className="rounded-full px-4 capitalize">{t === "mpesa" ? "M-Pesa log" : t}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="orders" className="mt-4 space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card md:flex-row md:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="font-semibold">{o.id}</span><StatusBadge status={o.status} /></div>
                <p className="truncate text-sm text-muted-foreground">{o.customer} · {o.location} · {timeAgo(o.createdAt)}</p>
              </div>
              <span className="font-display font-bold">{kes(o.total)}</span>
              <Select value={o.riderId ?? ""} onValueChange={(v) => { assignRider(o.id, v); toast.success(`Rider assigned to ${o.id}`); }} disabled={o.status === "delivered"}>
                <SelectTrigger className="w-full rounded-full md:w-48"><SelectValue placeholder="Assign rider" /></SelectTrigger>
                <SelectContent>{riders.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="mpesa" className="mt-4">
          <div className="overflow-x-auto rounded-2xl border bg-card shadow-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr><th className="p-3">Receipt</th><th className="p-3">Phone</th><th className="p-3">Amount</th><th className="p-3">Order</th><th className="p-3">Status</th><th className="p-3">When</th></tr>
              </thead>
              <tbody>
                {txns.map((t) => (
                  <tr key={t.id} className="border-t">
                    <td className="p-3 font-mono text-xs">{t.receipt ?? "—"}</td>
                    <td className="p-3">{t.phone}</td>
                    <td className="p-3 font-semibold">{kes(t.amount)}</td>
                    <td className="p-3">{t.orderId ?? "—"}</td>
                    <td className="p-3"><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", t.status === "success" ? "bg-success/15 text-success" : "bg-destructive/10 text-destructive")} title={t.message}>{t.status}</span></td>
                    <td className="p-3 text-muted-foreground">{timeAgo(t.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="sellers" className="mt-4 grid gap-3 md:grid-cols-2">
          {sellers.map((s) => (
            <div key={s.id} className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-card">
              <span className="grid size-11 place-items-center rounded-xl bg-secondary font-display font-bold text-secondary-foreground">{s.name[0]}</span>
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.name}</p><p className="text-xs text-muted-foreground">{s.location}</p></div>
              {s.approved ? (
                <Button variant="outline" size="sm" className="rounded-full" onClick={() => setSellerApproved(s.id, false)}>Suspend</Button>
              ) : (
                <Button size="sm" className="rounded-full" onClick={() => { setSellerApproved(s.id, true); toast.success(`${s.name} approved`); }}>Approve</Button>
              )}
            </div>
          ))}
        </TabsContent>

        <TabsContent value="riders" className="mt-4 grid gap-3 md:grid-cols-3">
          {riders.map((r) => {
            const mine = orders.filter((o) => o.riderId === r.id);
            return (
              <div key={r.id} className="rounded-2xl border bg-card p-4 shadow-card">
                <p className="font-semibold">{r.name}</p>
                <p className="text-xs text-muted-foreground">+{r.phone} · {r.zone}</p>
                <div className="mt-3 flex gap-4 text-sm"><span><b>{mine.filter((o) => o.status !== "delivered").length}</b> active</span><span><b>{mine.filter((o) => o.status === "delivered").length}</b> delivered</span></div>
              </div>
            );
          })}
        </TabsContent>
      </Tabs>
    </div>
  );
}
