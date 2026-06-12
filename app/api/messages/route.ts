import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { sendCustomerMessage } from "@/lib/messaging";
import type { Channel, Customer } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Manual send from the comms hub (SMS or email, same box). */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    const channel = body.channel as Channel;
    const text = String(body.body || "").trim();
    if (!body.customer_id || !text || !["sms", "email"].includes(channel)) {
      return NextResponse.json({ error: "customer_id, channel (sms|email), body required" }, { status: 400 });
    }

    const { data: cust } = await supabase
      .from("customers")
      .select("*")
      .eq("id", body.customer_id)
      .maybeSingle();
    if (!cust) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

    const result = await sendCustomerMessage(supabase, {
      org,
      customer: cust as Customer,
      channel,
      body: text,
      subject: body.subject ? String(body.subject) : undefined,
      jobId: body.job_id || null,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/messages] POST failed:", err);
    return NextResponse.json({ error: "Failed to send" }, { status: 500 });
  }
}
