"use client";

/* TODO: redesign */
import { useState } from "react";
import { useRouter } from "next/navigation";
import LineItemsEditor from "@/components/line-items-editor";
import type { Customer, Job, LineItem } from "@/lib/types";

export default function EstimateForm({
  customers,
  jobs,
  defaultTaxRate,
  presetCustomerId,
  presetJobId,
}: {
  customers: Customer[];
  jobs: Pick<Job, "id" | "customer_id" | "description" | "job_type" | "status">[];
  defaultTaxRate: number;
  presetCustomerId?: string;
  presetJobId?: string;
}) {
  const router = useRouter();
  const [customerId, setCustomerId] = useState(presetCustomerId || customers[0]?.id || "");
  const [jobId, setJobId] = useState(presetJobId || "");
  const [items, setItems] = useState<LineItem[]>([{ description: "", qty: 1, unit_price: 0 }]);
  const [taxRate, setTaxRate] = useState(defaultTaxRate);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const customerJobs = jobs.filter((j) => j.customer_id === customerId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/estimates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: customerId,
        job_id: jobId || null, // no job selected → API creates one
        line_items: items.filter((li) => li.description.trim()),
        tax_rate: taxRate,
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error || "Failed to create estimate");
      return;
    }
    router.push(`/estimates/${json.estimate.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card flex max-w-3xl flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Customer</label>
          <select
            className="input"
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              setJobId("");
            }}
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Job (blank = create one from this estimate)</label>
          <select className="input" value={jobId} onChange={(e) => setJobId(e.target.value)}>
            <option value="">— new job —</option>
            {customerJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {(j.description || j.job_type || "job").slice(0, 60)} ({j.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      <LineItemsEditor items={items} taxRate={taxRate} onChange={setItems} onTaxChange={setTaxRate} />

      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn btn-primary justify-center" disabled={busy || !customerId}>
        {busy ? "Saving…" : "Create estimate (draft)"}
      </button>
    </form>
  );
}
