"use client";

/* TODO: redesign */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Customer } from "@/lib/types";

export default function MaintenanceForm({ customers }: { customers: Customer[] }) {
  const router = useRouter();
  const [form, setForm] = useState({
    customer_id: customers[0]?.id || "",
    plan_type: "Seasonal tune-up",
    billing_interval: "monthly",
    price: "29",
    next_service_at: "",
    create_stripe_subscription: false,
  });
  const [msg, setMsg] = useState("");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [busy, setBusy] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    setCheckoutUrl("");
    const res = await fetch("/api/maintenance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        price: Number(form.price) || 0,
        next_service_at: form.next_service_at ? new Date(form.next_service_at).toISOString() : null,
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Failed to create plan");
      return;
    }
    if (json.checkout_url) {
      setCheckoutUrl(json.checkout_url);
      setMsg("Plan created. Send the customer this Stripe checkout link to start autopay:");
    } else {
      setMsg("Plan created.");
    }
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card flex max-w-lg flex-col gap-3">
      <h2 className="font-semibold">New maintenance plan</h2>
      <div>
        <label className="label">Customer</label>
        <select className="input" value={form.customer_id} onChange={(e) => set("customer_id", e.target.value)}>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Plan</label>
          <input className="input" value={form.plan_type} onChange={(e) => set("plan_type", e.target.value)} />
        </div>
        <div>
          <label className="label">Billing</label>
          <select
            className="input"
            value={form.billing_interval}
            onChange={(e) => set("billing_interval", e.target.value)}
          >
            <option value="monthly">monthly</option>
            <option value="quarterly">quarterly</option>
            <option value="seasonal">seasonal (2×/yr)</option>
            <option value="annual">annual</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Price per bill ($)</label>
          <input className="input" type="number" min="0" step="0.01" value={form.price} onChange={(e) => set("price", e.target.value)} />
        </div>
        <div>
          <label className="label">Next service</label>
          <input
            className="input"
            type="date"
            value={form.next_service_at}
            onChange={(e) => set("next_service_at", e.target.value)}
          />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={form.create_stripe_subscription}
          onChange={(e) => set("create_stripe_subscription", e.target.checked)}
        />
        Create Stripe subscription checkout link (autopay)
      </label>
      {msg && <p className="text-sm text-gray-600">{msg}</p>}
      {checkoutUrl && (
        <a href={checkoutUrl} target="_blank" className="break-all text-sm text-blue-600 underline">
          {checkoutUrl}
        </a>
      )}
      <button className="btn btn-primary justify-center" disabled={busy || !form.customer_id}>
        {busy ? "Saving…" : "Create plan"}
      </button>
    </form>
  );
}
