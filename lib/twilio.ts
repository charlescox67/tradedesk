import twilio from "twilio";

/** True when all Twilio env vars are present (SMS features degrade gracefully). */
export function twilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_PHONE_NUMBER
  );
}

function getClient() {
  return twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);
}

/**
 * Send an SMS. `from` defaults to the global TWILIO_PHONE_NUMBER; pass the
 * org's own twilio_phone when it has one (multi-tenant setups).
 */
export async function sendSms(opts: {
  to: string;
  body: string;
  from?: string | null;
}): Promise<{ ok: boolean; sid?: string; error?: string }> {
  if (!twilioConfigured()) {
    return { ok: false, error: "Twilio is not configured (missing env vars)" };
  }
  try {
    const msg = await getClient().messages.create({
      to: opts.to,
      from: opts.from || process.env.TWILIO_PHONE_NUMBER!,
      body: opts.body,
    });
    return { ok: true, sid: msg.sid };
  } catch (err) {
    console.error("[twilio] sendSms failed:", err);
    return { ok: false, error: err instanceof Error ? err.message : "Twilio send failed" };
  }
}

/**
 * Validate Twilio's X-Twilio-Signature header.
 *
 * Twilio signs: the EXACT public URL it requested + the POST params sorted by
 * key, HMAC-SHA1 with your auth token, base64. We rebuild the URL from
 * NEXT_PUBLIC_APP_URL + the request path, so APP_URL must match what you
 * configured in the Twilio console (scheme + host, no trailing slash).
 *
 * TWILIO_SKIP_SIGNATURE_VALIDATION=true bypasses this for local dev only —
 * Twilio can't reach localhost, so you'll be curl-ing these endpoints by hand.
 */
export function validateTwilioSignature(
  signature: string | null,
  pathWithQuery: string,
  params: Record<string, string>
): boolean {
  if (process.env.TWILIO_SKIP_SIGNATURE_VALIDATION === "true") return true;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken || !signature) return false;
  const url = `${(process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "")}${pathWithQuery}`;
  try {
    return twilio.validateRequest(authToken, signature, url, params);
  } catch (err) {
    console.error("[twilio] signature validation error:", err);
    return false;
  }
}

/** Parse an application/x-www-form-urlencoded body into a plain object. */
export function parseFormBody(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  new URLSearchParams(raw).forEach((value, key) => {
    out[key] = value;
  });
  return out;
}
