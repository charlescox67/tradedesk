import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { verifyStripeSignature } from "@/lib/stripe";
import { markInvoicePaid } from "@/lib/billing";

export const dynamic = "force-dynamic";
export const runtime = "nodejs"; // crypto + raw-body handling

/**
 * Stripe webhook.
 *
 * SECURITY: signature is verified with a MANUAL HMAC over the RAW body
 * (lib/stripe.ts → verifyStripeSignature) — we never parse JSON before the
 * signature check, and we never re-serialize.
 *
 * Events handled:
 *   checkout.session.completed (mode=payment)      → invoice paid
 *   checkout.session.completed (mode=subscription) → maintenance plan active
 *   customer.subscription.deleted                  → maintenance plan canceled
 *
 * Always 200 after a valid signature so Stripe doesn't retry forever on our
 * internal hiccups; real processing failures are logged.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe webhook] STRIPE_WEBHOOK_SECRET not set");
    return NextResponse.json({ error: "webhook not configured" }, { status: 500 });
  }

  // 1. RAW body first — the signature covers these exact bytes.
  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature");
  const check = verifyStripeSignature(rawBody, signature, secret);
  if (!check.valid) {
    console.warn("[stripe webhook] rejected:", check.reason);
    return NextResponse.json({ error: `invalid signature: ${check.reason}` }, { status: 400 });
  }

  // 2. Only now is the payload trustworthy.
  let event: { type: string; data: { object: Record<string, unknown> } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  try {
    const admin = createAdminSupabase();
    const obj = event.data.object;

    switch (event.type) {
      case "checkout.session.completed": {
        const mode = obj.mode as string;
        const metadata = (obj.metadata || {}) as Record<string, string>;

        if (mode === "payment") {
          // Match by metadata.invoice_id (payment-link metadata is copied to
          // the session) with a fallback lookup by payment link id.
          let invoiceId = metadata.invoice_id || null;
          if (!invoiceId && obj.payment_link) {
            const { data } = await admin
              .from("invoices")
              .select("id")
              .eq("stripe_payment_link_id", obj.payment_link as string)
              .maybeSingle();
            invoiceId = data?.id || null;
          }
          if (invoiceId) {
            await markInvoicePaid(admin, invoiceId);
            console.log(`[stripe webhook] invoice ${invoiceId} paid`);
          } else {
            console.warn("[stripe webhook] payment session with no matching invoice", obj.id);
          }
        }

        if (mode === "subscription" && metadata.plan_id) {
          await admin
            .from("maintenance_plans")
            .update({
              stripe_subscription_id: (obj.subscription as string) || null,
              status: "active",
            })
            .eq("id", metadata.plan_id);
          console.log(`[stripe webhook] plan ${metadata.plan_id} subscription active`);
        }
        break;
      }

      case "customer.subscription.deleted": {
        const subId = obj.id as string;
        const metadata = (obj.metadata || {}) as Record<string, string>;
        const query = admin.from("maintenance_plans").update({ status: "canceled" });
        if (metadata.plan_id) {
          await query.eq("id", metadata.plan_id);
        } else {
          await query.eq("stripe_subscription_id", subId);
        }
        console.log(`[stripe webhook] subscription ${subId} canceled`);
        break;
      }

      default:
        // Unhandled event types are fine — we only subscribed to what we need.
        break;
    }
  } catch (err) {
    console.error("[stripe webhook] processing error:", err);
    // Signature was valid; report received to avoid infinite retries.
  }

  return NextResponse.json({ received: true });
}
