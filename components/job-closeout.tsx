"use client";

/* TODO: redesign — job documentation: notes, checklist, photos, AI summary */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { ChecklistItem, Job } from "@/lib/types";

export default function JobCloseout({ job, orgId }: { job: Job; orgId: string }) {
  const router = useRouter();
  const [notes, setNotes] = useState(job.notes || "");
  const [checklist, setChecklist] = useState<ChecklistItem[]>(job.checklist || []);
  const [newItem, setNewItem] = useState("");
  const [summary, setSummary] = useState("");
  const [caption, setCaption] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function patch(fields: Record<string, unknown>) {
    const res = await fetch(`/api/jobs/${job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    });
    if (!res.ok) {
      const j = await res.json();
      setMsg(j.error || "Save failed");
      return false;
    }
    router.refresh();
    return true;
  }

  function toggleItem(idx: number) {
    const next = checklist.map((c, i) => (i === idx ? { ...c, done: !c.done } : c));
    setChecklist(next);
    patch({ checklist: next });
  }

  function addItem() {
    if (!newItem.trim()) return;
    const next = [...checklist, { text: newItem.trim(), done: false }];
    setChecklist(next);
    setNewItem("");
    patch({ checklist: next });
  }

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg("");
    // Client → Supabase Storage directly (RLS on storage.objects scopes the
    // org folder), then record the row through the API.
    const supabase = createBrowserSupabase();
    const path = `${orgId}/${job.id}/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
    const { error: upErr } = await supabase.storage.from("job-photos").upload(path, file);
    if (upErr) {
      setMsg(`Upload failed: ${upErr.message}`);
      setBusy(false);
      return;
    }
    const res = await fetch(`/api/jobs/${job.id}/photos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storage_path: path, caption }),
    });
    setBusy(false);
    setCaption("");
    if (!res.ok) {
      const j = await res.json();
      setMsg(j.error || "Failed to record photo");
      return;
    }
    setMsg("Photo uploaded.");
    router.refresh();
    e.target.value = "";
  }

  async function generateSummary() {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/ai/job-summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: job.id }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "AI summary failed");
      return;
    }
    setSummary(json.summary);
  }

  return (
    <div className="card flex flex-col gap-4">
      <h2 className="font-semibold">Closeout</h2>

      {/* Notes */}
      <div>
        <label className="label">Technician notes</label>
        <textarea className="input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button className="btn mt-1" onClick={() => patch({ notes }).then((ok) => ok && setMsg("Notes saved."))}>
          Save notes
        </button>
      </div>

      {/* Checklist */}
      <div>
        <label className="label">Completion checklist</label>
        <ul className="mb-2 flex flex-col gap-1">
          {checklist.map((c, i) => (
            <li key={i} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={c.done} onChange={() => toggleItem(i)} />
              <span className={c.done ? "text-gray-400 line-through" : ""}>{c.text}</span>
            </li>
          ))}
          {checklist.length === 0 && <li className="text-sm text-gray-400">No checklist items yet.</li>}
        </ul>
        <div className="flex gap-1">
          <input
            className="input"
            placeholder="Add checklist item…"
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addItem())}
          />
          <button className="btn" onClick={addItem}>Add</button>
        </div>
      </div>

      {/* Photos */}
      <div>
        <label className="label">Add photo</label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input max-w-xs"
            placeholder="Caption (optional)"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
          <input type="file" accept="image/*" onChange={uploadPhoto} disabled={busy} className="text-sm" />
        </div>
      </div>

      {/* AI summary */}
      <div className="border-t border-gray-100 pt-3">
        <button className="btn" onClick={generateSummary} disabled={busy}>
          {busy ? "Working…" : "✨ Generate customer-facing summary (AI)"}
        </button>
        {summary && (
          <div className="mt-2">
            <textarea className="input" rows={6} value={summary} onChange={(e) => setSummary(e.target.value)} />
            <button
              className="btn mt-1"
              onClick={() =>
                patch({ notes: notes ? `${notes}\n\n--- Customer summary ---\n${summary}` : summary }).then(
                  (ok) => ok && setMsg("Summary appended to notes.")
                )
              }
            >
              Append to notes
            </button>
          </div>
        )}
      </div>

      {msg && <p className="text-sm text-gray-500">{msg}</p>}
    </div>
  );
}
