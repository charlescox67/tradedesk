/* TODO: redesign — customer detail: profile + jobs + unified comms thread */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import Composer from "@/components/composer";
import { StatusBadge, Empty } from "@/components/ui";
import { fmtDateTime, money } from "@/lib/utils";
import type { Customer, Job, Message } from "@/lib/types";

export default async function CustomerDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase } = ctx;

  const { data: custRow } = await supabase
    .from("customers")
    .select("*")
    .eq("id", params.id)
    .maybeSingle();
  if (!custRow) notFound();
  const customer = custRow as Customer;

  const [{ data: messageRows }, { data: jobRows }] = await Promise.all([
    supabase
      .from("messages")
      .select("*")
      .eq("customer_id", customer.id)
      .order("sent_at", { ascending: true })
      .limit(200),
    supabase
      .from("jobs")
      .select("*")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false }),
  ]);
  const messages = (messageRows || []) as Message[];
  const jobs = (jobRows || []) as Job[];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_minmax(360px,480px)]">
      {/* Left: profile + jobs */}
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-xl font-bold">{customer.name}</h1>
          <div className="mt-1 text-sm text-gray-600">
            {customer.phone || "no phone"} · {customer.email || "no email"}
          </div>
          <div className="text-sm text-gray-600">{customer.address || ""}</div>
          <div className="mt-1 text-sm">
            <span className="text-gray-500">Source:</span> {customer.lead_source || "—"} ·{" "}
            <span className="text-gray-500">LTV:</span> {money(customer.lifetime_value)}
          </div>
          {customer.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{customer.notes}</p>}
        </div>

        <div className="card">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Jobs</h2>
            <Link href="/jobs/new" className="text-sm text-blue-600 underline">+ new job</Link>
          </div>
          {jobs.length === 0 ? (
            <Empty text="No jobs for this customer yet." />
          ) : (
            <table className="table-basic">
              <thead>
                <tr><th>Job</th><th>Status</th><th>Scheduled</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td>
                      <Link className="text-blue-600 underline" href={`/jobs/${j.id}`}>
                        {j.description || j.job_type || "job"}
                      </Link>
                    </td>
                    <td><StatusBadge status={j.status} /></td>
                    <td>{fmtDateTime(j.scheduled_at)}</td>
                    <td>{j.total_amount ? money(j.total_amount) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right: the unified thread (SMS + email in one log) */}
      <div className="card flex max-h-[80vh] flex-col">
        <h2 className="mb-2 font-semibold">Conversation</h2>
        <div className="mb-3 flex flex-1 flex-col gap-2 overflow-y-auto">
          {messages.length === 0 && <Empty text="No messages yet — say hi below." />}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`max-w-[85%] rounded p-2 text-sm ${
                m.direction === "outbound" ? "self-end bg-blue-50" : "self-start bg-gray-100"
              }`}
            >
              <div className="mb-0.5 flex items-center gap-2 text-[10px] uppercase tracking-wide text-gray-400">
                <span>{m.channel}</span>
                <span>{fmtDateTime(m.sent_at)}</span>
                {m.status === "failed" && <span className="font-bold text-red-500">failed</span>}
              </div>
              {m.subject && <div className="text-xs font-semibold">{m.subject}</div>}
              <div className="whitespace-pre-wrap">{m.body}</div>
            </div>
          ))}
        </div>
        <Composer customer={customer} />
      </div>
    </div>
  );
}
