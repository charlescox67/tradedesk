import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseLead } from "@/lib/ai";

export const dynamic = "force-dynamic";

/** Messy lead text (voicemail transcript, FB message) → structured fields. */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;

  // AI calls cost real money — cap per user (Pinnacle-style rate limiting).
  const rl = rateLimit(`ai:${auth.profile.id}`, 20, 5 * 60_000);
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await req.json();
    const text = String(body.text || "").trim();
    if (!text) return NextResponse.json({ error: "text required" }, { status: 400 });

    const lead = await parseLead(text.slice(0, 4000));
    return NextResponse.json({ lead });
  } catch (err) {
    console.error("[api/ai/parse-lead] failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI parsing failed" },
      { status: 502 }
    );
  }
}
