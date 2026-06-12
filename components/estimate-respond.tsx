"use client";

/* TODO: redesign — customer-facing accept/decline buttons */
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function EstimateRespond({ estimateId }: { estimateId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function respond(response: "accepted" | "declined") {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/public/estimates/respond", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estimate_id: estimateId, response }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Something went wrong — please contact the business directly.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-3">
        <button className="btn btn-primary" disabled={busy} onClick={() => respond("accepted")}>
          ✓ Accept estimate
        </button>
        <button className="btn" disabled={busy} onClick={() => respond("declined")}>
          Decline
        </button>
      </div>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </div>
  );
}
