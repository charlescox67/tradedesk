import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { runAllAutomations } from "@/lib/automations";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300; // automations across many orgs can take a while

/**
 * The automations heartbeat. Trigger via Vercel Cron (vercel.json schedules
 * it every 15 min) — when the CRON_SECRET env var is set on the project,
 * Vercel sends it as `Authorization: Bearer <CRON_SECRET>` automatically.
 *
 * NOTE: Hobby-plan crons are limited to once per day. Either change the
 * schedule to "0 13 * * *" or hit this endpoint from an external scheduler
 * (cron-job.org etc.) with the same Authorization header. See README.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminSupabase();
    const report = await runAllAutomations(admin);
    console.log("[cron] automations run:", JSON.stringify(report));
    return NextResponse.json({ ok: true, ...report });
  } catch (err) {
    console.error("[cron] run failed:", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "run failed" },
      { status: 500 }
    );
  }
}
