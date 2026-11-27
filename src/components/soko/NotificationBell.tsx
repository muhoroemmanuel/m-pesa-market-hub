import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { listNotifications, markNotificationsRead, useLiveTable } from "@/lib/orders";
import { timeAgo } from "@/lib/format";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function NotificationBell({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const key = ["notifications", userId];
  const { data = [] } = useQuery({ queryKey: key, queryFn: () => listNotifications(userId) });
  useLiveTable("notifications", `user_id=eq.${userId}`, [key], (row) => {
    toast.success(String(row["title"] ?? "New order"), { description: String(row["body"] ?? "") });
  });
  const unread = data.filter((n) => !n.read).length;
  return (
    <Popover onOpenChange={(open) => { if (open && unread) void markNotificationsRead(userId).then(() => qc.invalidateQueries({ queryKey: key })); }}>
      <PopoverTrigger className="relative grid size-9 shrink-0 place-items-center rounded-full border bg-card" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unread}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <p className="border-b px-4 py-3 text-sm font-semibold">Notifications</p>
        <ul className="max-h-80 overflow-y-auto">
          {data.length === 0 && <li className="p-4 text-sm text-muted-foreground">No notifications yet.</li>}
          {data.map((n) => (
            <li key={n.id} className="border-b last:border-0">
              <Link to={n.title.startsWith("New order") ? "/seller" : n.title.startsWith("New delivery") ? "/delivery" : n.orderId ? "/orders/$orderId" : "/orders"} params={{ orderId: n.orderId ?? "" }} className="block px-4 py-3 hover:bg-muted">
                <p className="text-sm font-semibold">{n.title}</p>
                <p className="text-xs text-muted-foreground">{n.body}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{timeAgo(new Date(n.createdAt).getTime())}</p>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
