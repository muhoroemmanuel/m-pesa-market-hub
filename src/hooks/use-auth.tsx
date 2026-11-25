import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type Profile = { displayName: string; phone: string };

type AuthContextValue = {
  user: User | null;
  profile: Profile | null;
  roles: AppRole[];
  loading: boolean;
  refreshAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children, queryClient }: { children: ReactNode; queryClient: QueryClient }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAccount = useCallback(async (account: User | null) => {
    if (!account) {
      setUser(null); setProfile(null); setRoles([]); setLoading(false);
      return;
    }
    setUser(account);
    const [profileResult, roleResult] = await Promise.all([
      supabase.from("profiles").select("display_name, phone").eq("id", account.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", account.id),
    ]);
    setProfile(profileResult.data ? { displayName: profileResult.data.display_name, phone: profileResult.data.phone ?? "" } : null);
    setRoles((roleResult.data ?? []).map((row) => row.role));
    setLoading(false);
  }, []);

  const refreshAccount = useCallback(async () => {
    const { data } = await supabase.auth.getUser();
    await loadAccount(data.user);
  }, [loadAccount]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active) void loadAccount(data.user);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      setTimeout(() => {
        if (active) void loadAccount(session?.user ?? null);
      }, 0);
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [loadAccount, queryClient, router]);

  const value = useMemo(() => ({ user, profile, roles, loading, refreshAccount }), [user, profile, roles, loading, refreshAccount]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
