import { Link, useRouterState } from "@tanstack/react-router";
import { Bike, LayoutDashboard, LogIn, Package, ShieldCheck, ShoppingBag, UserRound } from "lucide-react";
import { NotificationBell } from "@/components/soko/NotificationBell";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";

const ROLES = [
  { to: "/", label: "Shop", icon: ShoppingBag },
  { to: "/seller", label: "Seller", icon: LayoutDashboard },
  { to: "/delivery", label: "Delivery", icon: Bike },
  { to: "/admin", label: "Admin", icon: ShieldCheck },
] as const;

export function Header() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { user, profile, loading } = useAuth();
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-lg">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="Soko home">
          <span className="grid size-9 place-items-center rounded-xl bg-hero font-display text-lg font-extrabold text-primary-foreground">S</span>
          <span className="hidden font-display text-xl font-extrabold tracking-tight sm:block">Soko<span className="text-gold">.</span></span>
        </Link>
        <div className="flex min-w-0 items-center gap-2">
          <nav className="flex rounded-full border bg-muted p-1 shadow-card" aria-label="Main panels">
            {ROLES.map(({ to, label, icon: Icon }) => {
              const active = to === "/" ? path === "/" : path.startsWith(to);
              return (
                <Link key={to} to={to} className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-semibold transition-all duration-300 sm:px-3", active ? "bg-primary text-primary-foreground shadow-lift" : "text-muted-foreground hover:text-foreground")}>
                  <Icon className="size-4" />
                  <span className={cn(active ? "inline" : "hidden md:inline")}>{label}</span>
                </Link>
              );
            })}
          </nav>
          {!loading && user && (
            <Link to="/orders" aria-label="My orders" className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-sm font-semibold", path.startsWith("/orders") ? "bg-accent text-accent-foreground" : "bg-card")}>
              <Package className="size-4" /><span className="hidden lg:inline">My orders</span>
            </Link>
          )}
          {!loading && user && <NotificationBell userId={user.id} />}
          {!loading && (
            <Link to={user ? "/account" : "/auth"} className={cn("flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold", path.startsWith("/account") || path.startsWith("/auth") ? "bg-accent text-accent-foreground" : "bg-card")}>
              {user ? <UserRound className="size-4" /> : <LogIn className="size-4" />}
              <span className="hidden max-w-28 truncate lg:inline">{user ? profile?.displayName || "Account" : "Sign in"}</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
