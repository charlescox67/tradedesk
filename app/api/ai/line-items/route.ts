import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { generateLineItems } from "@/lib/ai";

export const dynamic = "force-dynamic";

/** "replace 3-ton AC condenser" → suggested line items (editable placeholders). */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;

  // AI calls cost real money — cap per user (Pinnacle-style rate limiting).
  const rl = rateLimit(`ai:${auth.profile.id}`, 20, 5 * 60_000);
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await req.json();
    const description = String(body.description || "").trim();
    if (!description) return NextResponse.json({ error: "description required" }, { status: 400 });

    const items = await generateLineItems(description);
    return NextResponse.json({
      items,
      note: "AI-suggested placeholders — adjust quantities and prices to your market before sending.",
    });
  } catch (err) {
    console.error("[api/ai/line-items] failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI generation failed" },
      { status: 502 }
    );
  }
}
