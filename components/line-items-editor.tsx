"use client";

/* TODO: redesign — shared line-item editor (estimates + invoices) */
import { useState } from "react";
import type { LineItem } from "@/lib/types";
import { calcTotals, money } from "@/lib/utils";

export default function LineItemsEditor({
  items,
  taxRate,
  onChange,
  onTaxChange,
}: {
  items: LineItem[];
  taxRate: number;
  onChange: (items: LineItem[]) => void;
  onTaxChange: (rate: number) => void;
}) {
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");

  const totals = calcTotals(items, taxRate);

  function update(idx: number, patch: Partial<LineItem>) {
    onChange(items.map((li, i) => (i === idx ? { ...li, ...patch } : li)));
  }

  // "replace 3-ton AC condenser + new lineset" → suggested labor/material lines.
  async function generate() {
    if (!aiText.trim()) return;
    setAiBusy(true);
    setAiError("");
    const res = await fetch("/api/ai/line-items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: aiText }),
    });
    const json = await res.json();
    setAiBusy(false);
    if (!res.ok) {
      setAiError(json.error || "AI generation failed");
      return;
    }
    onChange([...items.filter((li) => li.description), ...json.items]);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded border border-dashed border-gray-300 p-3">
        <label className="label">Describe the job → AI drafts line items (rough prices — edit them!)</label>
        <div className="flex gap-2">
          <input
            className="input"
            placeholder="e.g. replace 3-ton AC condenser + new lineset"
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
          />
          <button type="button" className="btn whitespace-nowrap" onClick={generate} disabled={aiBusy}>
            {aiBusy ? "Thinking…" : "✨ Generate"}
          </button>
        </div>
        {aiError && <p className="mt-1 text-sm text-red-600">{aiError}</p>}
      </div>

      <table className="table-basic">
        <thead>
          <tr>
            <th className="w-full">Description</th>
            <th>Qty</th>
            <th>Unit $</th>
            <th>Total</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((li, i) => (
            <tr key={i}>
              <td>
                <input className="input" value={li.description} onChange={(e) => update(i, { description: e.target.value })} />
              </td>
              <td>
                <input
                  className="input w-16"
                  type="number"
                  min="0"
                  step="0.5"
                  value={li.qty}
                  onChange={(e) => update(i, { qty: Number(e.target.value) })}
                />
              </td>
              <td>
                <input
                  className="input w-24"
                  type="number"
                  min="0"
                  step="0.01"
                  value={li.unit_price}
                  onChange={(e) => update(i, { unit_price: Number(e.target.value) })}
                />
              </td>
              <td className="whitespace-nowrap">{money(li.qty * li.unit_price)}</td>
              <td>
                <button type="button" className="text-red-500" onClick={() => onChange(items.filter((_, x) => x !== i))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        className="btn self-start"
        onClick={() => onChange([...items, { description: "", qty: 1, unit_price: 0 }])}
      >
        + Add line
      </button>

      <div className="flex items-center justify-end gap-4 text-sm">
        <span>Subtotal: <strong>{money(totals.subtotal)}</strong></span>
        <span className="flex items-center gap-1">
          Tax %
          <input
            className="input w-20"
            type="number"
            min="0"
            step="0.01"
            value={taxRate}
            onChange={(e) => onTaxChange(Number(e.target.value))}
          />
        </span>
        <span>Tax: <strong>{money(totals.tax)}</strong></span>
        <span className="text-base">Total: <strong>{money(totals.total)}</strong></span>
      </div>
    </div>
  );
}
