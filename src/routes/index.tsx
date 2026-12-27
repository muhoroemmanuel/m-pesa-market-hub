import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { BadgeCheck, CheckCircle2, LocateFixed, LoaderCircle, Minus, Plus, Search, ShoppingCart, Smartphone, Star, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { CATEGORIES, DELIVERY_FEE, logTxn, type Product } from "@/lib/store";
import { getOrder, placeCloudOrder } from "@/lib/orders";
import { addressError, emptyAddress, formatDistance, haversineM, type Address } from "@/lib/delivery";
import { LocationPicker } from "@/components/soko/LocationPicker";
import { usePreciseLocation } from "@/hooks/use-precise-location";
import { placeArea, placeStreet, type ResolvedPlace } from "@/lib/reverse-geocode";
import { useAuth } from "@/hooks/use-auth";
import { kes } from "@/lib/format";
import { normalizePhone, PHONE_RE, stkPush } from "@/lib/mpesa";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Timeline } from "@/components/soko/Timeline";
import { cn } from "@/lib/utils";
import { getPublicCatalog } from "@/lib/catalog.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Soko — Shop Kenyan sellers, pay with M-Pesa" },
      { name: "description", content: "Discover gadgets, crafts, groceries and beauty from Kenyan sellers. Pay with M-Pesa, track delivery live." },
      { property: "og:title", content: "Soko — Shop Kenyan sellers, pay with M-Pesa" },
      { property: "og:description", content: "Discover products from Kenyan sellers and pay with M-Pesa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData({ queryKey: ["catalog"], queryFn: () => getPublicCatalog() }),
  component: Storefront,
});

type Cart = Record<string, number>;
type Phase = "form" | "pending" | "success" | "failed";

