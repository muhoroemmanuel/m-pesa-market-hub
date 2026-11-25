import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { LogOut, Mail, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelHeader } from "@/components/soko/PanelHeader";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({
    meta: [
      { title: "Your account — Soko" },
      { name: "description", content: "Manage your Soko profile, password, and account access." },
      { property: "og:title", content: "Your account — Soko" },
      { property: "og:description", content: "Manage your Soko profile, password, and account access." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const { user, profile, roles, loading, refreshAccount } = useAuth();
  const queryClient = Route.useRouteContext().queryClient;
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(profile?.displayName ?? "");
    setPhone(profile?.phone ?? "");
  }, [profile]);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || name.trim().length < 2) { toast.error("Enter your full name"); return; }
    if (phone && !/^[0-9+ ]{7,20}$/.test(phone)) { toast.error("Enter a valid phone number"); return; }
    setSaving(true);
    const { error } = await supabase.from("profiles").update({ display_name: name.trim(), phone: phone.trim() || null }).eq("id", user.id);
    setSaving(false);
    if (error) { toast.error("Your profile could not be saved"); return; }
    await refreshAccount();
    toast.success("Profile updated");
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 8) { toast.error("Use at least 8 characters"); return; }
    if (!currentPassword) { toast.error("Enter your current password"); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword, current_password: currentPassword });
    setSaving(false);
    if (error) { toast.error(error.message.includes("Current password") ? "Your current password is incorrect" : "Password could not be changed"); return; }
    setCurrentPassword(""); setNewPassword("");
    toast.success("Password changed");
  };

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16">
      <PanelHeader eyebrow="Personal settings" title="Your account">
        <Button variant="outline" className="rounded-full" onClick={() => void signOut()}><LogOut /> Sign out</Button>
      </PanelHeader>
      {loading || !user ? <p className="text-muted-foreground">Loading your account…</p> : (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-2xl border bg-card p-5 shadow-card">
            <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-full bg-accent"><UserRound className="size-5 text-primary" /></span><div><h2 className="font-semibold">Profile details</h2><p className="text-sm text-muted-foreground">Used for your account and future orders.</p></div></div>
            <form onSubmit={saveProfile} className="mt-5 space-y-4">
              <div><Label htmlFor="account-name">Full name</Label><Input id="account-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div><Label htmlFor="account-phone">Phone number</Label><Input id="account-phone" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" /></div>
              <div><Label>Email</Label><div className="relative"><Mail className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" value={user.email ?? ""} disabled /></div></div>
              <Button className="w-full rounded-full" disabled={saving}>{saving ? "Saving…" : "Save profile"}</Button>
            </form>
          </section>

          <div className="space-y-5">
            <section className="rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-center gap-3"><ShieldCheck className="size-6 text-primary" /><div><h2 className="font-semibold">Account access</h2><p className="text-sm text-muted-foreground">Roles are verified on the server.</p></div></div>
              <div className="mt-4 flex flex-wrap gap-2">{roles.map((role) => <span key={role} className="rounded-full bg-accent px-3 py-1 text-xs font-bold capitalize text-accent-foreground">{role}</span>)}</div>
              {roles.includes("seller") ? <Button asChild variant="outline" className="mt-4 w-full rounded-full"><Link to="/seller">Open seller workspace</Link></Button> : <div className="mt-4 rounded-xl bg-muted p-3"><p className="text-sm text-muted-foreground">Want to sell? Submit your shop details for administrator approval.</p><Button asChild variant="outline" className="mt-3 w-full rounded-full"><Link to="/register-seller">Register as Seller</Link></Button></div>}
            </section>

            <section className="rounded-2xl border bg-card p-5 shadow-card">
              <h2 className="font-semibold">Change password</h2>
              <form onSubmit={changePassword} className="mt-4 space-y-3">
                <div><Label htmlFor="current-password">Current password</Label><Input id="current-password" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" /></div>
                <div><Label htmlFor="account-new-password">New password</Label><Input id="account-new-password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" /></div>
                <Button variant="outline" className="w-full rounded-full" disabled={saving}>Change password</Button>
              </form>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
