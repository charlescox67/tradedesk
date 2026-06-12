import type { SupabaseClient } from "@supabase/supabase-js";
import type { Customer, Estimate, Invoice, Job, Organization } from "@/lib/types";
import { recordRevenue } from "@/lib/leads";

export const DEFAULT_DUE_DAYS = 14;

/**
 * Idempotently create a DRAFT invoice for a job (used by the job_completed
 * automation and by "convert estimate → invoice"). Line items come from the
 * job's accepted estimate when one exists, otherwise a single line from the
 * job itself.
 *
 * Returns the invoice (existing or new), or null if nothing billable.
 */
export async function ensureDraftInvoiceForJob(
  db: SupabaseClient,
  org: Organization,
  job: Job
): Promise<Invoice | null> {
  // Idempotency: any invoice already on this job means we're done.
  const { data: existing } = await db
    .from("invoices")
    .select("*")
    .eq("job_id", job.id)
    .limit(1)
    .maybeSingle();
  if (existing) return existing as Invoice;

  const { data: est } = await db
    .from("estimates")
    .select("*")
    .eq("job_id", job.id)
    .eq("status", "accepted")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const estimate = est as Estimate | null;

  let fields: Pick<Invoice, "line_items" | "subtotal" | "tax_rate" | "tax" | "total">;
  if (estimate) {
    fields = {
      line_items: estimate.line_items,
      subtotal: estimate.subtotal,
      tax_rate: estimate.tax_rate,
      tax: estimate.tax,
      total: estimate.total,
    };
  } else if (job.total_amount > 0) {
    fields = {
      line_items: [{ description: job.description || job.job_type || "Service", qty: 1, unit_price: job.total_amount }],
      subtotal: job.total_amount,
      tax_rate: 0,
      tax: 0,
      total: job.total_amount,
    };
  } else {
    return null; // nothing to bill — owner can create one by hand
  }

  const { data: created, error } = await db
    .from("invoices")
    .insert({
      org_id: org.id,
      job_id: job.id,
      customer_id: job.customer_id,
      estimate_id: estimate?.id || null,
      ...fields,
      status: "draft",
      due_at: new Date(Date.now() + DEFAULT_DUE_DAYS * 86_400_000).toISOString(),
    })
    .select("*")
    .single();
  if (error) {
    console.error("[billing] draft invoice create failed:", error);
    return null;
  }
  return created as Invoice;
}

/**
 * The ONE place an invoice becomes paid (Stripe webhook + manual mark-paid).
 * Updates the invoice, flips the job to paid, and records lead-source revenue.
 * Idempotent: a second call on a paid invoice is a no-op.
 */
export async function markInvoicePaid(db: SupabaseClient, invoiceId: string): Promise<boolean> {
  const { data } = await db.from("invoices").select("*").eq("id", invoiceId).maybeSingle();
  const invoice = data as Invoice | null;
  if (!invoice) return false;
  if (invoice.status === "paid") return true;

  await db
    .from("invoices")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", invoice.id);

  await db.from("jobs").update({ status: "paid" }).eq("id", invoice.job_id);

  const { data: cust } = await db
    .from("customers")
    .select("*")
    .eq("id", invoice.customer_id)
    .maybeSingle();
  if (cust) {
    await recordRevenue(db, invoice.org_id, cust as Customer, invoice.total);
  }
  return true;
}
