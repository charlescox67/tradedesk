import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { summarizeJob } from "@/lib/ai";
import type { Estimate, Invoice, Job, LineItem } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Customer-facing closeout summary from notes + line items + checklist. */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;

  // AI calls cost real money — cap per user (Pinnacle-style rate limiting).
  const rl = rateLimit(`ai:${auth.profile.id}`, 20, 5 * 60_000);
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    if (!body.job_id) return NextResponse.json({ error: "job_id required" }, { status: 400 });

    const { data: jobRow } = await supabase
      .from("jobs")
      .select("*")
      .eq("id", body.job_id)
      .maybeSingle();
    if (!jobRow) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const job = jobRow as Job;

    // Prefer invoice items (what was actually billed), fall back to estimate.
    let lineItems: LineItem[] = [];
    const { data: inv } = await supabase
      .from("invoices")
      .select("line_items")
      .eq("job_id", job.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (inv) {
      lineItems = (inv as Pick<Invoice, "line_items">).line_items;
    } else {
      const { data: est } = await supabase
        .from("estimates")
        .select("line_items")
        .eq("job_id", job.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (est) lineItems = (est as Pick<Estimate, "line_items">).line_items;
    }

    const summary = await summarizeJob({
      orgName: org.name,
      jobDescription: job.description || job.job_type || "",
      notes: job.notes || "",
      lineItems,
      checklist: job.checklist || [],
    });
    return NextResponse.json({ summary });
  } catch (err) {
    console.error("[api/ai/job-summary] failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI summary failed" },
      { status: 502 }
    );
  }
}
