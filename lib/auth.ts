import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import type { Organization, Profile } from "@/lib/types";

export interface AuthContext {
  supabase: SupabaseClient;
  user: User;
  profile: Profile;
  org: Organization;
}

/**
 * Resolve the signed-in user + profile + org for Server Components.
 * Returns null when there's no valid session (pages should redirect).
 */
export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*, organizations(*)")
    .eq("id", user.id)
    .single();

  if (error || !data || !data.organizations) return null;

  const { organizations, ...profile } = data as Profile & { organizations: Organization };
  return { supabase, user, profile: profile as Profile, org: organizations };
}

/**
 * Route-handler guard. Usage:
 *   const auth = await requireAuth();
 *   if ("res" in auth) return auth.res;
 *   const { supabase, org, profile } = auth;
 */
export async function requireAuth(): Promise<AuthContext | { res: NextResponse }> {
  const ctx = await getAuthContext();
  if (!ctx) {
    return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return ctx;
}
