import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import type { Estimate } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * PUBLIC endpoint — customers accept/decline from the /e/:id capability link.
 * No session; the unguessable estimate uuid is the credential. Only estimates
 * in `sent` status can transition, and only to accepted/declined.
 */
export async function POST(req: NextRequest) {
  // Public endpoint → per-IP rate limit (stops uuid-guessing scripts cold).
  const rl = rateLimit(`respond:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await req.json();
    const estimateId = String(body.estimate_id || "");
    const response = String(body.response || "");
    if (!estimateId || !["accepted", "declined"].includes(response)) {
      return NextResponse.json({ error: "estimate_id and response (accepted|declined) required" }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const { data } = await admin.from("estimates").select("*").eq("id", estimateId).maybeSingle();
    const estimate = data as Estimate | null;
    if (!estimate) return NextResponse.json({ error: "Estimate not found" }, { status: 404 });
    if (estimate.status !== "sent") {
      return NextResponse.json({ error: `This estimate is ${estimate.status} and can no longer be changed` }, { status: 409 });
    }
    if (estimate.expires_at && new Date(estimate.expires_at).getTime() < Date.now()) {
      await admin.from("estimates").update({ status: "expired" }).eq("id", estimate.id);
      return NextResponse.json({ error: "This estimate has expired" }, { status: 409 });
    }

    await admin.from("estimates").update({ status: response }).eq("id", estimate.id);
    if (response === "accepted") {
      // Surface the win on the job + keep the quoted amount as the job value.
      await admin
        .from("jobs")
        .update({ total_amount: estimate.total })
        .eq("id", estimate.job_id);
    } else {
      await admin.from("jobs").update({ status: "lost" }).eq("id", estimate.job_id).eq("status", "quoted");
    }

    return NextResponse.json({ ok: true, status: response });
  } catch (err) {
    console.error("[api/public/estimates/respond] failed:", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
