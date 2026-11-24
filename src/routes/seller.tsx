import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, ImagePlus, Package, Pencil, Plus, ShoppingBag, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { CATEGORIES, markItemsReady, upsertProduct, useStore, type Product } from "@/lib/store";
import { kes, timeAgo } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PanelHeader } from "@/components/soko/PanelHeader";
import { Stat, StatusBadge } from "@/components/soko/Timeline";

export const Route = createFileRoute("/seller")({
  head: () => ({
    meta: [
      { title: "Seller Panel — Soko" },
      { name: "description", content: "Track sales, manage products and fulfil orders on Soko." },
      { property: "og:title", content: "Seller Panel — Soko" },
      { property: "og:description", content: "Track sales, manage products and fulfil orders on Soko." },
    ],
  }),
  component: SellerPanel,
});

function SellerPanel() {
  const sellers = useStore((s) => s.sellers);
  const allProducts = useStore((s) => s.products);
  const allOrders = useStore((s) => s.orders);
  const [sellerId, setSellerId] = useState("s1");
  const [editing, setEditing] = useState<Product | null>(null);
  const seller = sellers.find((s) => s.id === sellerId)!;
  const products = allProducts.filter((p) => p.sellerId === sellerId);
  const orders = allOrders.map((o) => ({ o, items: o.items.filter((i) => i.sellerId === sellerId) })).filter((x) => x.items.length);
  const revenue = orders.reduce((a, x) => a + x.items.reduce((b, i) => b + i.price * i.qty, 0), 0);
  const units: Record<string, number> = {};
  orders.forEach((x) => x.items.forEach((i) => (units[i.name] = (units[i.name] ?? 0) + i.qty)));
  const top = Object.entries(units).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const days = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - k));
    const end = d.getTime() + 86400000;
    const v = orders.filter((x) => x.o.createdAt >= d.getTime() && x.o.createdAt < end).reduce((a, x) => a + x.items.reduce((b, i) => b + i.price * i.qty, 0), 0);
    return { day: d.toLocaleDateString("en-KE", { weekday: "short" }), revenue: v };
  });

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16">
      <PanelHeader eyebrow="Seller panel" title={seller.name}>
        <div className="flex gap-2">
          <Select value={sellerId} onValueChange={setSellerId}>
            <SelectTrigger className="w-56 rounded-full"><SelectValue /></SelectTrigger>
            <SelectContent>{sellers.filter((s) => s.approved).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
          <Button className="rounded-full" onClick={() => setEditing({ id: "", sellerId, name: "", price: 0, stock: 0, category: "Electronics", image: "", rating: 0, reviews: 0, description: "" })}><Plus /> Product</Button>
        </div>
      </PanelHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Revenue" value={kes(revenue)} icon={<Banknote className="size-4" />} />
        <Stat label="Orders" value={String(orders.length)} icon={<ShoppingBag className="size-4" />} />
        <Stat label="Products" value={String(products.length)} icon={<Package className="size-4" />} />
        <Stat label="Awaiting" value={String(orders.filter((x) => !x.items.every((i) => i.ready)).length)} icon={<TrendingUp className="size-4" />} hint="to prepare" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4 shadow-card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Revenue — last 7 days</h2>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={days}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} width={50} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                <Tooltip formatter={(v: number) => kes(v)} cursor={{ fill: "var(--muted)" }} />
                <Bar dataKey="revenue" fill="var(--primary)" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-card">
          <h2 className="mb-3 font-semibold">Top products</h2>
          {top.length === 0 && <p className="text-sm text-muted-foreground">No sales yet.</p>}
          <ul className="space-y-3">
            {top.map(([name, n], i) => (
              <li key={name} className="flex items-center gap-3">
                <span className="grid size-8 place-items-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{i + 1}</span>
                <span className="flex-1 truncate text-sm">{name}</span>
                <span className="text-sm font-semibold">{n} sold</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h2 className="mt-8 mb-3 text-xl font-bold">Incoming orders</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {orders.map(({ o, items }) => {
          const ready = items.every((i) => i.ready);
          return (
            <div key={o.id} className="rounded-2xl border bg-card p-4 shadow-card">
              <div className="flex items-center justify-between">
                <div><p className="font-semibold">{o.id}</p><p className="text-xs text-muted-foreground">{o.customer} · {timeAgo(o.createdAt)}</p></div>
                <StatusBadge status={o.status} />
              </div>
              <ul className="my-3 space-y-1 text-sm">{items.map((i) => <li key={i.productId} className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{kes(i.price * i.qty)}</span></li>)}</ul>
              <Button className="w-full rounded-full" variant={ready ? "secondary" : "default"} disabled={ready} onClick={() => { markItemsReady(o.id, sellerId); toast.success(`${o.id} ready for pickup`); }}>
                {ready ? "Ready for pickup ✓" : "Mark ready for pickup"}
              </Button>
            </div>
          );
        })}
      </div>

      <h2 className="mt-8 mb-3 text-xl font-bold">Your products</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((p) => (
          <div key={p.id} className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <img src={p.image} alt={p.name} className="aspect-[4/3] w-full object-cover" />
            <div className="p-3">
              <p className="truncate text-sm font-semibold">{p.name}</p>
              <p className="text-sm text-primary">{kes(p.price)}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className={p.stock < 10 ? "text-xs font-semibold text-destructive" : "text-xs text-muted-foreground"}>{p.stock} in stock</span>
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => setEditing(p)}><Pencil /> Edit</Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {editing && <ProductDialog key={editing.id || "new"} product={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ProductDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const [cur, setP] = useState<Product>(product);
  const upd = (patch: Partial<Product>) => setP((c) => ({ ...c, ...patch }));
  const onFile = (f?: File) => { if (!f) return; const r = new FileReader(); r.onload = () => upd({ image: String(r.result) }); r.readAsDataURL(f); };
  const save = () => {
    if (!cur.name || cur.price <= 0 || !cur.image) { toast.error("Add a name, price and image"); return; }
    upsertProduct({ ...cur, id: cur.id || "p" + Date.now(), rating: cur.rating || 4.5 });
    toast.success("Product saved"); onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle className="font-display text-2xl">{product.id ? "Edit product" : "New product"}</DialogTitle></DialogHeader>
        {(
          <div className="space-y-3">
            <label className="flex aspect-video cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-muted">
              {cur.image ? <img src={cur.image} alt="" className="size-full object-cover" /> : <span className="flex flex-col items-center text-sm text-muted-foreground"><ImagePlus className="mb-1 size-6" /> Upload image</span>}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            <div><Label>Name</Label><Input value={cur.name} onChange={(e) => upd({ name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Price (KES)</Label><Input type="number" value={cur.price || ""} onChange={(e) => upd({ price: Number(e.target.value) })} /></div>
              <div><Label>Stock</Label><Input type="number" value={cur.stock || ""} onChange={(e) => upd({ stock: Number(e.target.value) })} /></div>
            </div>
            <div><Label>Category</Label>
              <Select value={cur.category} onValueChange={(v) => upd({ category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.slice(1).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Description</Label><Textarea value={cur.description} onChange={(e) => upd({ description: e.target.value })} /></div>
            <Button className="h-11 w-full rounded-full" onClick={save}>Save product</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
