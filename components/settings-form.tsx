"use client";

/* TODO: redesign — org settings + team management */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Organization, Profile } from "@/lib/types";

export function OrgSettingsForm({ org, canEdit }: { org: Organization; canEdit: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState({
    name: org.name,
    trade_type: org.trade_type,
    timezone: org.timezone,
    phone: org.phone || "",
    twilio_phone: org.twilio_phone || "",
    address: org.address || "",
    email: org.email || "",
    default_tax_rate: String(org.default_tax_rate ?? 0),
    google_review_url: org.google_review_url || "",
    facebook_review_url: org.facebook_review_url || "",
  });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/org", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, default_tax_rate: Number(form.default_tax_rate) || 0 }),
    });
    const json = await res.json();
    setBusy(false);
    setMsg(res.ok ? "Saved." : json.error || "Save failed");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card flex flex-col gap-3">
      <h2 className="font-semibold">Business</h2>
      {!canEdit && <p className="text-xs text-amber-600">Only owners/admins can edit settings.</p>}
      <fieldset disabled={!canEdit || busy} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Business name</label>
            <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div>
            <label className="label">Trade</label>
            <input className="input" value={form.trade_type} onChange={(e) => set("trade_type", e.target.value)} />
          </div>
          <div>
            <label className="label">Timezone (IANA)</label>
            <input className="input" value={form.timezone} onChange={(e) => set("timezone", e.target.value)} />
          </div>
          <div>
            <label className="label">Default tax rate (%)</label>
            <input className="input" type="number" step="0.01" min="0" value={form.default_tax_rate} onChange={(e) => set("default_tax_rate", e.target.value)} />
          </div>
          <div>
            <label className="label">Owner phone (missed calls forward here)</label>
            <input className="input" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
          <div>
            <label className="label">Twilio number (your business line)</label>
            <input className="input" placeholder="+15551234567" value={form.twilio_phone} onChange={(e) => set("twilio_phone", e.target.value)} />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </div>
          <div>
            <label className="label">Address</label>
            <input className="input" value={form.address} onChange={(e) => set("address", e.target.value)} />
          </div>
          <div>
            <label className="label">Google review URL</label>
            <input className="input" placeholder="https://g.page/r/…/review" value={form.google_review_url} onChange={(e) => set("google_review_url", e.target.value)} />
          </div>
          <div>
            <label className="label">Facebook review URL</label>
            <input className="input" value={form.facebook_review_url} onChange={(e) => set("facebook_review_url", e.target.value)} />
          </div>
        </div>
        <button className="btn btn-primary self-start">{busy ? "Saving…" : "Save settings"}</button>
      </fieldset>
      {msg && <p className="text-sm text-gray-500">{msg}</p>}
    </form>
  );
}

export function TeamSection({ team, isOwner }: { team: Profile[]; isOwner: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", password: "", full_name: "", role: "tech" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Failed to add teammate");
      return;
    }
    setMsg(`Added ${form.email} — share the password with them out-of-band.`);
    setForm({ email: "", password: "", full_name: "", role: "tech" });
    router.refresh();
  }

  return (
    <div className="card flex flex-col gap-3">
      <h2 className="font-semibold">Team</h2>
      <table className="table-basic">
        <thead>
          <tr><th>Name</th><th>Role</th><th>Phone</th></tr>
        </thead>
        <tbody>
          {team.map((t) => (
            <tr key={t.id}>
              <td>{t.full_name}</td>
              <td>{t.role}</td>
              <td>{t.phone || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {isOwner && (
        <form onSubmit={invite} className="flex flex-col gap-2 border-t border-gray-100 pt-3">
          <div className="text-sm font-medium">Add a tech / admin</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="input" placeholder="Full name" required value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} />
            <input className="input" type="email" placeholder="Email" required value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            <input className="input" type="text" placeholder="Temp password (8+ chars)" required minLength={8} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
            <select className="input" value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>
              <option value="tech">tech</option>
              <option value="admin">admin</option>
            </select>
          </div>
          <button className="btn self-start" disabled={busy}>{busy ? "Adding…" : "Add teammate"}</button>
        </form>
      )}
      {msg && <p className="text-sm text-gray-500">{msg}</p>}
    </div>
  );
}
