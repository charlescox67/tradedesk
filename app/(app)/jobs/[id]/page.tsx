/* TODO: redesign — job detail */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import JobActions from "@/components/job-actions";
import JobCloseout from "@/components/job-closeout";
import { StatusBadge } from "@/components/ui";
import { fmtDateTime, money, shortId } from "@/lib/utils";
import type { Customer, Estimate, Invoice, Job, JobPhoto, Profile } from "@/lib/types";

export default async function JobDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase } = ctx;

  const { data: jobRow } = await supabase
    .from("jobs")
    .select("*, customers(*)")
    .eq("id", params.id)
    .maybeSingle();
  if (!jobRow) notFound();
  const { customers: customer, ...job } = jobRow as Job & { customers: Customer | null };

  const [{ data: techRows }, { data: estimateRows }, { data: invoiceRows }, { data: photoRows }] =
    await Promise.all([
      supabase.from("profiles").select("*").order("full_name"),
      supabase.from("estimates").select("*").eq("job_id", job.id).order("created_at", { ascending: false }),
      supabase.from("invoices").select("*").eq("job_id", job.id).order("created_at", { ascending: false }),
      supabase.from("job_photos").select("*").eq("job_id", job.id).order("created_at", { ascending: false }),
    ]);

  const photos = (photoRows || []) as JobPhoto[];
  // Bucket is private — generate short-lived signed URLs for display.
  const signed = await Promise.all(
    photos.map(async (p) => {
      const { data } = await supabase.storage.from("job-photos").createSignedUrl(p.storage_path, 3600);
      return { ...p, url: data?.signedUrl || null };
    })
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Job {shortId(job.id)}</h1>
        <StatusBadge status={job.status} />
        {customer && (
          <Link href={`/customers/${customer.id}`} className="text-sm text-blue-600 underline">
            {customer.name} →
          </Link>
        )}
      </div>

      <div className="card text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          <div><span className="text-gray-500">Description:</span> {job.description || "—"}</div>
          <div><span className="text-gray-500">Type:</span> {job.job_type || "—"}</div>
          <div><span className="text-gray-500">Address:</span> {job.address || customer?.address || "—"}</div>
          <div><span className="text-gray-500">Scheduled:</span> {fmtDateTime(job.scheduled_at)}</div>
          <div><span className="text-gray-500">Amount:</span> {job.total_amount ? money(job.total_amount) : "—"}</div>
          <div><span className="text-gray-500">Customer phone:</span> {customer?.phone || "—"}</div>
        </div>
      </div>

      <JobActions job={job as Job} techs={(techRows || []) as Profile[]} />

      {/* Linked paperwork */}
      <div className="card text-sm">
        <h2 className="mb-2 font-semibold">Estimates &amp; invoices</h2>
        <div className="flex flex-col gap-1">
          {((estimateRows || []) as Estimate[]).map((e) => (
            <div key={e.id} className="flex items-center gap-2">
              <StatusBadge status={e.status} />
              <Link href={`/estimates/${e.id}`} className="text-blue-600 underline">
                Estimate {shortId(e.id)}
              </Link>
              <span>{money(e.total)}</span>
            </div>
          ))}
          {((invoiceRows || []) as Invoice[]).map((i) => (
            <div key={i.id} className="flex items-center gap-2">
              <StatusBadge status={i.status} />
              <Link href={`/invoices/${i.id}`} className="text-blue-600 underline">
                Invoice {shortId(i.id)}
              </Link>
              <span>{money(i.total)}</span>
            </div>
          ))}
          {(estimateRows || []).length === 0 && (invoiceRows || []).length === 0 && (
            <p className="text-gray-400">
              None yet —{" "}
              <Link href={`/estimates/new?job=${job.id}&customer=${job.customer_id}`} className="text-blue-600 underline">
                create an estimate
              </Link>
            </p>
          )}
        </div>
      </div>

      <JobCloseout job={job as Job} orgId={ctx.org.id} />

      {/* Photos */}
      {signed.length > 0 && (
        <div className="card">
          <h2 className="mb-2 font-semibold">Photos</h2>
          <div className="flex flex-wrap gap-3">
            {signed.map((p) => (
              <figure key={p.id} className="w-40">
                {p.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt={p.caption || "job photo"} className="h-28 w-40 rounded border object-cover" />
                ) : (
                  <div className="flex h-28 w-40 items-center justify-center rounded border text-xs text-gray-400">
                    unavailable
                  </div>
                )}
                {p.caption && <figcaption className="mt-1 text-xs text-gray-500">{p.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
