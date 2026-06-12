import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { fireJobCompletedAutomations } from "@/lib/automations";
import { overlapWarning } from "@/lib/jobs";
import type { Job } from "@/lib/types";

export const dynamic = "force-dynamic";

const EDITABLE = [
  "status",
  "assigned_tech_id",
  "scheduled_at",
  "address",
  "lat",
  "lng",
  "description",
  "job_type",
  "total_amount",
  "notes",
  "checklist",
] as const;

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();

    const { data: beforeRow } = await supabase
      .from("jobs")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (!beforeRow) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const before = beforeRow as Job;

    const patch: Record<string, unknown> = {};
    for (const key of EDITABLE) {
      if (key in body) patch[key] = body[key];
    }
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    // Status side-effects: scheduling stamps; completion timestamps.
    if (patch.status === "completed" && before.status !== "completed") {
      patch.completed_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("jobs")
      .update(patch)
      .eq("id", params.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const job = data as Job;

    // INSTANT automations: the moment a job is completed, draft the invoice
    // and/or send the review request (per the org's enabled rules). The cron
    // sweep is an idempotent backstop for jobs completed any other way.
    if (job.status === "completed" && before.status !== "completed") {
      await fireJobCompletedAutomations(supabase, org, job);
    }

    const warning =
      "assigned_tech_id" in patch || "scheduled_at" in patch
        ? await overlapWarning(supabase, job)
        : null;

    return NextResponse.json({ job, warning });
  } catch (err) {
    console.error("[api/jobs/:id] PATCH failed:", err);
    return NextResponse.json({ error: "Failed to update job" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { error } = await auth.supabase.from("jobs").delete().eq("id", params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
