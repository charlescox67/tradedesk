import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { sendCustomerMessage } from "@/lib/messaging";
import { money, publicUrl } from "@/lib/utils";
import type { Customer, Estimate } from "@/lib/types";

export const dynamic = "force-dynamic";

const ESTIMATE_VALID_DAYS = 30;

/** Send (or re-send) an estimate to the customer: email + SMS with the public link. */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const { data } = await supabase
      .from("estimates")
      .select("*, customers(*)")
      .eq("id", params.id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "Estimate not found" }, { status: 404 });
    const { customers: customer, ...estimate } = data as Estimate & { customers: Customer | null };
    if (!customer) return NextResponse.json({ error: "Estimate has no customer" }, { status: 400 });
    if (estimate.status === "accepted" || estimate.status === "declined") {
      return NextResponse.json({ error: `Estimate already ${estimate.status}` }, { status: 400 });
    }

    const link = publicUrl(`/e/${estimate.id}`);
    const body =
      `Hi ${customer.name.split(" ")[0]}, here's your estimate from ${org.name} for ${money(estimate.total)}. ` +
      `View it and accept online: ${link}`;

    let sent = false;
    if (customer.email) {
      const r = await sendCustomerMessage(supabase, {
        org, customer, channel: "email", body,
        subject: `Your estimate from ${org.name} — ${money(estimate.total)}`,
        jobId: estimate.job_id,
      });
      sent = sent || r.ok;
    }
    if (customer.phone) {
      const r = await sendCustomerMessage(supabase, {
        org, customer, channel: "sms", body, jobId: estimate.job_id,
      });
      sent = sent || r.ok;
    }
    if (!sent) {
      return NextResponse.json(
        { error: "Could not deliver on any channel (check customer contact info + provider env vars)" },
        { status: 502 }
      );
    }

    // First send stamps sent_at + expiry; re-sends keep the original clock
    // so the follow-up automation doesn't reset.
    const patch: Record<string, unknown> = { status: "sent" };
    if (!estimate.sent_at) {
      patch.sent_at = new Date().toISOString();
      patch.expires_at = new Date(Date.now() + ESTIMATE_VALID_DAYS * 86_400_000).toISOString();
    }
    await supabase.from("estimates").update(patch).eq("id", estimate.id);
    await supabase.from("jobs").update({ status: "quoted" }).eq("id", estimate.job_id).eq("status", "lead");

    return NextResponse.json({ ok: true, link });
  } catch (err) {
    console.error("[api/estimates/:id/send] failed:", err);
    return NextResponse.json({ error: "Failed to send estimate" }, { status: 500 });
  }
}
