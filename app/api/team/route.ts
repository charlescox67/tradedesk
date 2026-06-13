import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Owner adds a tech/admin. Uses the service-role auth admin API to create the
 * user with org_id in metadata — the handle_new_user trigger then attaches the
 * profile to THIS org instead of creating a new one.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { org, profile } = auth;

  if (profile.role !== "owner") {
    return NextResponse.json({ error: "Only the owner can add teammates" }, { status: 403 });
  }

  // User creation is sensitive — keep it slow even for the owner.
  const rl = rateLimit(`team:${profile.id}`, 5, 3_600_000);
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const fullName = String(body.full_name || "").trim();
    const role = body.role === "admin" ? "admin" : "tech";
    if (!email || password.length < 8 || !fullName) {
      return NextResponse.json({ error: "email, password (8+), full_name required" }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // owner vouches for their own crew
      user_metadata: { full_name: fullName, org_id: org.id, role },
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, user_id: data.user?.id }, { status: 201 });
  } catch (err) {
    console.error("[api/team] POST failed:", err);
    return NextResponse.json({ error: "Failed to add teammate" }, { status: 500 });
  }
}
