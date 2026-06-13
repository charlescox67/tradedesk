"use client";

/* TODO: redesign — public booking form (embeddable on the business's website) */
import { useState } from "react";
import Turnstile from "@/components/turnstile";

export default function BookingForm({ orgId, orgName }: { orgId: string; orgName: string }) {
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    description: "",
    preferred_at: "",
    website: "", // honeypot — humans never see it, bots fill it
  });
  const [captchaToken, setCaptchaToken] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    setError("");
    const res = await fetch("/api/public/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        org_id: orgId,
        ...form,
        preferred_at: form.preferred_at ? new Date(form.preferred_at).toISOString() : null,
        captcha_token: captchaToken || undefined,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Something went wrong — please call us instead.");
      setState("idle");
      return;
    }
    setState("done");
  }

  if (state === "done") {
    return (
      <div className="rounded bg-green-50 p-4 text-green-800">
        <p className="font-semibold">Request received — thank you!</p>
        <p className="mt-1 text-sm">
          {orgName} will confirm your appointment shortly{form.phone ? " by text" : ""}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div>
        <label className="label">Your name *</label>
        <input className="input" required maxLength={120} value={form.name} onChange={(e) => set("name", e.target.value)} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Phone *</label>
          <input className="input" type="tel" required maxLength={30} value={form.phone} onChange={(e) => set("phone", e.target.value)} />
        </div>
        <div>
          <label className="label">Email</label>
          <input className="input" type="email" maxLength={200} value={form.email} onChange={(e) => set("email", e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label">Service address</label>
        <input className="input" maxLength={300} value={form.address} onChange={(e) => set("address", e.target.value)} />
      </div>
      <div>
        <label className="label">What do you need done? *</label>
        <textarea className="input" required rows={3} maxLength={2000} value={form.description} onChange={(e) => set("description", e.target.value)} />
      </div>
      <div>
        <label className="label">Preferred date &amp; time</label>
        <input className="input" type="datetime-local" value={form.preferred_at} onChange={(e) => set("preferred_at", e.target.value)} />
      </div>

      {/* Honeypot: visually hidden, tab-skipped. Bots that fill it get dropped. */}
      <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set("website", e.target.value)} />
        </label>
      </div>

      <Turnstile onToken={setCaptchaToken} />

      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn btn-primary justify-center" disabled={state === "busy"}>
        {state === "busy" ? "Sending…" : "Request appointment"}
      </button>
    </form>
  );
}
