import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { recordLead } from "@/lib/leads";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { data, error } = await auth.supabase.from("customers").select("*").order("name");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ customers: data });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });

    const { data, error } = await supabase
      .from("customers")
      .insert({
        org_id: org.id,
        name,
        phone: str(body.phone),
        email: str(body.email),
        address: str(body.address),
        notes: str(body.notes),
        lead_source: str(body.lead_source)?.toLowerCase() || null,
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Attribution: count this lead against its source.
    await recordLead(supabase, org.id, data.lead_source);

    return NextResponse.json({ customer: data }, { status: 201 });
  } catch (err) {
    console.error("[api/customers] POST failed:", err);
    return NextResponse.json({ error: "Failed to create customer" }, { status: 500 });
  }
}

function str(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s || null;
}
