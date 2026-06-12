"use client";

/* TODO: redesign */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Customer, Profile } from "@/lib/types";

export default function JobForm({ customers, techs }: { customers: Customer[]; techs: Profile[] }) {
  const router = useRouter();
  const [form, setForm] = useState({
    customer_id: customers[0]?.id || "",
    description: "",
    job_type: "",
    address: "",
    scheduled_at: "",
    assigned_tech_id: "",
    total_amount: "",
    lat: "",
    lng: "",
  });
  const [warning, setWarning] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setWarning("");
    const res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        scheduled_at: form.scheduled_at ? new Date(form.scheduled_at).toISOString() : null,
        assigned_tech_id: form.assigned_tech_id || null,
        total_amount: form.total_amount ? Number(form.total_amount) : 0,
        lat: form.lat ? Number(form.lat) : null,
        lng: form.lng ? Number(form.lng) : null,
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error || "Failed to create job");
      return;
    }
    // Double-booking warnings don't block — the owner decides.
    if (json.warning) {
      setWarning(json.warning);
      setTimeout(() => router.push(`/jobs/${json.job.id}`), 1500);
    } else {
      router.push(`/jobs/${json.job.id}`);
    }
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card flex max-w-lg flex-col gap-3">
      <div>
        <label className="label">Customer</label>
        <select className="input" required value={form.customer_id} onChange={(e) => set("customer_id", e.target.value)}>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Description</label>
        <textarea className="input" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Job type</label>
          <input className="input" placeholder="repair, install…" value={form.job_type} onChange={(e) => set("job_type", e.target.value)} />
        </div>
        <div>
          <label className="label">Est. amount ($)</label>
          <input className="input" type="number" step="0.01" min="0" value={form.total_amount} onChange={(e) => set("total_amount", e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label">Address</label>
        <input className="input" value={form.address} onChange={(e) => set("address", e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Lat (optional, for routing)</label>
          <input className="input" type="number" step="any" value={form.lat} onChange={(e) => set("lat", e.target.value)} />
        </div>
        <div>
          <label className="label">Lng (optional)</label>
          <input className="input" type="number" step="any" value={form.lng} onChange={(e) => set("lng", e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Scheduled</label>
          <input className="input" type="datetime-local" value={form.scheduled_at} onChange={(e) => set("scheduled_at", e.target.value)} />
        </div>
        <div>
          <label className="label">Assign tech</label>
          <select className="input" value={form.assigned_tech_id} onChange={(e) => set("assigned_tech_id", e.target.value)}>
            <option value="">— unassigned —</option>
            {techs.map((t) => (
              <option key={t.id} value={t.id}>{t.full_name}</option>
            ))}
          </select>
        </div>
      </div>
      {warning && <p className="text-sm text-amber-600">⚠ {warning} (saved anyway — redirecting)</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn btn-primary justify-center" disabled={busy || !form.customer_id}>
        {busy ? "Saving…" : "Create job"}
      </button>
    </form>
  );
}
