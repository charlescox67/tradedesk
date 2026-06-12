/* TODO: redesign — jobs list / day view */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { StatusBadge, PageHeader, Empty } from "@/components/ui";
import { fmtDateTime, money, nearestNeighborOrder, zonedDayBounds } from "@/lib/utils";
import type { JobWithCustomer, Profile } from "@/lib/types";

export default async function JobsPage({
  searchParams,
}: {
  searchParams: { day?: string; tech?: string; route?: string };
}) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase, org } = ctx;

  const showToday = searchParams.day === "today";
  const techFilter = searchParams.tech || "";
  const routeMode = searchParams.route === "1";

  let query = supabase
    .from("jobs")
    .select("*, customers(id, name, phone)")
    .order("scheduled_at", { ascending: true, nullsFirst: false })
    .limit(200);

  if (showToday) {
    const { start, end } = zonedDayBounds(org.timezone);
    query = query.gte("scheduled_at", start.toISOString()).lt("scheduled_at", end.toISOString());
  }
  if (techFilter) query = query.eq("assigned_tech_id", techFilter);

  const [{ data: jobRows }, { data: techRows }] = await Promise.all([
    query,
    supabase.from("profiles").select("*"),
  ]);

  let jobs = (jobRows || []) as JobWithCustomer[];
  const techs = (techRows || []) as Profile[];
  const techName = new Map(techs.map((t) => [t.id, t.full_name]));

  // Route-order suggestion: greedy nearest-neighbor over jobs that have
  // coordinates; jobs without coords keep their time order at the end.
  if (routeMode && showToday) {
    jobs = nearestNeighborOrder(jobs, (j) => ({ lat: j.lat, lng: j.lng }));
  }

  const scheduled = jobs.filter((j) => j.scheduled_at);
  const unscheduled = jobs.filter((j) => !j.scheduled_at);

  const baseParams = (over: Record<string, string>) => {
    const p = new URLSearchParams();
    if (showToday) p.set("day", "today");
    if (techFilter) p.set("tech", techFilter);
    if (routeMode) p.set("route", "1");
    Object.entries(over).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    const s = p.toString();
    return s ? `/jobs?${s}` : "/jobs";
  };

  return (
    <div>
      <PageHeader title="Jobs" action={{ href: "/jobs/new", label: "+ New job" }} />

      {/* Filters */}
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Link href={baseParams({ day: "" , route: ""})} className={`btn ${!showToday ? "btn-primary" : ""}`}>
          Upcoming
        </Link>
        <Link href={baseParams({ day: "today" })} className={`btn ${showToday ? "btn-primary" : ""}`}>
          Today
        </Link>
        {showToday && (
          <Link href={baseParams({ route: routeMode ? "" : "1" })} className="btn" title="Orders today's jobs by drive proximity (needs lat/lng on jobs)">
            {routeMode ? "✓ Route order" : "Suggest route order"}
          </Link>
        )}
        <span className="ml-2 text-gray-500">Tech:</span>
        <Link href={baseParams({ tech: "" })} className={`underline ${!techFilter ? "font-bold" : "text-blue-600"}`}>
          all
        </Link>
        {techs.map((t) => (
          <Link
            key={t.id}
            href={baseParams({ tech: t.id })}
            className={`underline ${techFilter === t.id ? "font-bold" : "text-blue-600"}`}
          >
            {t.full_name}
          </Link>
        ))}
      </div>

      {scheduled.length === 0 && unscheduled.length === 0 ? (
        <Empty text="No jobs yet — create one or wait for the missed-call text-back to catch a lead." />
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="table-basic">
              <thead>
                <tr>
                  {routeMode && <th>#</th>}
                  <th>When</th>
                  <th>Customer</th>
                  <th>Job</th>
                  <th>Tech</th>
                  <th>Status</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {scheduled.map((j, idx) => (
                  <tr key={j.id}>
                    {routeMode && <td>{idx + 1}</td>}
                    <td className="whitespace-nowrap">{fmtDateTime(j.scheduled_at)}</td>
                    <td>
                      <Link className="text-blue-600 underline" href={`/jobs/${j.id}`}>
                        {j.customers?.name || "—"}
                      </Link>
                      <div className="text-xs text-gray-400">{j.address || ""}</div>
                    </td>
                    <td className="max-w-[240px] truncate">{j.description || j.job_type || "—"}</td>
                    <td>{j.assigned_tech_id ? techName.get(j.assigned_tech_id) || "—" : <span className="text-amber-600">unassigned</span>}</td>
                    <td><StatusBadge status={j.status} /></td>
                    <td>{j.total_amount ? money(j.total_amount) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {unscheduled.length > 0 && (
            <div className="card mt-4 overflow-x-auto">
              <h2 className="mb-2 text-sm font-semibold text-gray-600">Unscheduled / leads</h2>
              <table className="table-basic">
                <thead>
                  <tr><th>Customer</th><th>Job</th><th>Status</th><th>Created</th></tr>
                </thead>
                <tbody>
                  {unscheduled.map((j) => (
                    <tr key={j.id}>
                      <td>
                        <Link className="text-blue-600 underline" href={`/jobs/${j.id}`}>
                          {j.customers?.name || "—"}
                        </Link>
                      </td>
                      <td className="max-w-[300px] truncate">{j.description || j.job_type || "—"}</td>
                      <td><StatusBadge status={j.status} /></td>
                      <td>{fmtDateTime(j.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
