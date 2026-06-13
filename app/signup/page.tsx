"use client";

/* TODO: redesign */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/client";
import Turnstile from "@/components/turnstile";

const TRADES = ["hvac", "plumbing", "electrical", "lawn_care", "general"];

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    org_name: "",
    trade_type: "hvac",
    full_name: "",
    email: "",
    password: "",
  });
  const [captchaToken, setCaptchaToken] = useState("");
  const [error, setError] = useState("");
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const supabase = createBrowserSupabase();
    // The handle_new_user trigger (SUPABASE_SETUP.md) reads this metadata and
    // creates the organization + owner profile + default automations.
    const { data, error } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        data: {
          full_name: form.full_name,
          org_name: form.org_name,
          trade_type: form.trade_type,
        },
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    if (data.session) {
      router.push("/dashboard");
      router.refresh();
    } else {
      // Email confirmation is enabled on the Supabase project.
      setNeedsConfirm(true);
      setBusy(false);
    }
  }

  if (needsConfirm) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
        <div className="card">
          <h1 className="mb-2 text-xl font-bold">Check your email</h1>
          <p className="text-sm text-gray-600">
            We sent a confirmation link to <strong>{form.email}</strong>. Click it, then{" "}
            <Link href="/login" className="text-blue-600 underline">
              sign in
            </Link>
            .
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <h1 className="mb-4 text-2xl font-bold">Create your business</h1>
      <form onSubmit={onSubmit} className="card flex flex-col gap-3">
        <div>
          <label className="label">Business name</label>
          <input className="input" required value={form.org_name} onChange={(e) => set("org_name", e.target.value)} />
        </div>
        <div>
          <label className="label">Trade</label>
          <select className="input" value={form.trade_type} onChange={(e) => set("trade_type", e.target.value)}>
            {TRADES.map((t) => (
              <option key={t} value={t}>
                {t.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Your name</label>
          <input className="input" required value={form.full_name} onChange={(e) => set("full_name", e.target.value)} />
        </div>
        <div>
          <label className="label">Email</label>
          <input className="input" type="email" required value={form.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        <div>
          <label className="label">Password</label>
          <input
            className="input"
            type="password"
            required
            minLength={8}
            value={form.password}
            onChange={(e) => set("password", e.target.value)}
          />
        </div>
        <Turnstile onToken={setCaptchaToken} />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn btn-primary justify-center" disabled={busy}>
          {busy ? "Creating…" : "Create account"}
        </button>
      </form>
      <p className="mt-3 text-sm text-gray-600">
        Already set up?{" "}
        <Link className="text-blue-600 underline" href="/login">
          Sign in
        </Link>
      </p>
    </main>
  );
}
