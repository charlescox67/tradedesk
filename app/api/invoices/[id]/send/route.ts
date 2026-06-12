import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { sendCustomerMessage } from "@/lib/messaging";
import { createInvoicePaymentLink, stripeConfigured } from "@/lib/stripe";
import { money, publicUrl } from "@/lib/utils";
import type { Customer, Invoice } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Send an invoice: ensure a Stripe payment link exists (when Stripe is
 * configured), then deliver email + SMS pointing at the public invoice page.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const { data } = await supabase
      .from("invoices")
      .select("*, customers(*)")
      .eq("id", params.id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    const { customers: customer, ...invoiceRow } = data as Invoice & { customers: Customer | null };
    let invoice = invoiceRow as Invoice;
    if (!customer) return NextResponse.json({ error: "Invoice has no customer" }, { status: 400 });
    if (invoice.status === "paid") {
      return NextResponse.json({ error: "Invoice is already paid" }, { status: 400 });
    }

    // Lazily create the Stripe payment link on first send.
    if (!invoice.stripe_payment_link && stripeConfigured() && invoice.total > 0) {
      try {
        const link = await createInvoicePaymentLink(invoice, org);
        const { data: updated } = await supabase
          .from("invoices")
          .update({ stripe_payment_link: link.url, stripe_payment_link_id: link.id })
          .eq("id", invoice.id)
          .select("*")
          .single();
        if (updated) invoice = updated as Invoice;
      } catch (err) {
        // Stripe being down shouldn't block sending — the public page degrades.
        console.error("[api/invoices/:id/send] payment link failed:", err);
      }
    }

    const pageLink = publicUrl(`/i/${invoice.id}`);
    const body =
      `Hi ${customer.name.split(" ")[0]}, your invoice from ${org.name} for ${money(invoice.total)} is ready. ` +
      `View and pay online: ${pageLink}`;

    let sent = false;
    if (customer.email) {
      const r = await sendCustomerMessage(supabase, {
        org, customer, channel: "email", body,
        subject: `Invoice from ${org.name} — ${money(invoice.total)}`,
        jobId: invoice.job_id,
      });
      sent = sent || r.ok;
    }
    if (customer.phone) {
      const r = await sendCustomerMessage(supabase, {
        org, customer, channel: "sms", body, jobId: invoice.job_id,
      });
      sent = sent || r.ok;
    }
    if (!sent) {
      return NextResponse.json(
        { error: "Could not deliver on any channel (check customer contact info + provider env vars)" },
        { status: 502 }
      );
    }

    await supabase
      .from("invoices")
      .update({ status: "sent", sent_at: invoice.sent_at || new Date().toISOString() })
      .eq("id", invoice.id);
    await supabase
      .from("jobs")
      .update({ status: "invoiced" })
      .eq("id", invoice.job_id)
      .in("status", ["completed", "in_progress", "scheduled", "quoted"]);

    return NextResponse.json({ ok: true, payment_link: invoice.stripe_payment_link, page: pageLink });
  } catch (err) {
    console.error("[api/invoices/:id/send] failed:", err);
    return NextResponse.json({ error: "Failed to send invoice" }, { status: 500 });
  }
}
