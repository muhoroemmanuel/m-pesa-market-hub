import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, ImagePlus, LoaderCircle, Package, Pencil, Plus, Settings2, ShoppingBag, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { CATEGORIES } from "@/lib/store";
import { listSellerOrders, markCloudItemsReady, useLiveTable } from "@/lib/orders";
import { kes, timeAgo } from "@/lib/format";
import { useAuth } from "@/hooks/use-auth";
import { deleteSellerProduct, getSellerWorkspace, saveSellerProduct, updateSellerDetails, type SellerApplication, type SellerProduct } from "@/lib/catalog.functions";
import { productMutationSchema, sellerDetailsSchema, type ProductMutationInput } from "@/lib/catalog-schema";
import { uploadProductImage } from "@/lib/product-images";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PanelHeader } from "@/components/soko/PanelHeader";
import { LocationPicker } from "@/components/soko/LocationPicker";
import { composePlaceLine, type ResolvedPlace } from "@/lib/reverse-geocode";
import { Stat, StatusBadge } from "@/components/soko/Timeline";

export const Route = createFileRoute("/_authenticated/seller")({
  head: () => ({
    meta: [
      { title: "Seller workspace — Soko" },
      { name: "description", content: "Securely manage your Soko business details, products, prices, and stock." },
      { property: "og:title", content: "Seller workspace — Soko" },
      { property: "og:description", content: "Securely manage your Soko business details, products, prices, and stock." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SellerPanel,
});

function SellerPanel() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const fetchWorkspace = useServerFn(getSellerWorkspace);
  const { data: workspace, isLoading, error } = useQuery({
    queryKey: ["seller-workspace", user?.id],
    queryFn: () => fetchWorkspace(),
    enabled: !!user,
  });
  const readySellerId = workspace?.status === "ready" ? workspace.seller.id : null;
  const { data: allOrders = [] } = useQuery({ queryKey: ["seller-orders", readySellerId], queryFn: () => listSellerOrders(readySellerId!), enabled: !!readySellerId });
  useLiveTable("notifications", user ? `user_id=eq.${user.id}` : null, [["seller-orders", readySellerId]]);
  const markReady = async (orderId: string) => {
    try { await markCloudItemsReady(orderId); toast.success(`${orderId} ready for pickup`); await queryClient.invalidateQueries({ queryKey: ["seller-orders"] }); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : "Could not update order"); }
  };
  const [editing, setEditing] = useState<SellerProduct | null>(null);
  const [deleting, setDeleting] = useState<SellerProduct | null>(null);
  const [settings, setSettings] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteFn = useServerFn(deleteSellerProduct);

  if (authLoading || isLoading) return <div className="mx-auto max-w-7xl px-4 py-16"><LoaderCircle className="size-7 animate-spin text-primary" /><p className="mt-3 text-muted-foreground">Loading your seller workspace…</p></div>;
  if (workspace?.status === "not_applied") return <SellerAccessPending />;
  if (workspace && workspace.status !== "ready") return <SellerApplicationState workspace={workspace} />;
  if (error || workspace?.status !== "ready") return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><h1 className="text-2xl font-bold">We couldn't load your workspace</h1><p className="mt-2 text-muted-foreground">Check your connection and try again.</p><Button className="mt-5 rounded-full" onClick={() => void router.invalidate()}>Try again</Button></div>;

  const seller = workspace.seller;
  const products = workspace.products;
  const orders = allOrders.map((o) => ({ o, items: o.items.filter((i) => i.sellerId === seller.id) })).filter((x) => x.items.length);
  const revenue = orders.reduce((a, x) => a + x.items.reduce((b, i) => b + i.price * i.qty, 0), 0);
  const units: Record<string, number> = {};
  orders.forEach((x) => x.items.forEach((i) => (units[i.name] = (units[i.name] ?? 0) + i.qty)));
  const top = Object.entries(units).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const days = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - k));
    const end = d.getTime() + 86400000;
    const value = orders.filter((x) => x.o.createdAt >= d.getTime() && x.o.createdAt < end).reduce((a, x) => a + x.items.reduce((b, i) => b + i.price * i.qty, 0), 0);
    return { day: d.toLocaleDateString("en-KE", { weekday: "short" }), revenue: value };
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["seller-workspace"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog"] }),
    ]);
  };
  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await deleteFn({ data: { id: deleting.id } });
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
      await refresh();
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : "Product could not be deleted"); }
    finally { setDeleteBusy(false); }
  };
  const newProduct = (): SellerProduct => ({ id: "", sellerId: seller.id, name: "", price: 0, stock: 0, category: "Electronics", image: "", imagePath: "", rating: 0, reviews: 0, description: "" });

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16">
      <PanelHeader eyebrow="Seller workspace" title={seller.name}>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="rounded-full" onClick={() => setSettings(true)}><Settings2 /> Business details</Button>
          <Button className="rounded-full" onClick={() => setEditing(newProduct())}><Plus /> Product</Button>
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
          <div className="h-56"><ResponsiveContainer><BarChart data={days}><CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} /><YAxis tickLine={false} axisLine={false} fontSize={11} width={50} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} /><Tooltip formatter={(v: number) => kes(v)} cursor={{ fill: "var(--muted)" }} /><Bar dataKey="revenue" fill="var(--primary)" radius={[8, 8, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-card"><h2 className="mb-3 font-semibold">Top products</h2>{top.length === 0 && <p className="text-sm text-muted-foreground">No sales yet.</p>}<ul className="space-y-3">{top.map(([name, n], i) => <li key={name} className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{i + 1}</span><span className="flex-1 truncate text-sm">{name}</span><span className="text-sm font-semibold">{n} sold</span></li>)}</ul></div>
      </div>

      <h2 className="mb-3 mt-8 text-xl font-bold">Incoming orders</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {orders.map(({ o, items }) => {
          const ready = items.every((i) => i.ready);
          return <div key={o.id} className="rounded-2xl border bg-card p-4 shadow-card"><div className="flex items-center justify-between"><div><p className="font-semibold">{o.id}</p><p className="text-xs text-muted-foreground">{o.customer} · {timeAgo(o.createdAt)}</p></div><StatusBadge status={o.status} /></div><ul className="my-3 space-y-1 text-sm">{items.map((i) => <li key={i.productId + i.name} className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{kes(i.price * i.qty)}</span></li>)}</ul><Button className="w-full rounded-full" variant={ready ? "secondary" : "default"} disabled={ready} onClick={() => void markReady(o.id)}>{ready ? "Ready for pickup ✓" : "Mark ready for pickup"}</Button></div>;
        })}
        {orders.length === 0 && <p className="col-span-full rounded-2xl border bg-card p-8 text-center text-muted-foreground">No orders for this seller yet.</p>}
      </div>

      <div className="mb-3 mt-8 flex items-end justify-between"><div><h2 className="text-xl font-bold">Your products</h2><p className="text-sm text-muted-foreground">Create, edit, update stock, or remove your products.</p></div><span className="text-sm font-semibold">{products.length} total</span></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => (
          <div key={product.id} className="overflow-hidden rounded-2xl border bg-card shadow-card">
            {product.image ? <img src={product.image} alt={product.name} className="aspect-[4/3] w-full object-cover" /> : <div className="grid aspect-[4/3] place-items-center bg-muted text-muted-foreground"><ImagePlus /></div>}
            <div className="p-3"><p className="truncate text-sm font-semibold">{product.name}</p><p className="text-sm text-primary">{kes(product.price)}</p><div className="mt-2 flex items-center justify-between"><span className={product.stock < 10 ? "text-xs font-semibold text-destructive" : "text-xs text-muted-foreground"}>{product.stock} in stock</span></div><div className="mt-3 grid grid-cols-2 gap-2"><Button size="sm" variant="outline" className="rounded-full" onClick={() => setEditing(product)}><Pencil /> Edit</Button><Button size="sm" variant="outline" className="rounded-full text-destructive" onClick={() => setDeleting(product)}><Trash2 /> Delete</Button></div></div>
          </div>
        ))}
        {products.length === 0 && <button onClick={() => setEditing(newProduct())} className="col-span-full grid min-h-48 place-items-center rounded-2xl border-2 border-dashed bg-card text-muted-foreground"><span className="flex flex-col items-center gap-2"><Plus className="size-7" /><strong>Add your first product</strong></span></button>}
      </div>

      {editing && <ProductDialog key={editing.id || "new"} product={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      {settings && <BusinessDialog name={seller.name} location={seller.location} pickupLat={seller.pickupLat} pickupLng={seller.pickupLng} onClose={() => setSettings(false)} onSaved={refresh} />}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && !deleteBusy && setDeleting(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle><AlertDialogDescription>This removes the product from your catalog. Existing order records remain unchanged.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground" disabled={deleteBusy} onClick={(event) => { event.preventDefault(); void remove(); }}>{deleteBusy ? "Deleting…" : "Delete product"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SellerAccessPending() {
  return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><span className="mx-auto grid size-16 place-items-center rounded-full bg-accent"><Package className="size-8 text-primary" /></span><h1 className="mt-5 text-3xl font-extrabold">Register your shop to start selling</h1><p className="mt-3 text-muted-foreground">Submit your shop, product, location, and registration details. An administrator must approve your application before product management opens.</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Button asChild className="rounded-full"><Link to="/register-seller">Register as Seller</Link></Button><Button asChild variant="outline" className="rounded-full"><Link to="/">Continue shopping</Link></Button></div></div>;
}

function SellerApplicationState({ workspace }: { workspace: { status: "pending" | "rejected" | "suspended"; seller: SellerApplication; products: [] } }) {
  const { status, seller } = workspace;
  const title = status === "pending" ? "Your application is under review" : status === "rejected" ? "Your application needs changes" : "Your seller access is suspended";
  const copy = status === "pending" ? "An administrator is reviewing your shop details. Product creation remains locked until approval." : status === "rejected" ? "Read the administrator's feedback, correct your details, and resubmit for review." : "Product management is locked. Please contact the marketplace administrator for another review.";
  return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><span className="mx-auto grid size-16 place-items-center rounded-full bg-accent"><Package className="size-8 text-primary" /></span><h1 className="mt-5 text-3xl font-extrabold">{title}</h1><p className="mt-3 text-muted-foreground">{copy}</p>{seller.rejectionReason && <p className="mt-5 rounded-2xl bg-destructive/10 p-4 text-left text-sm text-destructive"><strong>Admin feedback:</strong> {seller.rejectionReason}</p>}<div className="mt-6 flex flex-wrap justify-center gap-3"><Button asChild className="rounded-full"><Link to="/register-seller">{status === "rejected" ? "Correct application" : "View application"}</Link></Button><Button asChild variant="outline" className="rounded-full"><Link to="/">Continue shopping</Link></Button></div></div>;
}

function ProductDialog({ product, onClose, onSaved }: { product: SellerProduct; onClose: () => void; onSaved: () => Promise<void> }) {
  const [current, setCurrent] = useState(product);
  const [busy, setBusy] = useState(false);
  const saveFn = useServerFn(saveSellerProduct);
  const update = (patch: Partial<SellerProduct>) => setCurrent((value) => ({ ...value, ...patch }));
  const onFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { const uploaded = await uploadProductImage(product.sellerId, file); update({ imagePath: uploaded.path, image: uploaded.previewUrl }); toast.success("Image uploaded"); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : "Image upload failed"); }
    finally { setBusy(false); }
  };
  const save = async () => {
    const parsed = productMutationSchema.safeParse({ name: current.name, price: current.price, stock: current.stock, category: current.category, image: current.imagePath, description: current.description, ...(current.id ? { id: current.id } : {}) });
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Check the product details"); return; }
    setBusy(true);
    try { await saveFn({ data: parsed.data }); toast.success(current.id ? "Product updated" : "Product created"); await onSaved(); onClose(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : "Product could not be saved"); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={(open) => !open && !busy && onClose()}><DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto"><DialogHeader><DialogTitle className="font-display text-2xl">{product.id ? "Edit product" : "New product"}</DialogTitle></DialogHeader><div className="space-y-3"><label className="flex aspect-video cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-muted">{current.image ? <img src={current.image} alt="Product preview" className="size-full object-cover" /> : <span className="flex flex-col items-center text-sm text-muted-foreground"><ImagePlus className="mb-1 size-6" /> Upload JPEG, PNG, WebP or AVIF (max 5MB)</span>}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" disabled={busy} onChange={(e) => void onFile(e.target.files?.[0])} /></label><div><Label htmlFor="product-name">Name</Label><Input id="product-name" value={current.name} onChange={(e) => update({ name: e.target.value })} /></div><div className="grid grid-cols-2 gap-3"><div><Label htmlFor="product-price">Price (KES)</Label><Input id="product-price" type="number" min="1" value={current.price || ""} onChange={(e) => update({ price: Number(e.target.value) })} /></div><div><Label htmlFor="product-stock">Stock</Label><Input id="product-stock" type="number" min="0" value={current.stock} onChange={(e) => update({ stock: Number(e.target.value) })} /></div></div><div><Label>Category</Label><Select value={current.category} onValueChange={(value) => update({ category: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.slice(1).map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent></Select></div><div><Label htmlFor="product-description">Description</Label><Textarea id="product-description" value={current.description} onChange={(e) => update({ description: e.target.value })} /></div><Button className="h-11 w-full rounded-full" disabled={busy} onClick={() => void save()}>{busy ? "Please wait…" : product.id ? "Save changes" : "Create product"}</Button></div></DialogContent></Dialog>;
}

function BusinessDialog({ name, location, pickupLat, pickupLng, onClose, onSaved }: { name: string; location: string; pickupLat: number | null; pickupLng: number | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [details, setDetails] = useState({ name, location, pickupLat, pickupLng });
  const [busy, setBusy] = useState(false);
  // Auto-fill the one-line location from the pin's reverse-geocoded address,
  // without overwriting a location the seller typed manually.
  const autoLocationRef = useRef("");
  const applyResolvedPlace = (place: ResolvedPlace | null) => {
    if (!place) return;
    const line = composePlaceLine(place);
    if (!line) return;
    const prevAuto = autoLocationRef.current;
    autoLocationRef.current = line;
    setDetails((d) => (!d.location.trim() || d.location === prevAuto ? { ...d, location: line } : d));
  };
  const updateFn = useServerFn(updateSellerDetails);
  const save = async () => {
    const parsed = sellerDetailsSchema.safeParse(details);
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Check the business details"); return; }
    setBusy(true);
    try { await updateFn({ data: parsed.data }); await onSaved(); toast.success("Business details updated"); onClose(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : "Business details could not be saved"); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={(open) => !open && !busy && onClose()}><DialogContent className="max-w-md"><DialogHeader><DialogTitle className="font-display text-2xl">Business details</DialogTitle></DialogHeader><div className="space-y-4"><div><Label htmlFor="business-name">Business name</Label><Input id="business-name" value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} /></div><div><Label htmlFor="business-location">Location</Label><Input id="business-location" value={details.location} onChange={(e) => setDetails({ ...details, location: e.target.value })} /></div><div><Label>Shop pickup pin — riders navigate here</Label><div className="mt-1"><LocationPicker value={details.pickupLat != null && details.pickupLng != null ? { lat: details.pickupLat, lng: details.pickupLng, accuracy: null, source: "manual" } : null} onChange={(pin) => setDetails((current) => ({ ...current, pickupLat: pin?.lat ?? null, pickupLng: pin?.lng ?? null }))} requireAccuracyM={50} onPlaceResolved={applyResolvedPlace} /></div>{details.pickupLat !== null && <Button variant="ghost" size="sm" className="mt-1" onClick={() => setDetails((current) => ({ ...current, pickupLat: null, pickupLng: null }))}>Remove pin</Button>}<p className="mt-1 text-xs text-muted-foreground">Drag the pin to your exact shop entrance. A pin is required for riders to find you.</p></div><p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">Approval and verification can only be changed by an authorised administrator. Product changes are blocked immediately if approval is suspended.</p><Button className="w-full rounded-full" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save business details"}</Button></div></DialogContent></Dialog>;
}
