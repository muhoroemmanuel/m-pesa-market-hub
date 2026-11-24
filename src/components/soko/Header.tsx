import { Link, useRouterState } from "@tanstack/react-router";
import { Bike, LayoutDashboard, ShieldCheck, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";

const ROLES = [
  { to: "/", label: "Shop", icon: ShoppingBag },
  { to: "/seller", label: "Seller", icon: LayoutDashboard },
  { to: "/delivery", label: "Delivery", icon: Bike },
  { to: "/admin", label: "Admin", icon: ShieldCheck },
] as const;

export function Header() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-lg">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
        <Link to="/" className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-hero font-display text-lg font-extrabold text-primary-foreground">S</span>
          <span className="hidden font-display text-xl font-extrabold tracking-tight sm:block">Soko<span className="text-gold">.</span></span>
        </Link>
        <nav className="flex rounded-full border bg-muted p-1 shadow-card">
          {ROLES.map(({ to, label, icon: Icon }) => {
            const active = to === "/" ? path === "/" : path.startsWith(to);
            return (
              <Link key={to} to={to} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-all duration-300", active ? "bg-primary text-primary-foreground shadow-lift" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="size-4" />
                <span className={cn(active ? "inline" : "hidden md:inline")}>{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
