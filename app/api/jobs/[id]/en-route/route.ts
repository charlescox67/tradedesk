import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { sendCustomerMessage } from "@/lib/messaging";
import type { Customer, Job, Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

/** One-tap "tech en route" SMS with an ETA. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json().catch(() => ({}));
    const eta = Math.max(1, Math.min(480, Number(body.eta_minutes) || 20));

    const { data } = await supabase
      .from("jobs")
      .select("*, customers(*)")
      .eq("id", params.id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const { customers: customer, ...job } = data as Job & { customers: Customer | null };
    if (!customer) return NextResponse.json({ error: "Job has no customer" }, { status: 400 });
    if (!customer.phone) {
      return NextResponse.json({ error: "Customer has no phone number" }, { status: 400 });
    }

    let techName = "Your technician";
    if (job.assigned_tech_id) {
      const { data: tech } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", job.assigned_tech_id)
        .maybeSingle();
      if (tech) techName = (tech as Profile).full_name;
    }

    const result = await sendCustomerMessage(supabase, {
      org,
      customer,
      channel: "sms",
      body: `Hi ${customer.name.split(" ")[0]}, ${techName} from ${org.name} is on the way — ETA about ${eta} minutes.`,
      jobId: job.id,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });

    // Reflect reality on the board.
    if (job.status === "scheduled") {
      await supabase.from("jobs").update({ status: "in_progress" }).eq("id", job.id);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/jobs/:id/en-route] failed:", err);
    return NextResponse.json({ error: "Failed to send en-route text" }, { status: 500 });
  }
}
