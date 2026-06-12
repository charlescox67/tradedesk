import Stripe from "stripe";
import crypto from "crypto";
import type { Invoice, MaintenancePlan, Organization, BillingInterval } from "@/lib/types";
import { appUrl, shortId } from "@/lib/utils";

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function getStripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

// ── Webhook signature verification (manual HMAC, no SDK helper) ──────────────
//
// Stripe's `Stripe-Signature` header looks like:
//   t=1700000000,v1=5257a86...,v1=...(possibly more),v0=...
//
// The signed payload is `${t}.${rawBody}` and the expected signature is
// HMAC-SHA256(signed payload, webhook secret) hex-encoded. We:
//   1. parse t and every v1 value out of the header
//   2. recompute the HMAC over the RAW request body (never the parsed JSON —
//      any re-serialization breaks the signature)
//   3. timing-safe compare against each v1
//   4. reject stale timestamps (replay protection, 5 min tolerance)

export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  toleranceSeconds = 300
): { valid: boolean; reason?: string } {
  if (!signatureHeader) return { valid: false, reason: "missing Stripe-Signature header" };

  let timestamp = "";
  const v1Signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === "t") timestamp = value;
    if (key === "v1") v1Signatures.push(value);
  }
  if (!timestamp || v1Signatures.length === 0) {
    return { valid: false, reason: "malformed signature header" };
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > toleranceSeconds) {
    return { valid: false, reason: "timestamp outside tolerance (possible replay)" };
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");

  for (const sig of v1Signatures) {
    const sigBuf = Buffer.from(sig, "utf8");
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: true };
    }
  }
  return { valid: false, reason: "no matching v1 signature" };
}

// ── Payment links (one-off invoices) ─────────────────────────────────────────

/**
 * Create a no-expiry Stripe Payment Link for an invoice. Payment Links require
 * a Price object, so we create a one-off inline-product price for the invoice
 * TOTAL (single line — Stripe is the payment rail, the itemization lives on
 * our public invoice page). Metadata carries invoice_id; payment-link metadata
 * is copied onto the Checkout Session, and we ALSO match by payment link id in
 * the webhook as a belt-and-suspenders lookup.
 */
export async function createInvoicePaymentLink(
  invoice: Invoice,
  org: Organization
): Promise<{ url: string; id: string }> {
  const stripe = getStripe();
  const price = await stripe.prices.create({
    unit_amount: Math.round(invoice.total * 100), // dollars → cents
    currency: "usd",
    product_data: { name: `${org.name} — Invoice ${shortId(invoice.id)}` },
  });
  const link = await stripe.paymentLinks.create({
    line_items: [{ price: price.id, quantity: 1 }],
    metadata: { invoice_id: invoice.id, org_id: invoice.org_id },
    after_completion: {
      type: "redirect",
      redirect: { url: `${appUrl()}/i/${invoice.id}?paid=1` },
    },
  });
  return { url: link.url, id: link.id };
}

// ── Subscriptions (maintenance plans) ────────────────────────────────────────

const INTERVAL_MAP: Record<BillingInterval, { interval: "month" | "year"; interval_count: number }> = {
  monthly: { interval: "month", interval_count: 1 },
  quarterly: { interval: "month", interval_count: 3 },
  seasonal: { interval: "month", interval_count: 6 }, // twice a year
  annual: { interval: "year", interval_count: 1 },
};

/**
 * Create a Checkout Session (mode: subscription) for a maintenance plan and
 * return its URL — the owner texts/emails it to the customer to set up
 * autopay. plan_id rides along in metadata so the webhook can activate it.
 */
export async function createPlanCheckoutUrl(
  plan: MaintenancePlan,
  org: Organization,
  customerEmail?: string | null
): Promise<string> {
  const stripe = getStripe();
  const recurring = INTERVAL_MAP[plan.billing_interval] || INTERVAL_MAP.monthly;
  const price = await stripe.prices.create({
    unit_amount: Math.round(plan.price * 100),
    currency: "usd",
    recurring,
    product_data: { name: `${org.name} — ${plan.plan_type} (${plan.billing_interval})` },
  });
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: price.id, quantity: 1 }],
    customer_email: customerEmail || undefined,
    success_url: `${appUrl()}/i/plan-success`,
    cancel_url: `${appUrl()}/i/plan-canceled`,
    metadata: { plan_id: plan.id, org_id: plan.org_id },
    subscription_data: { metadata: { plan_id: plan.id, org_id: plan.org_id } },
  });
  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  return session.url;
}
