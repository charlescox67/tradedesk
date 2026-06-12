import type { SupabaseClient } from "@supabase/supabase-js";
import type { Customer, LeadSource } from "@/lib/types";
import { round2 } from "@/lib/utils";

/**
 * Lead-source attribution counters. Kept in app logic (not DB triggers) so the
 * math is visible and debuggable; every mutation funnels through here.
 *
 * - recordLead:    +1 total_leads when a customer arrives from a source
 * - recordRevenue: +revenue (and +1 converted_leads the FIRST time a customer
 *   pays — detected by lifetime_value being 0 before this payment)
 */

export async function recordLead(
  db: SupabaseClient,
  orgId: string,
  sourceName: string | null | undefined
): Promise<void> {
  const name = normalizeSource(sourceName);
  if (!name) return;
  const existing = await getSource(db, orgId, name);
  if (existing) {
    await db
      .from("lead_sources")
      .update({ total_leads: existing.total_leads + 1 })
      .eq("id", existing.id);
  } else {
    await db.from("lead_sources").insert({ org_id: orgId, name, total_leads: 1 });
  }
}

export async function recordRevenue(
  db: SupabaseClient,
  orgId: string,
  customer: Customer,
  amount: number
): Promise<void> {
  const firstConversion = (customer.lifetime_value || 0) === 0;

  await db
    .from("customers")
    .update({ lifetime_value: round2((customer.lifetime_value || 0) + amount) })
    .eq("id", customer.id);

  const name = normalizeSource(customer.lead_source);
  if (!name) return;
  const existing = await getSource(db, orgId, name);
  if (existing) {
    await db
      .from("lead_sources")
      .update({
        total_revenue: round2((existing.total_revenue || 0) + amount),
        converted_leads: existing.converted_leads + (firstConversion ? 1 : 0),
      })
      .eq("id", existing.id);
  } else {
    await db.from("lead_sources").insert({
      org_id: orgId,
      name,
      total_leads: 1,
      converted_leads: 1,
      total_revenue: round2(amount),
    });
  }
}

async function getSource(
  db: SupabaseClient,
  orgId: string,
  name: string
): Promise<LeadSource | null> {
  const { data } = await db
    .from("lead_sources")
    .select("*")
    .eq("org_id", orgId)
    .eq("name", name)
    .maybeSingle();
  return (data as LeadSource) || null;
}

function normalizeSource(s: string | null | undefined): string | null {
  const t = (s || "").trim().toLowerCase();
  return t ? t : null;
}
