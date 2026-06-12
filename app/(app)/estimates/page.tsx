/* TODO: redesign */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { PageHeader, StatusBadge, Empty } from "@/components/ui";
import { fmtDate, money, shortId } from "@/lib/utils";
import type { EstimateWithCustomer } from "@/lib/types";

export default async function EstimatesPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const { data } = await ctx.supabase
    .from("estimates")
    .select("*, customers(id, name)")
    .order("created_at", { ascending: false })
    .limit(200);
  const estimates = (data || []) as EstimateWithCustomer[];

  return (
    <div>
      <PageHeader title="Estimates" action={{ href: "/estimates/new", label: "+ New estimate" }} />
      {estimates.length === 0 ? (
        <Empty text="No estimates yet." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-basic">
            <thead>
              <tr><th>#</th><th>Customer</th><th>Total</th><th>Status</th><th>Sent</th><th>Follow-up</th></tr>
            </thead>
            <tbody>
              {estimates.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Link className="text-blue-600 underline" href={`/estimates/${e.id}`}>
                      {shortId(e.id)}
                    </Link>
                  </td>
                  <td>{e.customers?.name || "—"}</td>
                  <td>{money(e.total)}</td>
                  <td><StatusBadge status={e.status} /></td>
                  <td>{fmtDate(e.sent_at)}</td>
                  <td>{e.followup_sent_at ? `sent ${fmtDate(e.followup_sent_at)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
