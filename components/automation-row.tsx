"use client";

/* TODO: redesign — one automation rule: toggle + timing + template editor */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Automation } from "@/lib/types";

const TIMING_FIELD: Partial<Record<Automation["trigger_type"], { key: "days_after" | "repeat_days" | "days_ahead"; label: string }>> = {
  estimate_sent_no_response: { key: "days_after", label: "Days after sending" },
  invoice_overdue: { key: "repeat_days", label: "Re-remind every (days)" },
  maintenance_due: { key: "days_ahead", label: "Days before service" },
};

export default function AutomationRow({ automation }: { automation: Automation }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(automation.enabled);
  const [template, setTemplate] = useState(automation.config.template || "");
  const timing = TIMING_FIELD[automation.trigger_type];
  const [timingValue, setTimingValue] = useState(
    timing ? String(automation.config[timing.key] ?? "") : ""
  );
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(patch: { enabled?: boolean; config?: Record<string, unknown> }) {
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/automations/${automation.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Save failed");
      return;
    }
    setMsg("Saved.");
    router.refresh();
  }

  const hasTemplate = automation.config.action !== "create_invoice_draft";

  return (
    <div className="card flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-semibold">{automation.name || automation.trigger_type}</div>
          <div className="text-xs text-gray-500">
            trigger: {automation.trigger_type} · action: {automation.config.action || "send_both"}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy}
            onChange={(e) => {
              setEnabled(e.target.checked);
              save({ enabled: e.target.checked });
            }}
          />
          {enabled ? "On" : "Off"}
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {timing && (
          <div>
            <label className="label">{timing.label}</label>
            <input
              className="input w-28"
              type="number"
              min="0"
              value={timingValue}
              onChange={(e) => setTimingValue(e.target.value)}
            />
          </div>
        )}
        {hasTemplate && (
          <div className="min-w-[260px] flex-1">
            <label className="label">
              Template — variables: {"{{customer_name}} {{company}} {{amount}} {{link}} {{job_description}} {{service_date}} {{plan_type}}"}
            </label>
            <textarea className="input" rows={2} value={template} onChange={(e) => setTemplate(e.target.value)} />
          </div>
        )}
        {(timing || hasTemplate) && (
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              save({
                config: {
                  ...(hasTemplate && template ? { template } : {}),
                  ...(timing && timingValue !== "" ? { [timing.key]: Number(timingValue) } : {}),
                },
              })
            }
          >
            Save
          </button>
        )}
      </div>
      {msg && <p className="text-xs text-gray-400">{msg}</p>}
    </div>
  );
}
