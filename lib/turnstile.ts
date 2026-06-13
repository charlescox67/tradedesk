/**
 * Cloudflare Turnstile (CAPTCHA) — ported from Pinnacle, OPTIONAL here.
 *
 * Two integration points:
 *  1. Public booking form → verified server-side here (verifyTurnstile).
 *  2. Login/Signup → token is passed to Supabase Auth (enable Turnstile under
 *     Supabase → Authentication → Attack Protection and Supabase verifies it).
 *
 * If the env keys are absent, everything degrades to "no captcha" — the same
 * graceful not-configured pattern the rest of the app uses.
 */

export function turnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY);
}

export async function verifyTurnstile(
  token: string | undefined | null,
  ip?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!turnstileConfigured()) return { ok: true }; // captcha not enabled
  if (!token) return { ok: false, error: "Captcha required" };
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: process.env.TURNSTILE_SECRET_KEY,
        response: token,
        ...(ip && ip !== "unknown" ? { remoteip: ip } : {}),
      }),
      signal: AbortSignal.timeout(5000),
    });
    const json = (await res.json()) as { success?: boolean };
    return json.success ? { ok: true } : { ok: false, error: "Captcha verification failed" };
  } catch (err) {
    console.error("[turnstile] verify error:", err);
    // Fail open: a Cloudflare outage shouldn't take down the booking form.
    return { ok: true };
  }
}
