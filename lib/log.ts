import crypto from "crypto";

/**
 * PII-safe logging (ported from Pinnacle's api/_lib/log.js):
 *  - known-sensitive keys are redacted
 *  - email-shaped strings are replaced with a short stable hash (correlation
 *    without reversibility)
 *  - strings capped, recursion depth-limited
 * Use for anything that logs user-supplied payloads (webhooks, booking form).
 */

const REDACT_KEYS = new Set([
  "email", "password", "token", "session", "cookie", "authorization",
  "secret", "api_key", "apikey", "card", "cvc", "ssn", "phone",
]);
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const MAX_STR = 500;
const MAX_DEPTH = 4;

function hashEmail(email: string): string {
  const salt = process.env.LOG_HASH_SALT || "tradedesk";
  return "em_" + crypto.createHash("sha256").update(salt + email.toLowerCase()).digest("hex").slice(0, 12);
}

function scrub(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return "[depth]";
  if (typeof value === "string") {
    return value.slice(0, MAX_STR).replace(EMAIL_RE, (m) => hashEmail(m));
  }
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => scrub(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.has(k.toLowerCase()) ? "[redacted]" : scrub(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function safeLog(scope: string, message: string, data?: unknown): void {
  if (data === undefined) {
    console.log(`[${scope}] ${message}`);
  } else {
    console.log(`[${scope}] ${message}`, JSON.stringify(scrub(data)));
  }
}

export function safeError(scope: string, message: string, data?: unknown): void {
  if (data === undefined) {
    console.error(`[${scope}] ${message}`);
  } else {
    console.error(`[${scope}] ${message}`, JSON.stringify(scrub(data)));
  }
}
