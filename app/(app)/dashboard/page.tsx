/* TODO: redesign — dashboard home */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { StatusBadge, Empty } from "@/components/ui";
import { fmtDateTime, money, daysAgo, zonedDayBounds } from "@/lib/utils";
import type {
  EstimateWithCustomer,
  InvoiceWithCustomer,
  JobWithCustomer,
  LeadSource,
  MaintenancePlan,
  Profile,
} from "@/lib/types";

const MRR_FACTOR: Record<string, number> = { monthly: 1, quarterly: 1 / 3, seasonal: 1 / 6, annual: 1 / 12 };

export default async function DashboardPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase, org } = ctx;

  const { start, end } = zonedDayBounds(org.timezone);

  // Independent queries — fire them all at once.
  const [todayJobsQ, overdueQ, openEstimatesQ, plansQ, sourcesQ, techsQ] = await Promise.all([
    supabase
      .from("jobs")
      .select("*, customers(id, name, phone)")
      .gte("scheduled_at", start.toISOString())
      .lt("scheduled_at", end.toISOString())
      .order("scheduled_at"),
    supabase
      .from("invoices")
      .select("*, customers(id, name)")
      .in("status", ["overdue", "sent"])
      .lte("due_at", new Date().toISOString())
      .order("due_at"),
    supabase
      .from("estimates")
      .select("*, customers(id, name)")
      .eq("status", "sent")
      .order("sent_at"),
    supabase.from("maintenance_plans").select("*").eq("status", "active"),
    supabase.from("lead_sources").select("*").order("total_revenue", { ascending: false }),
    supabase.from("profiles").select("*"),
  ]);

  const todayJobs = (todayJobsQ.data || []) as JobWithCustomer[];
  const overdue = (overdueQ.data || []) as InvoiceWithCustomer[];
  const openEstimates = (openEstimatesQ.data || []) as EstimateWithCustomer[];
  const plans = (plansQ.data || []) as MaintenancePlan[];
  const sources = (sourcesQ.data || []) as LeadSource[];
  const techs = new Map(((techsQ.data || []) as Profile[]).map((t) => [t.id, t.full_name]));

  const mrr = plans.reduce((sum, p) => sum + p.price * (MRR_FACTOR[p.billing_interval] || 1), 0);
  const overdueTotal = overdue.reduce((s, i) => s + i.total, 0);
  const totalLeads = sources.reduce((s, x) => s + x.total_leads, 0);
  const totalConverted = sources.reduce((s, x) => s + x.converted_leads, 0);

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Dashboard</h1>

      {/* Stat row */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Jobs today" value={String(todayJobs.length)} />
        <Stat label="Overdue invoices" value={`${overdue.length} · ${money(overdueTotal)}`} />
        <Stat label="Maintenance MRR" value={`${money(mrr)} · ${plans.length} plans`} />
        <Stat
          label="Lead conversion"
          value={totalLeads ? `${Math.round((totalConverted / totalLeads) * 100)}% of ${totalLeads}` : "no data"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Today's jobs */}
        <section className="card">
          <h2 className="mb-2 font-semibold">
            Today&apos;s jobs <Link href="/jobs" className="ml-2 text-xs font-normal text-blue-600 underline">all jobs →</Link>
          </h2>
          {todayJobs.length === 0 ? (
            <Empty text="Nothing scheduled today." />
          ) : (
            <table className="table-basic">
              <thead>
                <tr><th>Time</th><th>Customer</th><th>Tech</th><th>Status</th></tr>
              </thead>
              <tbody>
                {todayJobs.map((j) => (
                  <tr key={j.id}>
                    <td>{fmtDateTime(j.scheduled_at)}</td>
                    <td><Link className="text-blue-600 underline" href={`/jobs/${j.id}`}>{j.customers?.name || "—"}</Link></td>
                    <td>{j.assigned_tech_id ? techs.get(j.assigned_tech_id) || "—" : "unassigned"}</td>
                    <td><StatusBadge status={j.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Overdue invoices */}
        <section className="card">
          <h2 className="mb-2 font-semibold">
            Overdue invoices <Link href="/invoices" className="ml-2 text-xs font-normal text-blue-600 underline">all invoices →</Link>
          </h2>
          {overdue.length === 0 ? (
            <Empty text="Nothing overdue. Nice." />
          ) : (
            <table className="table-basic">
              <thead>
                <tr><th>Customer</th><th>Total</th><th>Days late</th><th></th></tr>
              </thead>
              <tbody>
                {overdue.slice(0, 8).map((i) => (
                  <tr key={i.id}>
                    <td>{i.customers?.name || "—"}</td>
                    <td>{money(i.total)}</td>
                    <td className="text-red-600">{i.due_at ? daysAgo(i.due_at) : "—"}</td>
                    <td><Link className="text-blue-600 underline" href={`/invoices/${i.id}`}>view</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Estimates awaiting response */}
        <section className="card">
          <h2 className="mb-2 font-semibold">
            Estimates awaiting response <Link href="/estimates" className="ml-2 text-xs font-normal text-blue-600 underline">all →</Link>
          </h2>
          {openEstimates.length === 0 ? (
            <Empty text="No estimates out for signature." />
          ) : (
            <table className="table-basic">
              <thead>
                <tr><th>Customer</th><th>Total</th><th>Sent</th><th>Followed up</th></tr>
              </thead>
              <tbody>
                {openEstimates.slice(0, 8).map((e) => (
                  <tr key={e.id}>
                    <td><Link className="text-blue-600 underline" href={`/estimates/${e.id}`}>{e.customers?.name || "—"}</Link></td>
                    <td>{money(e.total)}</td>
                    <td>{e.sent_at ? `${daysAgo(e.sent_at)}d ago` : "—"}</td>
                    <td>{e.followup_sent_at ? "yes" : "not yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Lead snapshot */}
        <section className="card">
          <h2 className="mb-2 font-semibold">
            Lead sources <Link href="/lead-sources" className="ml-2 text-xs font-normal text-blue-600 underline">details →</Link>
          </h2>
          {sources.length === 0 ? (
            <Empty text="No lead sources tracked yet." />
          ) : (
            <table className="table-basic">
              <thead>
                <tr><th>Source</th><th>Leads</th><th>Conv.</th><th>Revenue</th></tr>
              </thead>
              <tbody>
                {sources.slice(0, 6).map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{s.total_leads}</td>
                    <td>{s.total_leads ? Math.round((s.converted_leads / s.total_leads) * 100) : 0}%</td>
                    <td>{money(s.total_revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card">
      <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
      <div className="mt-1 text-lg font-bold">{value}</div>
    </div>
  );
}
