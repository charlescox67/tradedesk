"use client";

/* TODO: redesign — send / mark accepted / convert to invoice */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Estimate } from "@/lib/types";

export default function EstimateActions({ estimate }: { estimate: Estimate }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(path: string, init?: RequestInit): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setMsg("");
    const res = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg((json.error as string) || "Request failed");
      return null;
    }
    router.refresh();
    return json;
  }

  async function send() {
    const r = await call(`/api/estimates/${estimate.id}/send`, { method: "POST" });
    if (r) setMsg("Estimate sent to customer (email + SMS where available).");
  }

  async function setStatus(status: string) {
    const r = await call(`/api/estimates/${estimate.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (r) setMsg(`Marked ${status}.`);
  }

  async function convert() {
    const r = await call("/api/invoices", {
      method: "POST",
      body: JSON.stringify({ estimate_id: estimate.id }),
    });
    if (r && r.invoice) {
      router.push(`/invoices/${(r.invoice as { id: string }).id}`);
    }
  }

  return (
    <div className="card flex flex-col gap-2">
      <h2 className="font-semibold">Actions</h2>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={send} disabled={busy}>
          {estimate.status === "draft" ? "Send to customer" : "Re-send"}
        </button>
        {estimate.status === "sent" && (
          <>
            <button className="btn" onClick={() => setStatus("accepted")} disabled={busy}>
              Mark accepted
            </button>
            <button className="btn" onClick={() => setStatus("declined")} disabled={busy}>
              Mark declined
            </button>
          </>
        )}
        {estimate.status === "accepted" && (
          <button className="btn btn-primary" onClick={convert} disabled={busy}>
            Convert to invoice →
          </button>
        )}
      </div>
      <p className="text-xs text-gray-400">
        Customers can accept/decline themselves from the public link — sending shares{" "}
        <code>/e/{estimate.id.slice(0, 8)}…</code>
      </p>
      {msg && <p className="text-sm text-gray-500">{msg}</p>}
    </div>
  );
}
