import { type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseFormBody, validateTwilioSignature } from "@/lib/twilio";
import { resolveOrgByTwilioNumber, twiml, xmlEscape } from "@/lib/webhook-helpers";
import { appUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Twilio voice webhook ("A call comes in" → POST here).
 *
 * Forwards the call to the org's real phone with a 20s timeout. When the dial
 * finishes, Twilio POSTs the outcome (DialCallStatus) to the `action` URL —
 * /api/webhooks/twilio/voice-status — which fires the missed-call text-back.
 *
 * No org phone configured → short message + hang up; the status callback
 * still runs via the action on <Say> completion? No — so we treat that path
 * as missed immediately by redirecting to the status route via <Redirect>.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const params = parseFormBody(raw);

  const url = new URL(req.url);
  if (!validateTwilioSignature(req.headers.get("x-twilio-signature"), url.pathname + url.search, params)) {
    console.warn("[twilio voice] invalid signature");
    return new Response("invalid signature", { status: 403 });
  }

  try {
    const admin = createAdminSupabase();
    const org = await resolveOrgByTwilioNumber(admin, params.To);
    const statusAction = `${appUrl()}/api/webhooks/twilio/voice-status`;

    if (org?.phone) {
      // Try the owner first; the action URL decides missed vs answered.
      return twiml(
        `<Dial timeout="20" action="${xmlEscape(statusAction)}" method="POST">${xmlEscape(org.phone)}</Dial>`
      );
    }

    // No forwarding number — apologize, hang up, and treat as missed so the
    // text-back + lead capture still fire.
    return twiml(
      `<Say voice="alice">Sorry we missed your call. We'll text you right back.</Say>` +
        `<Redirect method="POST">${xmlEscape(`${statusAction}?forced=missed`)}</Redirect>`
    );
  } catch (err) {
    console.error("[twilio voice] error:", err);
    return twiml(`<Say voice="alice">Sorry, we are unavailable. Please try again later.</Say>`);
  }
}
