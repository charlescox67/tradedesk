"use client";

/* TODO: redesign — message composer with AI draft assist */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Channel, Customer } from "@/lib/types";

export default function Composer({ customer }: { customer: Customer }) {
  const router = useRouter();
  const canSms = Boolean(customer.phone);
  const canEmail = Boolean(customer.email);
  const [channel, setChannel] = useState<Channel>(canSms ? "sms" : "email");
  const [body, setBody] = useState("");
  const [subject, setSubject] = useState("");
  const [instruction, setInstruction] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function draftWithAI() {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/ai/draft-reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer_id: customer.id, channel, instruction }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "AI draft failed");
      return;
    }
    setBody(json.draft); // owner edits before sending — AI never auto-sends
  }

  async function send() {
    if (!body.trim()) return;
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer_id: customer.id, channel, body, subject: subject || undefined }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Send failed");
      return;
    }
    setBody("");
    setMsg("Sent.");
    router.refresh();
  }

  if (!canSms && !canEmail) {
    return <p className="text-sm text-amber-600">Add a phone or email to this customer to message them.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-gray-500">Send via:</span>
        <button
          className={`btn ${channel === "sms" ? "btn-primary" : ""}`}
          disabled={!canSms}
          onClick={() => setChannel("sms")}
          title={canSms ? "" : "no phone on file"}
        >
          SMS
        </button>
        <button
          className={`btn ${channel === "email" ? "btn-primary" : ""}`}
          disabled={!canEmail}
          onClick={() => setChannel("email")}
          title={canEmail ? "" : "no email on file"}
        >
          Email
        </button>
      </div>

      {channel === "email" && (
        <input
          className="input"
          placeholder="Subject (optional)"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
      )}

      <textarea
        className="input"
        rows={4}
        placeholder={channel === "sms" ? "Text message…" : "Email body…"}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />

      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input max-w-xs"
          placeholder="AI hint, e.g. “ask to reschedule to Friday”"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
        />
        <button className="btn" onClick={draftWithAI} disabled={busy}>
          ✨ Draft reply (AI)
        </button>
        <button className="btn btn-primary ml-auto" onClick={send} disabled={busy || !body.trim()}>
          {busy ? "…" : "Send"}
        </button>
      </div>
      {msg && <p className="text-sm text-gray-500">{msg}</p>}
    </div>
  );
}
