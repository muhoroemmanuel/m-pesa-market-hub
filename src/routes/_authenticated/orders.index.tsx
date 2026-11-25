import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, LoaderCircle, PackageSearch } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { listMyOrders, useLiveTable } from "@/lib/orders";
import { kes, timeAgo } from "@/lib/format";
import { PanelHeader } from "@/components/soko/PanelHeader";
import { StatusBadge } from "@/components/soko/Timeline";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/orders/")({
  head: () => ({
    meta: [
      { title: "My orders — Soko" },
      { name: "description", content: "Track your Soko purchases from payment to delivery." },
      { property: "og:title", content: "My orders — Soko" },
      { property: "og:description", content: "Track your Soko purchases from payment to delivery." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyOrders,
});

function MyOrders() {
  const { user } = useAuth();
  const { data: orders, isLoading } = useQuery({ queryKey: ["my-orders", user?.id], queryFn: () => listMyOrders(user!.id), enabled: !!user });
  useLiveTable("orders", user ? `customer_id=eq.${user.id}` : null, [["my-orders", user?.id]]);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <PanelHeader eyebrow="Your purchases" title="My orders" />
      {isLoading && <LoaderCircle className="size-7 animate-spin text-primary" />}
      {orders && orders.length === 0 && (
        <div className="rounded-2xl border bg-card p-10 text-center shadow-card">
          <PackageSearch className="mx-auto size-10 text-muted-foreground" />
          <p className="mt-3 font-semibold">No orders yet</p>
          <Button asChild className="mt-4 rounded-full"><Link to="/">Start shopping</Link></Button>
        </div>
      )}
      <ul className="space-y-3">
        {orders?.map((o) => (
          <li key={o.id}>
            <Link to="/orders/$orderId" params={{ orderId: o.id }} className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-card transition-colors hover:bg-muted">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{o.id}</span><StatusBadge status={o.status} /></div>
                <p className="mt-1 truncate text-sm text-muted-foreground">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                <p className="text-xs text-muted-foreground">{timeAgo(o.createdAt)} · {kes(o.total)}</p>
              </div>
              <ChevronRight className="size-5 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
