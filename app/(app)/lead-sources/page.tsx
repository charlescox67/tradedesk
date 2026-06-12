/* TODO: redesign — lead attribution dashboard */
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { Empty } from "@/components/ui";
import { money } from "@/lib/utils";
import type { LeadSource } from "@/lib/types";

export default async function LeadSourcesPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const { data } = await ctx.supabase
    .from("lead_sources")
    .select("*")
    .order("total_revenue", { ascending: false });
  const sources = (data || []) as LeadSource[];
  const maxRevenue = Math.max(1, ...sources.map((s) => s.total_revenue));

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold">Lead Sources</h1>
      <p className="mb-4 text-sm text-gray-500">
        Which marketing actually converts. Set a lead source on each customer; conversions and revenue
        are recorded automatically when their invoices get paid.
      </p>

      {sources.length === 0 ? (
        <Empty text="Nothing tracked yet. Add a lead source when creating customers — missed-call leads are tagged automatically." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-basic">
            <thead>
              <tr>
                <th>Source</th>
                <th>Leads</th>
                <th>Converted</th>
                <th>Conversion rate</th>
                <th>Revenue</th>
                <th className="w-1/3">Revenue (relative)</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => {
                const rate = s.total_leads ? Math.round((s.converted_leads / s.total_leads) * 100) : 0;
                const barWidth = Math.round((s.total_revenue / maxRevenue) * 100);
                return (
                  <tr key={s.id}>
                    <td className="font-medium">{s.name}</td>
                    <td>{s.total_leads}</td>
                    <td>{s.converted_leads}</td>
                    <td>{rate}%</td>
                    <td>{money(s.total_revenue)}</td>
                    <td>
                      <div className="h-4 w-full rounded bg-gray-100">
                        <div className="h-4 rounded bg-blue-500" style={{ width: `${barWidth}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
