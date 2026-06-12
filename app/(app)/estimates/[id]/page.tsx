/* TODO: redesign — estimate detail */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import EstimateActions from "@/components/estimate-actions";
import { StatusBadge } from "@/components/ui";
import { fmtDate, money, publicUrl, shortId } from "@/lib/utils";
import type { Customer, Estimate } from "@/lib/types";

export default async function EstimateDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const { data } = await ctx.supabase
    .from("estimates")
    .select("*, customers(*)")
    .eq("id", params.id)
    .maybeSingle();
  if (!data) notFound();
  const { customers: customer, ...estimate } = data as Estimate & { customers: Customer | null };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Estimate {shortId(estimate.id)}</h1>
        <StatusBadge status={estimate.status} />
        {customer && (
          <Link href={`/customers/${customer.id}`} className="text-sm text-blue-600 underline">
            {customer.name} →
          </Link>
        )}
        <Link href={`/jobs/${estimate.job_id}`} className="text-sm text-blue-600 underline">
          job →
        </Link>
      </div>

      <div className="card text-sm">
        <table className="table-basic">
          <thead>
            <tr><th>Description</th><th>Qty</th><th>Unit</th><th>Total</th></tr>
          </thead>
          <tbody>
            {(estimate.line_items as Estimate["line_items"]).map((li, i) => (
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
          <div>Subtotal: {money(estimate.subtotal)}</div>
          <div>Tax ({estimate.tax_rate}%): {money(estimate.tax)}</div>
          <div className="text-base font-bold">Total: {money(estimate.total)}</div>
        </div>
        <div className="mt-2 text-xs text-gray-400">
          Sent: {fmtDate(estimate.sent_at)} · Expires: {fmtDate(estimate.expires_at)} · Public link:{" "}
          <a className="text-blue-600 underline" href={publicUrl(`/e/${estimate.id}`)} target="_blank">
            {publicUrl(`/e/${estimate.id}`)}
          </a>
        </div>
      </div>

      <EstimateActions estimate={estimate as Estimate} />
    </div>
  );
}
