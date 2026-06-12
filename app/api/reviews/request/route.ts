import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { sendReviewRequestForJob } from "@/lib/automations";
import type { Customer, Job } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Manual "ask for a review" for a job (the automation usually does this). */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    if (!body.job_id) return NextResponse.json({ error: "job_id required" }, { status: 400 });

    const { data } = await supabase
      .from("jobs")
      .select("*, customers(*)")
      .eq("id", body.job_id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const { customers: customer, ...job } = data as Job & { customers: Customer | null };
    if (!customer) return NextResponse.json({ error: "Job has no customer" }, { status: 400 });

    const sent = await sendReviewRequestForJob(supabase, org, job as Job, customer, {
      platform: body.platform === "facebook" ? "facebook" : "google",
    });
    if (!sent) {
      return NextResponse.json(
        { error: "Not sent — already requested for this job, or no review URL configured in Settings" },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/reviews/request] failed:", err);
    return NextResponse.json({ error: "Failed to send review request" }, { status: 500 });
  }
}
