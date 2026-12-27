import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, CheckCircle2, Clock3, FileText, LoaderCircle, Mail, MapPin, PackageSearch, ShieldCheck, Store, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { getSellerWorkspace, submitSellerApplication, type SellerApplication } from "@/lib/catalog.functions";
import { sellerApplicationSchema, type SellerApplicationInput } from "@/lib/catalog-schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { LocationPicker } from "@/components/soko/LocationPicker";
import { composePlaceLine, type ResolvedPlace } from "@/lib/reverse-geocode";

const DRAFT_KEY = "soko-seller-application-draft";
const emptyForm: SellerApplicationInput = {
  businessType: "business",
  name: "",
  location: "",
  phone: "",
  registrationNumber: "",
  description: "",
  productsOffered: "",
  pickupLat: null,
  pickupLng: null,
};

export const Route = createFileRoute("/register-seller")({
  head: () => ({
    meta: [
      { title: "Register as a Seller — Soko" },
      { name: "description", content: "Apply to sell on Soko. Submit your shop, product, location, and registration details for secure admin review." },
      { property: "og:title", content: "Register as a Seller — Soko" },
      { property: "og:description", content: "Apply to sell on Soko with a secure admin-reviewed seller application." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RegisterSellerPage,
});

function RegisterSellerPage() {
  const { user, profile, loading, refreshAccount } = useAuth();
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getSellerWorkspace);
  const submitFn = useServerFn(submitSellerApplication);
  const [form, setForm] = useState<SellerApplicationInput>(emptyForm);
  const [account, setAccount] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const { data: workspace, isLoading, error: loadError } = useQuery({
    queryKey: ["seller-workspace", user?.id],
    queryFn: () => fetchWorkspace(),
    enabled: !!user,
  });

  useEffect(() => {
    try {
      const draft = sessionStorage.getItem(DRAFT_KEY);
      if (draft) setForm({ ...emptyForm, ...JSON.parse(draft) as Partial<SellerApplicationInput> });
    } catch { /* Ignore an unavailable or invalid local draft. */ }
  }, []);

  useEffect(() => {
    if (profile?.phone) setForm((current) => current.phone ? current : { ...current, phone: profile.phone });
  }, [profile]);

  useEffect(() => {
    if (workspace?.status === "rejected") {
      const seller = workspace.seller;
      setForm({
        businessType: seller.businessType,
        name: seller.name,
        location: seller.location,
        phone: seller.phone,
        registrationNumber: seller.registrationNumber,
        description: seller.description,
        productsOffered: seller.productsOffered,
        pickupLat: (seller as { pickupLat?: number | null }).pickupLat ?? null,
        pickupLng: (seller as { pickupLng?: number | null }).pickupLng ?? null,
      });
    }
  }, [workspace]);

  // Auto-fill the shop location line from the pickup pin's reverse-geocoded
  // address, without overwriting text the seller typed manually.
  const autoLocationRef = useRef("");
  const applyResolvedPlace = (place: ResolvedPlace | null) => {
    if (!place) return;
    const line = composePlaceLine(place);
    if (!line) return;
    const prevAuto = autoLocationRef.current;
    autoLocationRef.current = line;
    setForm((f) => (!f.location.trim() || f.location === prevAuto ? { ...f, location: line } : f));
  };

  const update = <K extends keyof SellerApplicationInput>(key: K, value: SellerApplicationInput[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const sendApplication = async (values: SellerApplicationInput) => {
    await submitFn({ data: values });
    sessionStorage.removeItem(DRAFT_KEY);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["seller-workspace"] }),
      refreshAccount(),
    ]);
    toast.success("Application submitted for admin review");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const parsed = sellerApplicationSchema.safeParse(form);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your application details"); return; }
    setBusy(true);
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(parsed.data));
      if (!user) {
        if (account.name.trim().length < 2) throw new Error("Enter your full name");
        if (account.password.length < 8) throw new Error("Use at least 8 characters for your password");
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: account.email.trim(),
          password: account.password,
          options: {
            data: { display_name: account.name.trim(), phone: parsed.data.phone },
            emailRedirectTo: `${window.location.origin}/register-seller`,
          },
        });
        if (signUpError) throw signUpError;
        if (!data.session) { setConfirmation(true); return; }
      }
      await sendApplication(parsed.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your application could not be submitted. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (loading || (user && isLoading)) return <div className="mx-auto max-w-3xl px-4 py-16"><LoaderCircle className="size-7 animate-spin text-primary" /><p className="mt-3 text-muted-foreground">Loading seller registration…</p></div>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <div className="grid overflow-hidden rounded-3xl border bg-card shadow-card lg:grid-cols-[0.8fr_1.2fr]">
        <aside className="bg-hero p-6 text-primary-foreground sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-gold">Sell on Soko</p>
          <h1 className="mt-4 text-4xl font-extrabold leading-tight">Your shop.<br />More Kenyan customers.</h1>
          <p className="mt-4 text-sm leading-6 text-primary-foreground/80">Tell us what you sell and how to reach you. An administrator reviews every application before product management opens.</p>
          <div className="mt-8 space-y-4 text-sm">
            <p className="flex gap-3"><FileText className="mt-0.5 size-5 shrink-0 text-gold" /> Business registration, National ID, or KRA PIN accepted</p>
            <p className="flex gap-3"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-gold" /> Admin approval is required before adding products</p>
            <p className="flex gap-3"><PackageSearch className="mt-0.5 size-5 shrink-0 text-gold" /> Rejected applications include feedback and can be corrected</p>
          </div>
          <p className="mt-10 text-xs text-primary-foreground/65">Already have an account? <Link to="/auth" search={{ next: "/register-seller" }} className="font-bold text-gold underline underline-offset-4">Sign in first</Link></p>
        </aside>

        <section className="p-5 sm:p-8">
          {confirmation ? (
            <div className="mx-auto max-w-md py-10 text-center">
              <span className="mx-auto grid size-16 place-items-center rounded-full bg-accent"><Mail className="size-8 text-primary" /></span>
              <h2 className="mt-5 text-3xl font-extrabold">Confirm your email</h2>
              <p className="mt-3 text-muted-foreground">We sent a confirmation link to <strong className="text-foreground">{account.email}</strong>. Your application is saved in this browser. Confirm, return here, and select “Submit application”.</p>
              <Button asChild className="mt-6 w-full rounded-full"><Link to="/auth" search={{ next: "/register-seller" }}>I confirmed — sign in</Link></Button>
            </div>
          ) : user && workspace && workspace.status !== "not_applied" && workspace.status !== "rejected" ? (
            <ApplicationProgress workspace={workspace} />
          ) : user && loadError ? (
            <div className="py-10 text-center"><XCircle className="mx-auto size-10 text-destructive" /><h2 className="mt-4 text-xl font-bold">Application unavailable</h2><p className="mt-2 text-muted-foreground">Please refresh the page and try again.</p></div>
          ) : (
            <ApplicationForm
              form={form}
              update={update}
              account={account}
              setAccount={setAccount}
              showAccount={!user}
              rejected={workspace?.status === "rejected" ? workspace.seller : null}
              busy={busy}
              error={error}
              onSubmit={submit}
              onPlaceResolved={applyResolvedPlace}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function ApplicationProgress({ workspace }: { workspace: Exclude<import("@/lib/catalog.functions").SellerWorkspace, { status: "not_applied" | "rejected" }> }) {
  if (workspace.status === "ready") return (
    <div className="mx-auto max-w-md py-10 text-center"><CheckCircle2 className="mx-auto size-14 text-success" /><h2 className="mt-4 text-3xl font-extrabold">Your shop is approved</h2><p className="mt-3 text-muted-foreground">Your seller workspace is open. You can now add and manage products.</p><Button asChild className="mt-6 w-full rounded-full"><Link to="/seller">Open seller workspace</Link></Button></div>
  );
  const seller = workspace.seller;
  const suspended = workspace.status === "suspended";
  return (
    <div className="mx-auto max-w-md py-8">
      <span className="grid size-14 place-items-center rounded-full bg-accent">{suspended ? <ShieldCheck className="size-7 text-primary" /> : <Clock3 className="size-7 text-primary" />}</span>
      <h2 className="mt-4 text-3xl font-extrabold">{suspended ? "Shop access is suspended" : "Application under review"}</h2>
      <p className="mt-3 text-muted-foreground">{suspended ? "Product management is locked. Please contact the marketplace administrator for a new review." : "An administrator will review your shop details. Product creation stays locked until approval."}</p>
      <ApplicationSummary seller={seller} />
      <Button asChild variant="outline" className="mt-6 w-full rounded-full"><Link to="/seller">View seller status</Link></Button>
    </div>
  );
}

function ApplicationSummary({ seller }: { seller: SellerApplication }) {
  return <dl className="mt-6 space-y-3 rounded-2xl bg-muted p-4 text-sm"><div><dt className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Shop</dt><dd className="mt-1 font-semibold">{seller.name}</dd></div><div><dt className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Products</dt><dd className="mt-1">{seller.productsOffered}</dd></div><div><dt className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Location</dt><dd className="mt-1">{seller.location}</dd></div><div><dt className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Registration / ID</dt><dd className="mt-1">{seller.registrationNumber}</dd></div></dl>;
}

type FormProps = {
  form: SellerApplicationInput;
  update: <K extends keyof SellerApplicationInput>(key: K, value: SellerApplicationInput[K]) => void;
  account: { name: string; email: string; password: string };
  setAccount: (account: { name: string; email: string; password: string }) => void;
  showAccount: boolean;
  rejected: SellerApplication | null;
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent) => void;
  onPlaceResolved: (place: ResolvedPlace | null) => void;
};

function ApplicationForm({ form, update, account, setAccount, showAccount, rejected, busy, error, onSubmit, onPlaceResolved }: FormProps) {
  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-xl">
      <h2 className="text-3xl font-extrabold">{rejected ? "Correct and resubmit" : "Register as Seller"}</h2>
      <p className="mt-2 text-sm text-muted-foreground">Fields marked required help the administrator verify your shop.</p>
      {rejected?.rejectionReason && <div role="alert" className="mt-5 rounded-2xl bg-destructive/10 p-4 text-sm text-destructive"><strong>Admin feedback:</strong> {rejected.rejectionReason}</div>}

      {showAccount && <div className="mt-6 space-y-4 rounded-2xl border p-4"><h3 className="flex items-center gap-2 font-semibold"><Building2 className="size-5 text-primary" /> Your login account</h3><div><Label htmlFor="seller-account-name">Full name</Label><Input id="seller-account-name" value={account.name} onChange={(e) => setAccount({ ...account, name: e.target.value })} autoComplete="name" required /></div><div><Label htmlFor="seller-account-email">Email address</Label><Input id="seller-account-email" type="email" value={account.email} onChange={(e) => setAccount({ ...account, email: e.target.value })} autoComplete="email" required /></div><div><Label htmlFor="seller-account-password">Password</Label><Input id="seller-account-password" type="password" minLength={8} value={account.password} onChange={(e) => setAccount({ ...account, password: e.target.value })} autoComplete="new-password" required /><p className="mt-1 text-xs text-muted-foreground">At least 8 characters.</p></div></div>}

      <fieldset className="mt-6"><legend className="text-sm font-semibold">Seller type</legend><div className="mt-2 grid grid-cols-2 gap-2">{([{ value: "business", label: "Registered business" }, { value: "sole_trader", label: "Sole trader" }] as const).map((option) => <button type="button" key={option.value} aria-pressed={form.businessType === option.value} onClick={() => update("businessType", option.value)} className={cn("rounded-xl border px-3 py-3 text-sm font-semibold", form.businessType === option.value ? "border-primary bg-accent text-accent-foreground" : "bg-card text-muted-foreground")}>{option.label}</button>)}</div></fieldset>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div><Label htmlFor="application-shop-name">Shop / business name</Label><div className="relative"><Store className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input id="application-shop-name" className="pl-9" value={form.name} onChange={(e) => update("name", e.target.value)} required /></div></div>
        <div><Label htmlFor="application-location">Shop location / pickup address</Label><div className="relative"><MapPin className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input id="application-location" className="pl-9" value={form.location} onChange={(e) => update("location", e.target.value)} placeholder="Town, street or building" required /></div></div><div><Label>Shop pickup pin — confirm on the map (riders navigate here)</Label><div className="mt-1"><LocationPicker value={form.pickupLat != null && form.pickupLng != null ? { lat: form.pickupLat, lng: form.pickupLng, accuracy: null, source: "manual" } : null} onChange={(pin) => { update("pickupLat", pin?.lat ?? null); update("pickupLng", pin?.lng ?? null); }} requireAccuracyM={50} onPlaceResolved={onPlaceResolved} /></div></div>
        <div><Label htmlFor="application-phone">Business phone</Label><Input id="application-phone" value={form.phone} onChange={(e) => update("phone", e.target.value)} autoComplete="tel" placeholder="2547XXXXXXXX" required /></div>
        <div><Label htmlFor="application-registration">{form.businessType === "business" ? "Business registration number" : "National ID or KRA PIN"}</Label><Input id="application-registration" value={form.registrationNumber} onChange={(e) => update("registrationNumber", e.target.value)} placeholder={form.businessType === "business" ? "e.g. CPR/2026/123456" : "National ID or KRA PIN"} required /></div>
      </div>
      <div className="mt-4"><Label htmlFor="application-products">Products you sell</Label><Input id="application-products" value={form.productsOffered} onChange={(e) => update("productsOffered", e.target.value)} placeholder="e.g. Fresh vegetables, fruit and dry cereals" required /><p className="mt-1 text-xs text-muted-foreground">This describes your inventory; individual products are added after approval.</p></div>
      <div className="mt-4"><Label htmlFor="application-description">About your shop</Label><Textarea id="application-description" className="min-h-28" value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Describe your business, product quality, sourcing, and customer service." required /></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}
      <Button className="mt-5 h-12 w-full rounded-full" disabled={busy}>{busy ? "Submitting…" : rejected ? "Resubmit application" : "Submit application"}</Button>
      <p className="mt-3 text-center text-xs text-muted-foreground">Submitting does not grant seller access. An administrator must approve your application.</p>
    </form>
  );
}
