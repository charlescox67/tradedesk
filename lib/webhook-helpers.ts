import type { SupabaseClient } from "@supabase/supabase-js";
import type { Customer, Organization } from "@/lib/types";
import { cached } from "@/lib/cache";
import { digitsOnly } from "@/lib/utils";
import { recordLead } from "@/lib/leads";

/**
 * Twilio webhooks arrive with no session — we map the called number ("To")
 * to an organization:
 *   1. exact match on organizations.twilio_phone (multi-tenant)
 *   2. if exactly ONE org exists, use it (the common self-hosted case)
 */
export async function resolveOrgByTwilioNumber(
  admin: SupabaseClient,
  to: string | undefined
): Promise<Organization | null> {
  const toDigits = digitsOnly(to);
  // Twilio fires several webhooks per call/text; cache the org list briefly.
  const orgs = await cached("webhook:orgs", 60_000, async () => {
    const { data } = await admin.from("organizations").select("*");
    return (data || []) as Organization[];
  });
  if (toDigits) {
    const exact = orgs.find((o) => digitsOnly(o.twilio_phone) === toDigits);
    if (exact) return exact;
  }
  if (orgs.length === 1) return orgs[0];
  return null;
}

/**
 * Find the customer behind an inbound phone number, or create one as a fresh
 * lead (missed_call / inbound_sms). New customers get lead attribution and a
 * `lead` job so they show up on the board, not just in a log.
 */
export async function findOrCreateCustomerByPhone(
  admin: SupabaseClient,
  org: Organization,
  phone: string,
  leadSource: "missed_call" | "inbound_sms",
  jobDescription?: string
): Promise<{ customer: Customer; created: boolean }> {
  const target = digitsOnly(phone);

  const { data } = await admin
    .from("customers")
    .select("*")
    .eq("org_id", org.id)
    .not("phone", "is", null);
  const existing = ((data || []) as Customer[]).find((c) => digitsOnly(c.phone) === target);
  if (existing) return { customer: existing, created: false };

  const { data: created, error } = await admin
    .from("customers")
    .insert({
      org_id: org.id,
      name: phone, // placeholder until the owner renames them
      phone,
      lead_source: leadSource,
    })
    .select("*")
    .single();
  if (error || !created) throw new Error(`customer create failed: ${error?.message}`);

  await recordLead(admin, org.id, leadSource);
  await admin.from("jobs").insert({
    org_id: org.id,
    customer_id: created.id,
    status: "lead",
    description: jobDescription || `New ${leadSource.replace("_", " ")} lead`,
  });

  return { customer: created as Customer, created: true };
}

/** Twilio expects a TwiML response; this wraps a body (or none) correctly. */
export function twiml(inner = ""): Response {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    status: 200,
    headers: { "Content-Type": "text/xml" },
  });
}

/** Escape user-controlled text before embedding in TwiML XML. */
export function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
