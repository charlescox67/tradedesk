"use client";

/* TODO: redesign — job dispatch controls (status / tech / schedule / en-route) */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { JOB_STATUSES, type Job, type Profile } from "@/lib/types";

export default function JobActions({ job, techs }: { job: Job; techs: Profile[] }) {
  const router = useRouter();
  const [status, setStatus] = useState(job.status);
  const [tech, setTech] = useState(job.assigned_tech_id || "");
  const [scheduledAt, setScheduledAt] = useState(
    job.scheduled_at ? toLocalInputValue(job.scheduled_at) : ""
  );
  const [eta, setEta] = useState("20");
  const [msg, setMsg] = useState("");
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);

  async function patch(fields: Record<string, unknown>) {
    setBusy(true);
    setMsg("");
    setWarning("");
    const res = await fetch(`/api/jobs/${job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Update failed");
      return;
    }
    if (json.warning) setWarning(json.warning);
    setMsg("Saved.");
    router.refresh();
  }

  async function sendEnRoute() {
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/jobs/${job.id}/en-route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eta_minutes: Number(eta) || 20 }),
    });
    const json = await res.json();
    setBusy(false);
    setMsg(res.ok ? "“On the way” text sent." : json.error || "Send failed");
    router.refresh();
  }

  return (
    <div className="card flex flex-col gap-3">
      <h2 className="font-semibold">Dispatch</h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="label">Status</label>
          <select
            className="input"
            value={status}
            disabled={busy}
            onChange={(e) => {
              setStatus(e.target.value as Job["status"]);
              patch({ status: e.target.value });
            }}
          >
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>{s.replace("_", " ")}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Assigned tech</label>
          <select
            className="input"
            value={tech}
            disabled={busy}
            onChange={(e) => {
              setTech(e.target.value);
              patch({ assigned_tech_id: e.target.value || null });
            }}
          >
            <option value="">— unassigned —</option>
            {techs.map((t) => (
              <option key={t.id} value={t.id}>{t.full_name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Scheduled</label>
          <div className="flex gap-1">
            <input
              className="input"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                patch({ scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null })
              }
            >
              Set
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-end gap-2 border-t border-gray-100 pt-3">
        <div>
          <label className="label">ETA (min)</label>
          <input className="input w-24" type="number" min="1" value={eta} onChange={(e) => setEta(e.target.value)} />
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={sendEnRoute}>
          Send “tech en route” text
        </button>
      </div>

      {warning && <p className="text-sm text-amber-600">⚠ {warning}</p>}
      {msg && <p className="text-sm text-gray-500">{msg}</p>}
    </div>
  );
}

/** ISO → value usable by <input type="datetime-local"> (local time, minutes). */
function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
