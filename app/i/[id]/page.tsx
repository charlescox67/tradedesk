/* TODO: redesign — public invoice page with Pay button */
import { createAdminSupabase } from "@/lib/supabase/admin";
import { money, fmtDate } from "@/lib/utils";
import type { Customer, Invoice, Organization } from "@/lib/types";

export const dynamic = "force-dynamic";

type PublicInvoice = Invoice & { customers: Customer | null; organizations: Organization | null };

export default async function PublicInvoicePage({ params }: { params: { id: string } }) {
  // Stripe subscription checkout bounce-backs reuse this route with sentinel ids.
  if (params.id === "plan-success") {
    return <Shell title="You're all set!">Your maintenance plan is active. Thanks for subscribing!</Shell>;
  }
  if (params.id === "plan-canceled") {
    return <Shell title="Checkout canceled">No charge was made. Contact the business if you&apos;d like to try again.</Shell>;
  }

  let invoice: PublicInvoice | null = null;
  try {
    const admin = createAdminSupabase();
    const { data } = await admin
      .from("invoices")
      .select("*, customers(*), organizations(*)")
      .eq("id", params.id)
      .maybeSingle();
    invoice = data as PublicInvoice | null;
  } catch (err) {
    console.error("[public invoice] lookup failed:", err);
  }

  if (!invoice || !invoice.organizations) {
    return <Shell title="Invoice not found">This link may be invalid. Please contact the business.</Shell>;
  }
  const org = invoice.organizations;

  return (
    <Shell title={`Invoice from ${org.name}`}>
      <p className="mb-4 text-sm text-gray-600">
        For {invoice.customers?.name || "you"} · due {fmtDate(invoice.due_at)}
      </p>

      <table className="table-basic mb-4">
        <thead>
          <tr><th>Description</th><th>Qty</th><th>Unit</th><th>Total</th></tr>
        </thead>
        <tbody>
          {invoice.line_items.map((li, i) => (
            <tr key={i}>
              <td>{li.description}</td>
              <td>{li.qty}</td>
              <td>{money(li.unit_price)}</td>
              <td>{money(li.qty * li.unit_price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mb-6 text-right text-sm">
        <div>Subtotal: {money(invoice.subtotal)}</div>
        <div>Tax: {money(invoice.tax)}</div>
        <div className="text-lg font-bold">Total: {money(invoice.total)}</div>
      </div>

      {invoice.status === "paid" ? (
        <p className="rounded bg-green-50 p-3 text-green-700">✓ Paid {fmtDate(invoice.paid_at)} — thank you!</p>
      ) : invoice.stripe_payment_link ? (
        <a href={invoice.stripe_payment_link} className="btn btn-primary">
          Pay {money(invoice.total)} online →
        </a>
      ) : (
        <p className="text-sm text-gray-500">
          Online payment isn&apos;t set up for this invoice — contact {org.name}
          {org.phone ? ` at ${org.phone}` : ""} to pay.
        </p>
      )}

      <p className="mt-8 text-xs text-gray-400">
        {org.name}
        {org.phone ? ` · ${org.phone}` : ""}
        {org.address ? ` · ${org.address}` : ""}
      </p>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-2xl font-bold">{title}</h1>
      <div className="card">{children}</div>
    </main>
  );
}
