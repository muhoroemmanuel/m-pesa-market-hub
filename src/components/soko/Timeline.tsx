import { Check } from "lucide-react";
import { STATUS_FLOW, STATUS_LABEL, type Order } from "@/lib/store";
import { cn } from "@/lib/utils";

export function Timeline({ order }: { order: Order }) {
  const idx = STATUS_FLOW.indexOf(order.status);
  return (
    <ol className="space-y-0">
      {STATUS_FLOW.map((s, i) => {
        const done = i <= idx;
        const h = order.history.find((x) => x.status === s);
        return (
          <li key={s} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className={cn("grid size-7 place-items-center rounded-full border-2 transition-all duration-500", done ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground", i === idx && "ring-4 ring-primary/20")}>
                {done ? <Check className="size-4" /> : <span className="text-xs">{i + 1}</span>}
              </span>
              {i < STATUS_FLOW.length - 1 && <span className={cn("h-7 w-0.5", i < idx ? "bg-primary" : "bg-border")} />}
            </div>
            <div className="pt-0.5">
              <p className={cn("text-sm font-semibold", !done && "text-muted-foreground")}>{STATUS_LABEL[s]}</p>
              {h && <p className="text-xs text-muted-foreground">{new Date(h.at).toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" })}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function StatusBadge({ status }: { status: Order["status"] }) {
  const tone = status === "delivered" ? "bg-success/15 text-success" : status === "paid" ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground";
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>{STATUS_LABEL[status]}</span>;
}

export function Stat({ label, value, icon, hint }: { label: string; value: string; icon?: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between text-muted-foreground"><span className="text-xs font-semibold uppercase tracking-wider">{label}</span>{icon}</div>
      <p className="mt-2 font-display text-2xl font-extrabold">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
