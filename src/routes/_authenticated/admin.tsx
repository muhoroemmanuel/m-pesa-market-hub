import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Banknote, Bike, CheckCircle2, Clock3, LoaderCircle, RotateCcw, ShieldAlert, ShoppingBag, Store, XCircle } from "lucide-react";
import { toast } from "sonner";
import { assignRider, resetDemo, useStore } from "@/lib/store";
import { kes, timeAgo } from "@/lib/format";
import { useAuth } from "@/hooks/use-auth";
import { getAdminSellerApplications, reviewSellerApplication, type SellerApplication } from "@/lib/catalog.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PanelHeader } from "@/components/soko/PanelHeader";
import { Stat, StatusBadge } from "@/components/soko/Timeline";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin Panel — Soko" },
      { name: "description", content: "Review seller applications and manage the Soko marketplace overview." },
      { property: "og:title", content: "Admin Panel — Soko" },
      { property: "og:description", content: "Secure seller application review and marketplace overview for Soko admins." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPanel,
});

type ReviewAction = { seller: SellerApplication; decision: "approved" | "rejected" | "suspended" };

function AdminPanel() {
  const { user, roles, loading: authLoading } = useAuth();
  const { orders, txns, riders } = useStore((s) => s);
  const queryClient = useQueryClient();
  const fetchApplications = useServerFn(getAdminSellerApplications);
  const reviewFn = useServerFn(reviewSellerApplication);
  const [action, setAction] = useState<ReviewAction | null>(null);
  const [reason, setReason] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const isAdmin = roles.includes("admin");
  const { data: applications = [], isLoading, error } = useQuery({
    queryKey: ["admin-seller-applications"],
    queryFn: () => fetchApplications(),
    enabled: !!user && isAdmin,
  });
  const gmv = orders.reduce((a, o) => a + o.total, 0);
  const ok = txns.filter((t) => t.status === "success").length;

  const saveReview = async () => {
    if (!action) return;
    if (action.decision === "rejected" && reason.trim().length < 3) { toast.error("Explain why the application is rejected"); return; }
    setReviewBusy(true);
    try {
      await reviewFn({ data: { sellerId: action.seller.id, decision: action.decision, reason: reason.trim() } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-seller-applications"] }),
        queryClient.invalidateQueries({ queryKey: ["catalog"] }),
      ]);
      toast.success(`${action.seller.name} ${action.decision}`);
      setAction(null); setReason("");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The review could not be saved");
    } finally { setReviewBusy(false); }
  };

  if (authLoading) return <div className="mx-auto max-w-7xl px-4 py-16"><LoaderCircle className="size-7 animate-spin text-primary" /></div>;
  if (!isAdmin) return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><ShieldAlert className="mx-auto size-12 text-primary" /><h1 className="mt-4 text-3xl font-extrabold">Administrator access required</h1><p className="mt-3 text-muted-foreground">This panel is restricted. Seller approvals and marketplace controls are available only to authorised administrator accounts.</p></div>;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16">
      <PanelHeader eyebrow="Admin panel" title="Marketplace overview">
        <Button variant="outline" className="rounded-full" onClick={() => { resetDemo(); toast.success("Demo order data reset"); }}><RotateCcw /> Reset demo orders</Button>
      </PanelHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total GMV" value={kes(gmv)} icon={<Banknote className="size-4" />} />
        <Stat label="Orders" value={String(orders.length)} icon={<ShoppingBag className="size-4" />} hint={`${orders.filter((o) => o.status !== "delivered").length} in progress`} />
        <Stat label="Seller applications" value={String(applications.length)} icon={<Store className="size-4" />} hint={`${applications.filter((s) => s.status === "pending").length} pending review`} />
        <Stat label="M-Pesa success" value={`${txns.length ? Math.round((ok / txns.length) * 100) : 0}%`} icon={<Bike className="size-4" />} hint={`${txns.length} simulated transactions`} />
      </div>

      <Tabs defaultValue="sellers" className="mt-6">
        <TabsList className="h-auto flex-wrap rounded-full p-1">
          {["sellers", "orders", "mpesa", "riders"].map((t) => <TabsTrigger key={t} value={t} className="rounded-full px-4 capitalize">{t === "mpesa" ? "M-Pesa log" : t === "sellers" ? "Seller reviews" : t}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="sellers" className="mt-4">
          <div className="mb-4 rounded-2xl border bg-accent p-4 text-sm text-accent-foreground"><strong>Approval controls seller access.</strong> Approving grants the seller role and unlocks product management. Rejecting requires clear feedback for the applicant.</div>
          {isLoading && <div className="rounded-2xl border bg-card p-8 text-center"><LoaderCircle className="mx-auto size-7 animate-spin text-primary" /><p className="mt-2 text-sm text-muted-foreground">Loading applications…</p></div>}
          {error && <div className="rounded-2xl border bg-card p-8 text-center text-muted-foreground">Applications could not be loaded. Please refresh and try again.</div>}
          {!isLoading && !error && applications.length === 0 && <div className="rounded-2xl border bg-card p-10 text-center"><Store className="mx-auto size-9 text-muted-foreground" /><p className="mt-3 font-semibold">No seller applications yet</p><p className="mt-1 text-sm text-muted-foreground">New Register as Seller submissions will appear here.</p></div>}
          <div className="grid gap-4 xl:grid-cols-2">
            {applications.map((seller) => <ApplicationCard key={seller.id} seller={seller} onAction={(decision) => { setReason(seller.rejectionReason ?? ""); setAction({ seller, decision }); }} />)}
          </div>
        </TabsContent>

        <TabsContent value="orders" className="mt-4 space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card md:flex-row md:items-center">
              <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="font-semibold">{o.id}</span><StatusBadge status={o.status} /></div><p className="truncate text-sm text-muted-foreground">{o.customer} · {o.location} · {timeAgo(o.createdAt)}</p></div>
              <span className="font-display font-bold">{kes(o.total)}</span>
              <Select value={o.riderId ?? ""} onValueChange={(v) => { assignRider(o.id, v); toast.success(`Rider assigned to ${o.id}`); }} disabled={o.status === "delivered"}><SelectTrigger className="w-full rounded-full md:w-48"><SelectValue placeholder="Assign rider" /></SelectTrigger><SelectContent>{riders.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="mpesa" className="mt-4">
          <div className="overflow-x-auto rounded-2xl border bg-card shadow-card"><table className="w-full min-w-[640px] text-sm"><thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="p-3">Receipt</th><th className="p-3">Phone</th><th className="p-3">Amount</th><th className="p-3">Order</th><th className="p-3">Status</th><th className="p-3">When</th></tr></thead><tbody>{txns.map((t) => <tr key={t.id} className="border-t"><td className="p-3 font-mono text-xs">{t.receipt ?? "—"}</td><td className="p-3">{t.phone}</td><td className="p-3 font-semibold">{kes(t.amount)}</td><td className="p-3">{t.orderId ?? "—"}</td><td className="p-3"><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", t.status === "success" ? "bg-success/15 text-success" : "bg-destructive/10 text-destructive")} title={t.message}>{t.status}</span></td><td className="p-3 text-muted-foreground">{timeAgo(t.at)}</td></tr>)}</tbody></table></div>
        </TabsContent>

        <TabsContent value="riders" className="mt-4 grid gap-3 md:grid-cols-3">
          {riders.map((r) => { const mine = orders.filter((o) => o.riderId === r.id); return <div key={r.id} className="rounded-2xl border bg-card p-4 shadow-card"><p className="font-semibold">{r.name}</p><p className="text-xs text-muted-foreground">+{r.phone} · {r.zone}</p><div className="mt-3 flex gap-4 text-sm"><span><b>{mine.filter((o) => o.status !== "delivered").length}</b> active</span><span><b>{mine.filter((o) => o.status === "delivered").length}</b> delivered</span></div></div>; })}
        </TabsContent>
      </Tabs>

      <Dialog open={!!action} onOpenChange={(open) => !open && !reviewBusy && setAction(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{action?.decision === "approved" ? "Approve seller?" : action?.decision === "rejected" ? "Reject application?" : "Suspend seller?"}</DialogTitle><DialogDescription>{action?.decision === "approved" ? `${action.seller.name} will receive seller access and can immediately manage products.` : action?.decision === "rejected" ? `${action.seller.name} can correct the application and resubmit.` : `${action?.seller.name ?? "This seller"} will lose product management access until approved again.`}</DialogDescription></DialogHeader>
          {action?.decision === "rejected" && <div><Label htmlFor="rejection-reason">Feedback for the applicant</Label><Textarea id="rejection-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain exactly what must be corrected." maxLength={500} /></div>}
          {action?.decision === "suspended" && <div><Label htmlFor="suspension-note">Internal review note (optional)</Label><Textarea id="suspension-note" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></div>}
          <DialogFooter><Button variant="outline" className="rounded-full" disabled={reviewBusy} onClick={() => setAction(null)}>Cancel</Button><Button className="rounded-full" variant={action?.decision === "approved" ? "default" : "destructive"} disabled={reviewBusy} onClick={() => void saveReview()}>{reviewBusy ? "Saving…" : action?.decision === "approved" ? "Approve and grant access" : action?.decision === "rejected" ? "Reject with feedback" : "Suspend seller"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ApplicationCard({ seller, onAction }: { seller: SellerApplication; onAction: (decision: ReviewAction["decision"]) => void }) {
  const statusStyle = seller.status === "approved" ? "bg-success/15 text-success" : seller.status === "pending" ? "bg-accent text-accent-foreground" : "bg-destructive/10 text-destructive";
  return (
    <article className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold">{seller.name}</h2><p className="mt-1 text-sm text-muted-foreground">Submitted {new Date(seller.submittedAt).toLocaleDateString("en-KE", { dateStyle: "medium" })}</p></div><span className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold capitalize", statusStyle)}>{seller.status === "approved" ? <CheckCircle2 className="size-3.5" /> : seller.status === "pending" ? <Clock3 className="size-3.5" /> : <XCircle className="size-3.5" />}{seller.status}</span></div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><Detail label="Seller type" value={seller.businessType === "business" ? "Registered business" : "Sole trader"} /><Detail label="Location" value={seller.location} /><Detail label="Business phone" value={seller.phone} /><Detail label="Registration / ID / KRA PIN" value={seller.registrationNumber} /><Detail label="Products offered" value={seller.productsOffered} /><div className="sm:col-span-2"><Detail label="About the shop" value={seller.description} /></div></dl>
      {seller.rejectionReason && <p className="mt-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"><strong>Previous feedback:</strong> {seller.rejectionReason}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        {seller.status !== "approved" && <Button size="sm" className="rounded-full" onClick={() => onAction("approved")}><CheckCircle2 /> Approve</Button>}
        {seller.status === "pending" && <Button size="sm" variant="outline" className="rounded-full" onClick={() => onAction("rejected")}><XCircle /> Reject</Button>}
        {seller.status === "approved" && <Button size="sm" variant="outline" className="rounded-full text-destructive" onClick={() => onAction("suspended")}>Suspend access</Button>}
      </div>
    </article>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{value || "Not provided"}</dd></div>;
}
