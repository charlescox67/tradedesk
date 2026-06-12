import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Service-role client. BYPASSES Row Level Security.
 *
 * Only for trust boundaries where there is no user session:
 *   - Stripe / Twilio webhooks
 *   - the cron automations runner
 *   - public capability-link pages (/e/:id, /i/:id, /r/:id)
 *
 * Every query made with this client MUST be explicitly scoped (by id or
 * org_id) — there is no RLS safety net here.
 */
export function createAdminSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
