import { useSyncExternalStore } from "react";

export type OrderStatus = "paid" | "ready" | "picked_up" | "on_the_way" | "delivered";
export const STATUS_FLOW: OrderStatus[] = ["paid", "ready", "picked_up", "on_the_way", "delivered"];
export const STATUS_LABEL: Record<OrderStatus, string> = {
  paid: "Paid", ready: "Ready for pickup", picked_up: "Picked up", on_the_way: "On the way", delivered: "Delivered",
};

export interface Seller { id: string; name: string; location: string; approved: boolean; verified: boolean }
export interface Rider { id: string; name: string; phone: string; zone: string }
export interface Product { id: string; sellerId: string; name: string; price: number; stock: number; category: string; image: string; rating: number; reviews: number; description: string }
export interface OrderItem { productId: string; name: string; price: number; qty: number; sellerId: string; ready: boolean }
export interface Order {
  id: string; customer: string; phone: string; location: string; items: OrderItem[]; total: number;
  status: OrderStatus; riderId?: string | undefined; createdAt: number; history: { status: OrderStatus; at: number }[]; receipt: string;
}
export interface Txn { id: string; phone: string; amount: number; status: "success" | "failed"; receipt?: string | undefined; orderId?: string | undefined; at: number; message: string }

export interface State { sellers: Seller[]; riders: Rider[]; products: Product[]; orders: Order[]; txns: Txn[] }

const img = (id: string) => `https://images.unsplash.com/${id}?w=600&q=70&auto=format&fit=crop`;
const H = 3600_000;
const now = Date.now();

export const CATEGORIES = ["All", "Electronics", "Fashion", "Home", "Groceries", "Beauty", "Crafts"];