function Storefront() {
  const { data: catalog } = useSuspenseQuery({ queryKey: ["catalog"], queryFn: () => getPublicCatalog() });
  const products = catalog.products;
  const sellers = catalog.sellers;
  const { user, profile } = useAuth();
  const [cat, setCat] = useState("All");
  const [q, setQ] = useState("");
  const [quick, setQuick] = useState<Product | null>(null);
  const [cart, setCart] = useState<Cart>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [form, setForm] = useState({ name: "", phone: "" });
  const [addr, setAddr] = useState<Address>(emptyAddress);
  const { location: buyerLocation, status: buyerStatus, requestLocation } = usePreciseLocation();
  const [nearMe, setNearMe] = useState(false);
  const [err, setErr] = useState("");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [failMsg, setFailMsg] = useState("");

  const approved = useMemo(() => new Set(sellers.filter((s) => s.approved).map((s) => s.id)), [sellers]);
  const sellerDistance = (sellerId: string): number | null => {
    const s = sellers.find((x) => x.id === sellerId);
    if (!buyerLocation || !s?.pickupLat || !s?.pickupLng) return null;
    return haversineM(buyerLocation, { lat: s.pickupLat, lng: s.pickupLng });
  };
  const list = products
    .filter((p) => approved.has(p.sellerId) && (cat === "All" || p.category === cat) && p.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => {
      if (!nearMe || !buyerLocation) return 0;
      const da = sellerDistance(a.sellerId);
      const db = sellerDistance(b.sellerId);
      if (da == null && db == null) return 0;
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db;
    });
  const lines = Object.entries(cart).map(([id, qty]) => ({ p: products.find((x) => x.id === id)!, qty })).filter((l) => l.p);
  const subtotal = lines.reduce((a, l) => a + l.p.price * l.qty, 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const { data: tracked } = useQuery({ queryKey: ["order", orderId], queryFn: () => getOrder(orderId!), enabled: !!orderId && !!user });

  useEffect(() => { try { const raw = sessionStorage.getItem("soko-cart"); if (raw) setCart(JSON.parse(raw)); } catch { /* ignore */ } }, []);
  useEffect(() => { sessionStorage.setItem("soko-cart", JSON.stringify(cart)); }, [cart]);
  useEffect(() => { if (profile && !form.name && !form.phone) setForm((f) => ({ ...f, name: profile.displayName, phone: profile.phone })); }, [profile]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (p: Product, n = 1) => {
    setCart((c) => ({ ...c, [p.id]: Math.min(p.stock, (c[p.id] ?? 0) + n) }));
    toast.success(`${p.name} added to cart`);
  };
  const setQty = (id: string, qty: number) => setCart((c) => { const n = { ...c }; if (qty <= 0) delete n[id]; else n[id] = qty; return n; });

  // Reverse geocoding: auto-fill area/street from the delivery pin, but never
  // overwrite text the user typed themselves — only empty fields or values we
  // previously auto-filled get updated when the pin moves.
  const autoAreaRef = useRef("");
  const autoStreetRef = useRef("");
  const applyResolvedPlace = (place: ResolvedPlace | null) => {
    if (!place) return;
    const area = placeArea(place);
    const street = placeStreet(place);
    const prevArea = autoAreaRef.current;
    const prevStreet = autoStreetRef.current;
    if (area) autoAreaRef.current = area;
    if (street) autoStreetRef.current = street;
    setAddr((prev) => {
      const next = { ...prev };
      if (area && (!prev.area.trim() || prev.area === prevArea)) next.area = area;
      if (street && (!prev.street.trim() || prev.street === prevStreet)) next.street = street;
      return next;
    });
  };

  const pay = async () => {
    if (!user) return setErr("Sign in to place your order");
    const phone = normalizePhone(form.phone);
    if (!form.name.trim()) return setErr("Enter your name");
    if (!PHONE_RE.test(phone)) return setErr("Phone must be in the format 2547XXXXXXXX");
    const addrErr = addressError(addr);
    if (addrErr) return setErr(addrErr);
    setErr(""); setForm((f) => ({ ...f, phone })); setPhase("pending");
    const total = subtotal + DELIVERY_FEE;
    const res = await stkPush(phone, total, "SOKO");
    if (res.ok) {
      try {
        const id = await placeCloudOrder({ customer: form.name.trim(), phone, address: addr, items: lines.map((l) => ({ productId: l.p.id, qty: l.qty })), receipt: res.receipt! });
        logTxn({ id: res.checkoutRequestId, phone, amount: total, status: "success", receipt: res.receipt, orderId: id, at: Date.now(), message: res.message });
        setOrderId(id); setCart({}); setPhase("success");
      } catch (cause) {
        setFailMsg(cause instanceof Error ? cause.message : "Order could not be saved"); setPhase("failed");
      }
    } else {
      logTxn({ id: res.checkoutRequestId, phone, amount: total, status: "failed", at: Date.now(), message: res.message });
      setFailMsg(res.message); setPhase("failed");
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24">
      {/* Hero */}
      <section className="relative mt-4 overflow-hidden rounded-3xl bg-hero p-6 text-primary-foreground sm:p-10 md:p-14">
        <div className="relative z-10 max-w-xl animate-in fade-in slide-in-from-bottom-4 duration-700">
          <span className="inline-flex items-center gap-2 rounded-full bg-gold px-3 py-1 text-xs font-bold text-gold-foreground"><Smartphone className="size-3.5" /> Lipa na M-Pesa</span>
          <h1 className="mt-4 text-4xl font-extrabold leading-[1.05] sm:text-5xl md:text-6xl">Shop Kenya's best sellers, <span className="text-gold">delivered.</span></h1>
          <p className="mt-4 max-w-md text-primary-foreground/80">From Nairobi gadgets to Maasai crafts and Nyeri coffee. Pay in seconds, track your rider live.</p>
          <div className="mt-6 flex flex-wrap gap-3 text-sm">
            <span className="flex items-center gap-1.5"><Truck className="size-4 text-gold" /> Same-day in Thika</span>
            <span className="flex items-center gap-1.5"><BadgeCheck className="size-4 text-gold" /> Verified sellers</span>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-10 top-1/2 hidden -translate-y-1/2 grid-cols-2 gap-3 md:grid">
          {products.slice(0, 4).map((p, i) => (
            <img key={p.id} src={p.image} alt="" className={cn("size-36 rounded-2xl object-cover shadow-lift lg:size-44", i % 2 && "translate-y-8")} />
          ))}
        </div>
      </section>

      {/* Search + chips */}
      <div className="sticky top-[61px] z-30 -mx-4 mt-6 space-y-3 bg-background/90 px-4 py-3 backdrop-blur">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search phones, kikoi, coffee…" className="h-12 rounded-full pl-11" />
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { if (!buyerLocation) requestLocation(); setNearMe((v) => !v); }} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold", nearMe && buyerLocation ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>
            {buyerStatus === "requesting" ? <LoaderCircle className="size-3.5 animate-spin" /> : <LocateFixed className="size-3.5" />}
            {buyerLocation ? (nearMe ? "Near me ✓" : "Near me") : buyerStatus === "requesting" ? "Locating…" : "Near me"}
          </button>
          {buyerLocation && nearMe && <span className="text-xs text-muted-foreground">Sorted by distance from you (±{Math.round(buyerLocation.accuracy)}m)</span>}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {CATEGORIES.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={cn("shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-all", cat === c ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/40")}>{c}</button>
          ))}
        </div>
      </div>

      {/* Grid */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
        {list.map((p) => {
          const s = sellers.find((x) => x.id === p.sellerId);
          return (
            <article key={p.id} className="group overflow-hidden rounded-2xl border bg-card shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
              <button onClick={() => setQuick(p)} className="block aspect-square w-full overflow-hidden bg-muted">
                <img src={p.image} alt={p.name} loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-105" />
              </button>
              <div className="p-3 sm:p-4">
                <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">{s?.verified && <BadgeCheck className="size-3.5 shrink-0 text-primary" />}{s?.name}</p>
                {buyerLocation && sellerDistance(p.sellerId) != null && <p className="mt-0.5 text-xs font-semibold text-primary">{formatDistance(sellerDistance(p.sellerId)!)} away</p>}
                <h3 className="mt-1 line-clamp-2 text-sm font-semibold sm:text-base">{p.name}</h3>
                <div className="mt-1 flex items-center gap-1 text-xs"><Star className="size-3.5 fill-gold text-gold" /> {p.rating} <span className="text-muted-foreground">({p.reviews})</span></div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="font-display font-extrabold text-primary">{kes(p.price)}</span>
                  <Button size="icon" className="size-9 rounded-full" disabled={p.stock === 0} onClick={() => add(p)} aria-label={`Add ${p.name}`}><Plus /></Button>
                </div>
              </div>
            </article>
          );
        })}
        {list.length === 0 && <p className="col-span-full py-16 text-center text-muted-foreground">No products match your search.</p>}
      </div>

      {/* Floating cart */}
      <button onClick={() => setCartOpen(true)} className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-primary px-5 py-3.5 font-semibold text-primary-foreground shadow-lift transition-transform hover:scale-105">
        <ShoppingCart className="size-5" /> Cart
        {count > 0 && <span className="grid size-6 place-items-center rounded-full bg-gold text-xs font-bold text-gold-foreground">{count}</span>}
      </button>

      {/* Quick view */}
      <Dialog open={!!quick} onOpenChange={(o) => !o && setQuick(null)}>
        <DialogContent className="max-w-3xl overflow-hidden p-0">
          {quick && (
            <div className="grid md:grid-cols-2">
              <img src={quick.image} alt={quick.name} className="aspect-square size-full object-cover" />
              <div className="flex flex-col p-6">
                <DialogHeader className="text-left">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">{quick.category}</p>
                  <DialogTitle className="font-display text-2xl">{quick.name}</DialogTitle>
                  <DialogDescription>{quick.description}</DialogDescription>
                </DialogHeader>
                <div className="mt-3 flex items-center gap-1 text-sm"><Star className="size-4 fill-gold text-gold" /> {quick.rating} · {quick.reviews} reviews</div>
                <p className="mt-2 text-sm text-muted-foreground">Sold by {sellers.find((s) => s.id === quick.sellerId)?.name} · {quick.stock} in stock</p>
                <p className="mt-auto pt-6 font-display text-3xl font-extrabold text-primary">{kes(quick.price)}</p>
                <Button size="lg" className="mt-4 h-12 rounded-full" disabled={!quick.stock} onClick={() => { add(quick); setQuick(null); }}>Add to cart</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Cart drawer */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent className="flex w-full flex-col sm:max-w-md">
          <SheetHeader><SheetTitle className="font-display text-2xl">Your cart</SheetTitle></SheetHeader>
          <div className="flex-1 space-y-3 overflow-y-auto px-4">
            {lines.length === 0 && <p className="py-16 text-center text-muted-foreground">Your cart is empty.</p>}
            {lines.map(({ p, qty }) => (
              <div key={p.id} className="flex gap-3 rounded-2xl border p-2">
                <img src={p.image} alt="" className="size-16 rounded-xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="text-sm text-primary">{kes(p.price)}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <Button variant="outline" size="icon" className="size-7 rounded-full" onClick={() => setQty(p.id, qty - 1)}><Minus /></Button>
                    <span className="w-6 text-center text-sm font-semibold">{qty}</span>
                    <Button variant="outline" size="icon" className="size-7 rounded-full" onClick={() => setQty(p.id, Math.min(p.stock, qty + 1))}><Plus /></Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {lines.length > 0 && (
            <div className="space-y-2 border-t p-4 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span>{kes(subtotal)}</span></div>
              <div className="flex justify-between"><span>Delivery</span><span>{kes(DELIVERY_FEE)}</span></div>
              <div className="flex justify-between font-display text-lg font-extrabold"><span>Total</span><span>{kes(subtotal + DELIVERY_FEE)}</span></div>
              <Button size="lg" className="mt-2 h-12 w-full rounded-full" onClick={() => { setCartOpen(false); setPhase("form"); setCheckout(true); }}><Smartphone /> Pay with M-Pesa</Button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Checkout */}
      <Dialog open={checkout} onOpenChange={(o) => phase !== "pending" && setCheckout(o)}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          {phase === "form" && (
            <>
              <DialogHeader className="text-left">
                <DialogTitle className="font-display text-2xl">M-Pesa checkout</DialogTitle>
                <DialogDescription>You'll get a prompt on your phone to enter your M-Pesa PIN.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div><Label htmlFor="n">Full name</Label><Input id="n" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Jane Wambui" /></div>
                <div><Label htmlFor="ph">M-Pesa phone</Label><Input id="ph" inputMode="numeric" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="2547XXXXXXXX" /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label htmlFor="area">Area / town</Label><Input id="area" value={addr.area} onChange={(e) => setAddr({ ...addr, area: e.target.value })} placeholder="Thika" /></div>
                  <div><Label htmlFor="street">Estate / road</Label><Input id="street" value={addr.street} onChange={(e) => setAddr({ ...addr, street: e.target.value })} placeholder="Section 9" /></div>
                </div>
                <div><Label htmlFor="bld">Building / house no. <span className="text-muted-foreground">(optional)</span></Label><Input id="bld" value={addr.building} onChange={(e) => setAddr({ ...addr, building: e.target.value })} placeholder="Jacaranda Apts, B4" /></div>
                <div><Label htmlFor="lmk">Landmark & gate notes <span className="text-muted-foreground">(optional)</span></Label><Input id="lmk" value={addr.landmark} onChange={(e) => setAddr({ ...addr, landmark: e.target.value })} placeholder="Blue gate opposite QuickMart" /></div>
                <div>
                  <Label>Delivery pin — confirm on the map</Label>
                  <div className="mt-1">
                    <LocationPicker
                      value={addr.lat != null && addr.lng != null ? { lat: addr.lat, lng: addr.lng, accuracy: addr.accuracy ?? null, source: addr.source ?? "manual" } : null}
                      onChange={(pin) => setAddr((a) => ({ ...a, lat: pin?.lat ?? null, lng: pin?.lng ?? null, accuracy: pin?.accuracy ?? null, source: pin?.source ?? null }))}
                      requireAccuracyM={100}
                      onPlaceResolved={applyResolvedPlace}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Your rider navigates to this pin. Drag it to your exact gate/house.</p>
                </div>
                {err && <p className="text-sm font-medium text-destructive">{err}</p>}
                <div className="flex items-center justify-between rounded-2xl bg-muted p-3"><span className="text-sm">Amount</span><span className="font-display text-xl font-extrabold">{kes(subtotal + DELIVERY_FEE)}</span></div>
                {user ? <Button size="lg" className="h-12 w-full rounded-full" onClick={pay}>Send STK Push</Button>
                  : <Button asChild size="lg" className="h-12 w-full rounded-full"><Link to="/auth">Sign in to place your order</Link></Button>}
                <p className="text-center text-xs text-muted-foreground">Demo: numbers ending in 000 are declined.</p>
              </div>
            </>
          )}
          {phase === "pending" && (
            <div className="flex flex-col items-center py-8 text-center">
              <div className="relative grid size-20 place-items-center">
                <span className="absolute inset-0 rounded-full bg-primary/30 animate-pulse-ring" />
                <span className="relative grid size-20 place-items-center rounded-full bg-primary text-primary-foreground"><Smartphone className="size-9 animate-pulse" /></span>
              </div>
              <DialogTitle className="mt-6 font-display text-2xl">Check your phone…</DialogTitle>
              <DialogDescription className="mt-2">Enter your M-Pesa PIN on {form.phone} to pay {kes(subtotal + DELIVERY_FEE)}.</DialogDescription>
            </div>
          )}
          {phase === "success" && tracked && (
            <div className="animate-in fade-in zoom-in-95">
              <div className="flex flex-col items-center text-center">
                <CheckCircle2 className="size-16 text-success" />
                <DialogTitle className="mt-3 font-display text-2xl">Payment received!</DialogTitle>
                <DialogDescription>Order {tracked.id} · M-Pesa ref {tracked.receipt}</DialogDescription>
              </div>
              <div className="mt-6 rounded-2xl border p-4">
                <p className="mb-3 text-sm font-semibold">Live tracking</p>
                <Timeline order={tracked} />
              </div>
              <Button asChild className="mt-4 w-full rounded-full"><Link to="/orders/$orderId" params={{ orderId: tracked.id }}>Track this order</Link></Button>
              <Button variant="outline" className="mt-2 w-full rounded-full" onClick={() => setCheckout(false)}>Keep shopping</Button>
            </div>
          )}
          {phase === "failed" && (
            <div className="flex flex-col items-center py-6 text-center animate-in fade-in zoom-in-95">
              <XCircle className="size-16 text-destructive" />
              <DialogTitle className="mt-3 font-display text-2xl">Payment failed</DialogTitle>
              <DialogDescription className="mt-1">{failMsg}. No money was taken.</DialogDescription>
              <Button className="mt-6 w-full rounded-full" onClick={() => setPhase("form")}>Try again</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* My orders tracking */}
      {orderId && tracked && !checkout && (
        <Link to="/orders/$orderId" params={{ orderId: tracked.id }} className="fixed bottom-5 left-5 z-40 rounded-full border bg-card px-4 py-3 text-sm font-semibold shadow-lift">Track {tracked.id}</Link>
      )}
    </div>
  );
}
