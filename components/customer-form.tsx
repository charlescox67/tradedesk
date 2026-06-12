"use client";

/* TODO: redesign — new-customer form with AI lead parsing */
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CustomerForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    lead_source: "",
    notes: "",
  });
  const [leadText, setLeadText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [parsing, setParsing] = useState(false);

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // Paste a voicemail transcript / FB message → Claude fills the form.
  async function parseWithAI() {
    if (!leadText.trim()) return;
    setParsing(true);
    setError("");
    const res = await fetch("/api/ai/parse-lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: leadText }),
    });
    const json = await res.json();
    setParsing(false);
    if (!res.ok) {
      setError(json.error || "AI parsing failed");
      return;
    }
    const lead = json.lead;
    setForm((f) => ({
      ...f,
      name: lead.name || f.name,
      phone: lead.phone || f.phone,
      email: lead.email || f.email,
      address: lead.address || f.address,
      lead_source: lead.source || f.lead_source,
      notes: lead.description ? `${f.notes ? f.notes + "\n" : ""}${lead.description}` : f.notes,
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error || "Failed to create customer");
      return;
    }
    router.push(`/customers/${json.customer.id}`);
    router.refresh();
  }

  return (
    <div className="flex max-w-lg flex-col gap-4">
      <div className="card">
        <label className="label">Paste a lead (voicemail transcript, FB message, email…)</label>
        <textarea className="input" rows={3} value={leadText} onChange={(e) => setLeadText(e.target.value)} />
        <button className="btn mt-2" onClick={parseWithAI} disabled={parsing || !leadText.trim()}>
          {parsing ? "Parsing…" : "✨ Parse with AI → fill form"}
        </button>
      </div>

      <form onSubmit={submit} className="card flex flex-col gap-3">
        <div>
          <label className="label">Name</label>
          <input className="input" required value={form.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Phone</label>
            <input className="input" placeholder="+15551234567" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label">Address</label>
          <input className="input" value={form.address} onChange={(e) => set("address", e.target.value)} />
        </div>
        <div>
          <label className="label">Lead source (google, referral, facebook…)</label>
          <input className="input" value={form.lead_source} onChange={(e) => set("lead_source", e.target.value)} />
        </div>
        <div>
          <label className="label">Notes</label>
          <textarea className="input" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn btn-primary justify-center" disabled={busy}>
          {busy ? "Saving…" : "Create customer"}
        </button>
      </form>
    </div>
  );
}
