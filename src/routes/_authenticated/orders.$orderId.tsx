import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bike, LoaderCircle, MapPin } from "lucide-react";
import { getOrder, orderSubtotal, useLiveTable } from "@/lib/orders";
import { kes } from "@/lib/format";
import { StatusBadge, Timeline } from "@/components/soko/Timeline";

export const Route = createFileRoute("/_authenticated/orders/$orderId")({
  head: ({ params }) => ({
    meta: [
      { title: `Order ${params.orderId} — Soko` },
      { name: "description", content: "Live delivery tracking for your Soko order." },
      { property: "og:title", content: `Order ${params.orderId} — Soko` },
      { property: "og:description", content: "Live delivery tracking for your Soko order." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrderDetails,
});

function OrderDetails() {
  const { orderId } = Route.useParams();
  const { data: order, isLoading } = useQuery({ queryKey: ["order", orderId], queryFn: () => getOrder(orderId) });
  useLiveTable("orders", `id=eq.${orderId}`, [["order", orderId]]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 pb-16">
      <Link to="/orders" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> My orders</Link>
      {isLoading && <LoaderCircle className="mt-6 size-7 animate-spin text-primary" />}
      {!isLoading && !order && <p className="mt-6 rounded-2xl border bg-card p-8 text-center text-muted-foreground">We couldn't find this order.</p>}
      {order && (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-display text-3xl font-extrabold">{order.id}</h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="text-sm text-muted-foreground">M-Pesa ref {order.receipt} · {new Date(order.createdAt).toLocaleString("en-KE")}</p>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <section className="rounded-2xl border bg-card p-5 shadow-card"><h2 className="mb-4 font-semibold">Tracking</h2><Timeline order={order} /></section>
            <div className="space-y-4">
              <section className="rounded-2xl border bg-card p-5 shadow-card">
                <h2 className="mb-2 font-semibold">Delivery</h2>
                <p className="flex items-start gap-2 text-sm"><MapPin className="mt-0.5 size-4 text-primary" />{order.location}</p>
                <p className="mt-2 flex items-start gap-2 text-sm"><Bike className="mt-0.5 size-4 text-primary" />{order.riderName ? <span>{order.riderName}{order.riderPhone && <> · <a className="underline" href={`tel:+${order.riderPhone}`}>{order.riderPhone}</a></>}</span> : <span className="text-muted-foreground">A rider will be assigned once your items are ready.</span>}</p>
              </section>
              <section className="rounded-2xl border bg-card p-5 shadow-card">
                <h2 className="mb-2 font-semibold">Items</h2>
                <ul className="space-y-1 text-sm">{order.items.map((i, k) => <li key={k} className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{kes(i.price * i.qty)}</span></li>)}</ul>
                <div className="mt-3 space-y-1 border-t pt-3 text-sm">
                  <div className="flex justify-between text-muted-foreground"><span>Delivery</span><span>{kes(order.total - orderSubtotal(order.items))}</span></div>
                  <div className="flex justify-between font-bold"><span>Total</span><span>{kes(order.total)}</span></div>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
