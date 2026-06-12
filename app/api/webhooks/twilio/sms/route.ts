import { type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseFormBody, validateTwilioSignature } from "@/lib/twilio";
import { findOrCreateCustomerByPhone, resolveOrgByTwilioNumber, twiml } from "@/lib/webhook-helpers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Twilio inbound SMS webhook ("A message comes in" → POST here).
 * Logs the reply into the customer's unified thread; unknown numbers become
 * new customers + lead jobs automatically.
 *
 * Always answers TwiML 200 (empty <Response/>) so Twilio doesn't error the
 * sender; failures are logged server-side.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const params = parseFormBody(raw);

  const url = new URL(req.url);
  if (!validateTwilioSignature(req.headers.get("x-twilio-signature"), url.pathname + url.search, params)) {
    console.warn("[twilio sms] invalid signature");
    return new Response("invalid signature", { status: 403 });
  }

  try {
    const from = params.From || "";
    const to = params.To || "";
    const body = (params.Body || "").trim();
    if (!from || !body) return twiml();

    const admin = createAdminSupabase();
    const org = await resolveOrgByTwilioNumber(admin, to);
    if (!org) {
      console.warn(`[twilio sms] no org matches inbound number ${to}`);
      return twiml();
    }

    const { customer } = await findOrCreateCustomerByPhone(
      admin,
      org,
      from,
      "inbound_sms",
      `Texted in: "${body.slice(0, 140)}"`
    );

    await admin.from("messages").insert({
      org_id: org.id,
      customer_id: customer.id,
      channel: "sms",
      direction: "inbound",
      body,
      status: "received",
      sent_at: new Date().toISOString(),
    });

    return twiml(); // no auto-reply; the owner answers from the comms hub
  } catch (err) {
    console.error("[twilio sms] processing error:", err);
    return twiml();
  }
}
