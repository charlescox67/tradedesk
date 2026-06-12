/* TODO: redesign — public estimate page (capability link: the uuid IS the access token) */
import EstimateRespond from "@/components/estimate-respond";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { money, fmtDate } from "@/lib/utils";
import type { Customer, Estimate, Organization } from "@/lib/types";

export const dynamic = "force-dynamic";

type PublicEstimate = Estimate & { customers: Customer | null; organizations: Organization | null };

export default async function PublicEstimatePage({ params }: { params: { id: string } }) {
  let estimate: PublicEstimate | null = null;
  try {
    const admin = createAdminSupabase();
    const { data } = await admin
      .from("estimates")
      .select("*, customers(*), organizations(*)")
      .eq("id", params.id)
      .maybeSingle();
    estimate = data as PublicEstimate | null;
  } catch (err) {
    console.error("[public estimate] lookup failed:", err);
  }

  if (!estimate || !estimate.organizations) {
    return <Shell title="Estimate not found">This link may have expired. Please contact the business.</Shell>;
  }

  const org = estimate.organizations;
  const expired =
    estimate.status === "expired" ||
    (estimate.expires_at && new Date(estimate.expires_at).getTime() < Date.now());

  return (
    <Shell title={`Estimate from ${org.name}`}>
      <p className="mb-4 text-sm text-gray-600">
        Prepared for {estimate.customers?.name || "you"} · {fmtDate(estimate.created_at)}
        {estimate.expires_at && <> · valid through {fmtDate(estimate.expires_at)}</>}
      </p>

      <table className="table-basic mb-4">
        <thead>
          <tr><th>Description</th><th>Qty</th><th>Unit</th><th>Total</th></tr>
        </thead>
        <tbody>
          {estimate.line_items.map((li, i) => (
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
        <div>Subtotal: {money(estimate.subtotal)}</div>
        <div>Tax: {money(estimate.tax)}</div>
        <div className="text-lg font-bold">Total: {money(estimate.total)}</div>
      </div>

      {estimate.status === "accepted" && (
        <p className="rounded bg-green-50 p-3 text-green-700">
          ✓ You accepted this estimate. {org.name} will be in touch to schedule the work.
        </p>
      )}
      {estimate.status === "declined" && (
        <p className="rounded bg-gray-100 p-3 text-gray-600">You declined this estimate.</p>
      )}
      {expired && estimate.status === "sent" && (
        <p className="rounded bg-amber-50 p-3 text-amber-700">
          This estimate has expired — contact {org.name} for an updated quote.
        </p>
      )}
      {estimate.status === "sent" && !expired && <EstimateRespond estimateId={estimate.id} />}
      {estimate.status === "draft" && (
        <p className="text-sm text-gray-400">This estimate hasn&apos;t been finalized yet.</p>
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
