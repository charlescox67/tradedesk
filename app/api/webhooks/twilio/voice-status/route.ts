import { type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseFormBody, validateTwilioSignature } from "@/lib/twilio";
import { sendCustomerMessage } from "@/lib/messaging";
import { renderTemplate } from "@/lib/utils";
import { findOrCreateCustomerByPhone, resolveOrgByTwilioNumber, twiml } from "@/lib/webhook-helpers";
import type { Automation } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Dial outcomes that mean "the customer never reached a human".
const MISSED = new Set(["no-answer", "busy", "failed", "canceled"]);

/**
 * <Dial action> callback — THE missed-call text-back.
 *
 * If the forwarded call wasn't answered (or ?forced=missed from the no-phone
 * path), and the org's missed_call automation is enabled:
 *   1. find-or-create the customer (lead_source: missed_call) + a lead job
 *   2. send the configured text-back SMS
 *   3. log everything in the messages thread
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const params = parseFormBody(raw);

  const url = new URL(req.url);
  if (!validateTwilioSignature(req.headers.get("x-twilio-signature"), url.pathname + url.search, params)) {
    console.warn("[twilio voice-status] invalid signature");
    return new Response("invalid signature", { status: 403 });
  }

  try {
    const forced = url.searchParams.get("forced") === "missed";
    const dialStatus = params.DialCallStatus || "";
    const missed = forced || MISSED.has(dialStatus);
    if (!missed) return twiml(); // call connected — nothing to do

    const from = params.From || params.Caller || "";
    if (!from || !from.startsWith("+")) return twiml(); // anonymous/blocked caller

    const admin = createAdminSupabase();
    const org = await resolveOrgByTwilioNumber(admin, params.To);
    if (!org) return twiml();

    // The missed_call automation row is the on/off switch + template source.
    const { data: autoRows } = await admin
      .from("automations")
      .select("*")
      .eq("org_id", org.id)
      .eq("trigger_type", "missed_call")
      .eq("enabled", true)
      .limit(1);
    const automation = (autoRows?.[0] as Automation) || null;
    if (!automation) return twiml();

    const { customer, created } = await findOrCreateCustomerByPhone(
      admin, org, from, "missed_call", "Missed call — texted back automatically"
    );

    const body = renderTemplate(
      automation.config.template ||
        "Sorry we missed your call! This is {{company}} — how can we help? Reply here and we'll get right back to you.",
      { customer_name: customer.name.split(" ")[0] || "there", company: org.name }
    );
    await sendCustomerMessage(admin, { org, customer, channel: "sms", body });

    console.log(
      `[twilio voice-status] missed call from ${from} → text-back sent (${created ? "new lead" : "existing customer"})`
    );

    // Caller is still on the line in the forwarded-call case — close politely.
    return twiml(`<Say voice="alice">Sorry we missed you. We just sent you a text.</Say>`);
  } catch (err) {
    console.error("[twilio voice-status] error:", err);
    return twiml();
  }
}
