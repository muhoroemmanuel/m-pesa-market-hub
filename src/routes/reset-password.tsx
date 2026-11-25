import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — Soko" },
      { name: "description", content: "Securely set a new password for your Soko account." },
      { property: "og:title", content: "Choose a new password — Soko" },
      { property: "og:description", content: "Securely set a new password for your Soko account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (hash.get("type") === "recovery") setReady(true);
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady(true);
    });
    setChecking(false);
    return () => listener.subscription.unsubscribe();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError("");
    if (password.length < 8) return setError("Use at least 8 characters");
    if (password !== confirm) return setError("Passwords do not match");
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) return setError("This reset link may have expired. Request a new one.");
    toast.success("Password updated");
    await navigate({ to: "/" });
  };

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-16">
      <div className="rounded-3xl border bg-card p-6 shadow-card sm:p-8">
        <span className="grid size-12 place-items-center rounded-2xl bg-accent"><KeyRound className="size-6 text-primary" /></span>
        <h1 className="mt-5 text-3xl font-extrabold">Choose a new password</h1>
        {checking ? <p className="mt-4 text-muted-foreground">Checking your reset link…</p> : ready ? (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required /></div>
            <div><Label htmlFor="confirm-password">Confirm password</Label><Input id="confirm-password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></div>
            {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
            <Button className="h-11 w-full rounded-full" disabled={busy}>{busy ? "Updating…" : "Update password"}</Button>
          </form>
        ) : (
          <div className="mt-4">
            <p className="text-muted-foreground">Open the password recovery link from your email. If it expired, request a fresh link.</p>
            <Button asChild className="mt-6 w-full rounded-full"><Link to="/auth">Request a new link</Link></Button>
          </div>
        )}
        {ready && <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><CheckCircle2 className="size-4 text-success" /> Your new password is encrypted and never shown to sellers.</p>}
      </div>
    </div>
  );
}
