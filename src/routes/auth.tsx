import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, LockKeyhole, Mail, Phone, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { next?: "/register-seller" } => (
    search["next"] === "/register-seller" ? { next: "/register-seller" } : {}
  ),
  head: () => ({
    meta: [
      { title: "Sign in or create an account — Soko" },
      { name: "description", content: "Sign in to Soko to shop or manage your approved seller catalog." },
      { property: "og:title", content: "Sign in or create an account — Soko" },
      { property: "og:description", content: "Access your Soko shopper or seller account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

function AuthPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { next } = Route.useSearch();
  const destination = next === "/register-seller" ? "/register-seller" : "/";
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(false);

  if (!loading && user) return <Navigate to={destination} replace />;

  const social = async (provider: "google" | "lovable") => {
    setBusy(true); setError("");
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: `${window.location.origin}/auth${next ? `?next=${encodeURIComponent(next)}` : ""}` });
    if (result.error) { setError("Social sign-in could not be started. Please try again."); setBusy(false); }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(""); setBusy(true);
    try {
      if (mode === "forgot") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        if (resetError) throw resetError;
        toast.success("Check your email for a password reset link");
        setMode("signin");
        return;
      }
      if (mode === "signup") {
        if (name.trim().length < 2) throw new Error("Enter your full name");
        if (password.length < 8) throw new Error("Use at least 8 characters for your password");
        const { data, error: signUpError } = await supabase.auth.signUp({
          email, password,
          options: { data: { display_name: name.trim(), phone: phone.trim() }, emailRedirectTo: `${window.location.origin}/auth${next ? `?next=${encodeURIComponent(next)}` : ""}` },
        });
        if (signUpError) throw signUpError;
        if (!data.session) { setConfirmation(true); return; }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw new Error("Email or password is incorrect");
      }
      await navigate({ to: destination });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid min-h-[calc(100vh-65px)] max-w-6xl items-stretch gap-0 px-0 py-0 sm:px-4 sm:py-10 lg:grid-cols-2">
      <section className="hidden overflow-hidden rounded-l-3xl bg-hero p-10 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-gold">Your Soko account</p>
          <h1 className="mt-5 text-5xl font-extrabold leading-tight">One account.<br />Kenya's whole market.</h1>
          <p className="mt-5 max-w-md text-primary-foreground/80">Shop trusted local sellers, or sign in to your approved seller workspace to manage your catalog.</p>
        </div>
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2"><CheckCircle2 className="size-5 text-gold" /> Secure account and password recovery</p>
          <p className="flex items-center gap-2"><CheckCircle2 className="size-5 text-gold" /> Seller-only product management</p>
          <p className="flex items-center gap-2"><CheckCircle2 className="size-5 text-gold" /> Your details stay under your control</p>
        </div>
      </section>

      <section className="flex items-center rounded-r-3xl border bg-card p-5 shadow-card sm:p-10">
        <div className="mx-auto w-full max-w-md">
          {confirmation ? (
            <div className="text-center">
              <span className="mx-auto grid size-16 place-items-center rounded-full bg-accent"><Mail className="size-8 text-primary" /></span>
              <h2 className="mt-5 text-3xl font-extrabold">Check your email</h2>
              <p className="mt-3 text-muted-foreground">We sent a confirmation link to <strong className="text-foreground">{email}</strong>. Confirm it, then sign in to continue to the shop.</p>
              <Button className="mt-6 w-full rounded-full" onClick={() => { setConfirmation(false); setMode("signin"); }}>Back to sign in</Button>
            </div>
          ) : (
            <>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-gold">{mode === "forgot" ? "Account recovery" : "Welcome to Soko"}</p>
              <h2 className="mt-2 text-3xl font-extrabold">{mode === "signin" ? "Sign in" : mode === "signup" ? "Create your account" : "Reset your password"}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{mode === "signin" ? "Use your shopper or seller account." : mode === "signup" ? "Start as a shopper. Seller access is approved separately." : "We'll email you a secure reset link."}</p>

              {mode !== "forgot" && (
                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  <Button variant="outline" disabled={busy} onClick={() => void social("google")}>Continue with Google</Button>
                  <Button variant="outline" disabled={busy} onClick={() => void social("lovable")}>Sign in with phone number</Button>
                </div>
              )}
              {mode !== "forgot" && <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or use email<span className="h-px flex-1 bg-border" /></div>}

              <form onSubmit={submit} className="space-y-4">
                {mode === "signup" && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div><Label htmlFor="signup-name">Full name</Label><div className="relative"><UserRound className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input id="signup-name" className="pl-9" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></div></div>
                    <div><Label htmlFor="signup-phone">Phone (optional)</Label><div className="relative"><Phone className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input id="signup-phone" className="pl-9" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" /></div></div>
                  </div>
                )}
                <div><Label htmlFor="auth-email">Email address</Label><div className="relative"><Mail className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input id="auth-email" type="email" className="pl-9" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></div></div>
                {mode !== "forgot" && <div><Label htmlFor="auth-password">Password</Label><div className="relative"><LockKeyhole className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input id="auth-password" type="password" className="pl-9" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} required /></div></div>}
                {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}
                <Button className="h-11 w-full rounded-full" disabled={busy || loading}>{busy ? "Please wait…" : mode === "signin" ? "Sign in and shop" : mode === "signup" ? "Create account" : "Send reset link"}<ArrowRight /></Button>
              </form>

              <div className="mt-5 text-center text-sm">
                {mode === "signin" && <><button className="font-semibold text-primary" onClick={() => { setMode("forgot"); setError(""); }}>Forgot password?</button><p className="mt-3 text-muted-foreground">New to Soko? <button className="font-semibold text-primary" onClick={() => { setMode("signup"); setError(""); }}>Create an account</button></p></>}
                {mode === "signup" && <p className="text-muted-foreground">Already registered? <button className="font-semibold text-primary" onClick={() => { setMode("signin"); setError(""); }}>Sign in</button></p>}
                {mode === "forgot" && <button className="font-semibold text-primary" onClick={() => { setMode("signin"); setError(""); }}>Back to sign in</button>}
                <p className="mt-4 border-t pt-4 text-muted-foreground">Want to sell on Soko? <Link to="/register-seller" className="font-semibold text-primary">Register as Seller</Link></p>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