const seed = (): State => ({
  sellers: [
    { id: "s1", name: "Nairobi Gadget Hub", location: "Moi Avenue, Nairobi", approved: true, verified: true },
    { id: "s2", name: "Maasai Market Crafts", location: "Westlands, Nairobi", approved: true, verified: true },
    { id: "s3", name: "Mama Njeri Fresh", location: "Kiambu", approved: true, verified: false },
    { id: "s4", name: "Kilimani Beauty Co.", location: "Kilimani, Nairobi", approved: true, verified: true },
    { id: "s5", name: "Mombasa Kikoi House", location: "Old Town, Mombasa", approved: false, verified: false },
    { id: "s6", name: "Eldoret Home Living", location: "Eldoret", approved: false, verified: false },
  ],
  riders: [
    { id: "r1", name: "Brian Otieno", phone: "254712345678", zone: "Westlands / CBD" },
    { id: "r2", name: "Kevin Mwangi", phone: "254722110044", zone: "Kilimani / Lavington" },
    { id: "r3", name: "Faith Wanjiku", phone: "254733998877", zone: "Eastlands / Thika Rd" },
  ],
  products: [
    { id: "p1", sellerId: "s1", name: "Tecno Spark 20 Pro", price: 24999, stock: 14, category: "Electronics", image: img("photo-1511707171634-5f897ff02aa9"), rating: 4.5, reviews: 212, description: "6.78\" display, 256GB storage, 5000mAh battery. Dual SIM, Safaricom ready." },
    { id: "p2", sellerId: "s1", name: "Oraimo FreePods 4", price: 3499, stock: 40, category: "Electronics", image: img("photo-1590658268037-6bf12165a8df"), rating: 4.3, reviews: 540, description: "ANC wireless earbuds with 35h playtime." },
    { id: "p3", sellerId: "s1", name: "Solar Power Bank 20,000mAh", price: 2899, stock: 22, category: "Electronics", image: img("photo-1609091839311-d5365f9ff1c5"), rating: 4.1, reviews: 98, description: "Charge on the go, even off-grid. Two USB ports + torch." },
    { id: "p4", sellerId: "s2", name: "Maasai Beaded Necklace", price: 1800, stock: 30, category: "Crafts", image: img("photo-1611085583191-a3b181a88401"), rating: 4.8, reviews: 76, description: "Handmade by artisans in Narok. Each piece unique." },
    { id: "p5", sellerId: "s2", name: "Kiondo Sisal Basket", price: 2400, stock: 18, category: "Crafts", image: img("photo-1595411425732-e69c1abe2763"), rating: 4.7, reviews: 51, description: "Traditional woven sisal basket with leather straps." },
    { id: "p6", sellerId: "s2", name: "Soapstone Elephant Set", price: 3200, stock: 9, category: "Home", image: img("photo-1578662996442-48f60103fc96"), rating: 4.6, reviews: 33, description: "Hand-carved Kisii soapstone, set of three." },
    { id: "p7", sellerId: "s3", name: "Kenya AA Coffee 500g", price: 950, stock: 60, category: "Groceries", image: img("photo-1559056199-641a0ac8b55e"), rating: 4.9, reviews: 320, description: "Single-origin from Nyeri highlands, medium roast." },
    { id: "p8", sellerId: "s3", name: "Kericho Gold Tea 250g", price: 380, stock: 120, category: "Groceries", image: img("photo-1597481499750-3e6b22637e12"), rating: 4.7, reviews: 410, description: "Premium loose-leaf black tea." },
    { id: "p9", sellerId: "s3", name: "Organic Honey 1kg", price: 1200, stock: 25, category: "Groceries", image: img("photo-1587049352846-4a222e784d38"), rating: 4.8, reviews: 140, description: "Raw honey from Baringo beekeepers." },
    { id: "p10", sellerId: "s4", name: "Shea & Baobab Body Butter", price: 1450, stock: 35, category: "Beauty", image: img("photo-1608248543803-ba4f8c70ae0b"), rating: 4.6, reviews: 88, description: "Whipped body butter with baobab oil. 250ml." },
    { id: "p11", sellerId: "s4", name: "Black Soap Bar (3 pack)", price: 750, stock: 50, category: "Beauty", image: img("photo-1600857544200-b2f666a9a2ec"), rating: 4.4, reviews: 64, description: "Gentle natural cleanser for all skin types." },
    { id: "p12", sellerId: "s2", name: "Kitenge Print Tote", price: 1650, stock: 27, category: "Fashion", image: img("photo-1591561954557-26941169b49e"), rating: 4.5, reviews: 47, description: "Vibrant ankara tote with inner zip pocket." },
  ],
  orders: [
    mkSeed("SK-1042", "Wanjiru Kamau", "254711223344", "Kilimani, Argwings Kodhek Rd", [["p7", 2], ["p8", 1]], "delivered", "r2", now - 30 * H),
    mkSeed("SK-1043", "Otieno Ouma", "254722334455", "Westlands, Sarit Centre", [["p2", 1]], "on_the_way", "r1", now - 5 * H),
    mkSeed("SK-1044", "Achieng Akinyi", "254733445566", "South B, Mombasa Rd", [["p4", 1], ["p12", 1]], "ready", undefined, now - 3 * H),
    mkSeed("SK-1045", "David Kiprop", "254744556677", "Kasarani, Thika Rd Mall", [["p1", 1], ["p3", 1]], "paid", undefined, now - 1 * H),
    mkSeed("SK-1046", "Grace Muthoni", "254755667788", "Lavington, James Gichuru", [["p10", 2]], "delivered", "r2", now - 20 * H),
  ],
  txns: [],
});

function mkSeed(id: string, customer: string, phone: string, location: string, items: [string, number][], status: OrderStatus, riderId: string | undefined, at: number): Order {
  return { id, customer, phone, location, items: items.map(([pid, qty]) => ({ productId: pid, qty, name: "", price: 0, sellerId: "", ready: STATUS_FLOW.indexOf(status) >= 1 })), total: 0, status, riderId, createdAt: at, receipt: "S" + id.slice(3) + "XK7Q", history: STATUS_FLOW.slice(0, STATUS_FLOW.indexOf(status) + 1).map((s, i) => ({ status: s, at: at + i * 0.7 * H })) };
}

