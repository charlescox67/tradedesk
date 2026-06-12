"use client";

/* TODO: redesign — send invoice / mark paid */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Invoice } from "@/lib/types";

export default function InvoiceActions({ invoice }: { invoice: Invoice }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(path: string, init?: RequestInit) {
    setBusy(true);
    setMsg("");
    const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...init });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Request failed");
      return null;
    }
    router.refresh();
    return json;
  }

  return (
    <div className="card flex flex-col gap-2">
      <h2 className="font-semibold">Actions</h2>
      <div className="flex flex-wrap gap-2">
        {invoice.status !== "paid" && (
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              const r = await call(`/api/invoices/${invoice.id}/send`, { method: "POST" });
              if (r) setMsg("Invoice sent with payment link.");
            }}
          >
            {invoice.status === "draft" ? "Send with payment link" : "Re-send"}
          </button>
        )}
        {invoice.status !== "paid" && (
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              const r = await call(`/api/invoices/${invoice.id}`, {
                method: "PATCH",
                body: JSON.stringify({ status: "paid" }),
              });
              if (r) setMsg("Marked paid (cash/check).");
            }}
          >
            Mark paid manually
          </button>
        )}
      </div>
      {invoice.stripe_payment_link && (
        <p className="text-xs text-gray-500">
          Stripe link:{" "}
          <a className="text-blue-600 underline" href={invoice.stripe_payment_link} target="_blank">
            {invoice.stripe_payment_link}
          </a>
        </p>
      )}
      {msg && <p className="text-sm text-gray-500">{msg}</p>}
    </div>
  );
}
