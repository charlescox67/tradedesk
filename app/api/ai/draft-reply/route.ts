import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { draftMessage } from "@/lib/ai";
import type { Customer, Message } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Draft a reply in the comms hub. Context (thread history) is fetched server-side under RLS. */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;

  // AI calls cost real money — cap per user (Pinnacle-style rate limiting).
  const rl = rateLimit(`ai:${auth.profile.id}`, 20, 5 * 60_000);
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    if (!body.customer_id) return NextResponse.json({ error: "customer_id required" }, { status: 400 });

    const [{ data: cust }, { data: thread }] = await Promise.all([
      supabase.from("customers").select("*").eq("id", body.customer_id).maybeSingle(),
      supabase
        .from("messages")
        .select("direction, body")
        .eq("customer_id", body.customer_id)
        .order("sent_at", { ascending: false })
        .limit(10),
    ]);
    if (!cust) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

    const draft = await draftMessage({
      orgName: org.name,
      tradeType: org.trade_type,
      customerName: (cust as Customer).name,
      channel: body.channel === "email" ? "email" : "sms",
      thread: ((thread || []) as Pick<Message, "direction" | "body">[]).reverse(),
      instruction: body.instruction ? String(body.instruction) : undefined,
    });
    return NextResponse.json({ draft });
  } catch (err) {
    console.error("[api/ai/draft-reply] failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI drafting failed" },
      { status: 502 }
    );
  }
}
