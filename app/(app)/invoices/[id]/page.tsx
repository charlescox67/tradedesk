/* TODO: redesign — invoice detail */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import InvoiceActions from "@/components/invoice-actions";
import { StatusBadge } from "@/components/ui";
import { fmtDate, money, publicUrl, shortId } from "@/lib/utils";
import type { Customer, Invoice } from "@/lib/types";

export default async function InvoiceDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const { data } = await ctx.supabase
    .from("invoices")
    .select("*, customers(*)")
    .eq("id", params.id)
    .maybeSingle();
  if (!data) notFound();
  const { customers: customer, ...invoice } = data as Invoice & { customers: Customer | null };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Invoice {shortId(invoice.id)}</h1>
        <StatusBadge status={invoice.status} />
        {customer && (
          <Link href={`/customers/${customer.id}`} className="text-sm text-blue-600 underline">
            {customer.name} →
          </Link>
        )}
        <Link href={`/jobs/${invoice.job_id}`} className="text-sm text-blue-600 underline">
          job →
        </Link>
      </div>

      <div className="card text-sm">
        <table className="table-basic">
          <thead>
            <tr><th>Description</th><th>Qty</th><th>Unit</th><th>Total</th></tr>
          </thead>
          <tbody>
            {(invoice.line_items as Invoice["line_items"]).map((li, i) => (
              <tr key={i}>
                <td>{li.description}</td>
                <td>{li.qty}</td>
                <td>{money(li.unit_price)}</td>
                <td>{money(li.qty * li.unit_price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 text-right">
          <div>Subtotal: {money(invoice.subtotal)}</div>
          <div>Tax ({invoice.tax_rate}%): {money(invoice.tax)}</div>
          <div className="text-base font-bold">Total: {money(invoice.total)}</div>
        </div>
        <div className="mt-2 text-xs text-gray-400">
          Due: {fmtDate(invoice.due_at)} · Sent: {fmtDate(invoice.sent_at)} · Last reminder:{" "}
          {fmtDate(invoice.last_reminder_at)} · Public link:{" "}
          <a className="text-blue-600 underline" href={publicUrl(`/i/${invoice.id}`)} target="_blank">
            {publicUrl(`/i/${invoice.id}`)}
          </a>
        </div>
      </div>

      <InvoiceActions invoice={invoice as Invoice} />
    </div>
  );
}