function hydrateSeed(s: State): State {
  s.orders.forEach((o) => {
    o.items.forEach((it) => { const p = s.products.find((x) => x.id === it.productId)!; it.name = p.name; it.price = p.price; it.sellerId = p.sellerId; });
    o.total = o.items.reduce((a, i) => a + i.price * i.qty, 0) + 200;
    s.txns.push({ id: "T" + o.id, phone: o.phone, amount: o.total, status: "success", receipt: o.receipt, orderId: o.id, at: o.createdAt, message: "The service request is processed successfully." });
  });
  s.txns.push({ id: "TF1", phone: "254700111000", amount: 3699, status: "failed", at: now - 2 * H, message: "Request cancelled by user" });
  s.txns.sort((a, b) => b.at - a.at);
  return s;
}

const KEY = "soko-state-v1";
let state: State = hydrateSeed(seed());
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  if (typeof window !== "undefined") localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
}
export function setState(fn: (s: State) => State) { state = fn(state); emit(); }

function subscribe(l: () => void) {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try { const raw = localStorage.getItem(KEY); if (raw) { state = JSON.parse(raw); queueMicrotask(() => listeners.forEach((x) => x())); } } catch { /* ignore */ }
    window.addEventListener("storage", (e) => { if (e.key === KEY && e.newValue) { state = JSON.parse(e.newValue); listeners.forEach((x) => x()); } });
  }
  listeners.add(l);
  return () => listeners.delete(l);
}
const initial = state;
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(initial));
}
export function resetDemo() { state = hydrateSeed(seed()); emit(); }

// ---- actions ----
export const DELIVERY_FEE = 200;
export function logTxn(t: Txn) { setState((s) => ({ ...s, txns: [t, ...s.txns] })); }

export function placeOrder(input: { customer: string; phone: string; location: string; cart: { productId: string; qty: number }[]; receipt: string; catalog?: Product[] }): Order {
  const catalog = input.catalog ?? state.products;
  const items: OrderItem[] = input.cart.map((c) => { const p = catalog.find((x) => x.id === c.productId); if (!p) throw new Error(`Product ${c.productId} is no longer available`); return { productId: p.id, name: p.name, price: p.price, qty: c.qty, sellerId: p.sellerId, ready: false }; });
  const total = items.reduce((a, i) => a + i.price * i.qty, 0) + DELIVERY_FEE;
  const at = Date.now();
  const id = "SK-" + String(Date.now()).slice(-5);
  const order: Order = { id, customer: input.customer, phone: input.phone, location: input.location, items, total, status: "paid", createdAt: at, history: [{ status: "paid", at }], receipt: input.receipt };
  setState((s) => ({
    ...s,
    orders: [order, ...s.orders],
    products: s.products.map((p) => { const c = input.cart.find((x) => x.productId === p.id); return c ? { ...p, stock: Math.max(0, p.stock - c.qty) } : p; }),
  }));
  return order;
}

function advance(o: Order, status: OrderStatus): Order {
  return { ...o, status, history: [...o.history, { status, at: Date.now() }] };
}
export function markItemsReady(orderId: string, sellerId: string) {
  setState((s) => ({ ...s, orders: s.orders.map((o) => {
    if (o.id !== orderId) return o;
    const items = o.items.map((i) => (i.sellerId === sellerId ? { ...i, ready: true } : i));
    const n = { ...o, items };
    return items.every((i) => i.ready) && o.status === "paid" ? advance(n, "ready") : n;
  }) }));
}
export function setOrderStatus(orderId: string, status: OrderStatus) {
  setState((s) => ({ ...s, orders: s.orders.map((o) => (o.id === orderId ? advance(o, status) : o)) }));
}
export function assignRider(orderId: string, riderId: string) {
  setState((s) => ({ ...s, orders: s.orders.map((o) => (o.id === orderId ? { ...o, riderId } : o)) }));
}
export function setSellerApproved(id: string, approved: boolean) {
  setState((s) => ({ ...s, sellers: s.sellers.map((x) => (x.id === id ? { ...x, approved } : x)) }));
}
export function upsertProduct(p: Product) {
  setState((s) => ({ ...s, products: s.products.some((x) => x.id === p.id) ? s.products.map((x) => (x.id === p.id ? p : x)) : [p, ...s.products] }));
}
