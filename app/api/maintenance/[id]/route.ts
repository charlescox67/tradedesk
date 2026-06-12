import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

const EDITABLE = ["plan_type", "billing_interval", "price", "next_service_at", "next_bill_at", "status"] as const;

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;

  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};
    for (const key of EDITABLE) {
      if (key in body) patch[key] = body[key];
    }
    if (patch.status && !["active", "paused", "canceled"].includes(patch.status as string)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }
    const { data, error } = await auth.supabase
      .from("maintenance_plans")
      .update(patch)
      .eq("id", params.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ plan: data });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
