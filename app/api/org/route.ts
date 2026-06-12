import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

const EDITABLE = [
  "name",
  "trade_type",
  "timezone",
  "phone",
  "twilio_phone",
  "address",
  "email",
  "default_tax_rate",
  "google_review_url",
  "facebook_review_url",
] as const;

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org, profile } = auth;

  if (profile.role !== "owner" && profile.role !== "admin") {
    return NextResponse.json({ error: "Only owners/admins can edit settings" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};
    for (const key of EDITABLE) {
      if (key in body) patch[key] = body[key] === "" ? null : body[key];
    }
    if (patch.name === null) delete patch.name; // name can't be cleared
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("organizations")
      .update(patch)
      .eq("id", org.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ org: data });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
