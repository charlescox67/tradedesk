import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { geocodeAddress } from "@/lib/geocode";
import { overlapWarning } from "@/lib/jobs";
import type { Job } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { data, error } = await auth.supabase
    .from("jobs")
    .select("*, customers(id, name, phone)")
    .order("scheduled_at", { ascending: true })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ jobs: data });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    if (!body.customer_id) {
      return NextResponse.json({ error: "customer_id is required" }, { status: 400 });
    }

    const scheduledAt = body.scheduled_at ? new Date(body.scheduled_at).toISOString() : null;

    // Auto-geocode for route ordering when coords weren't supplied (best-effort).
    let lat = body.lat ?? null;
    let lng = body.lng ?? null;
    if (lat == null && body.address) {
      const coords = await geocodeAddress(body.address);
      if (coords) ({ lat, lng } = coords);
    }

    const { data, error } = await supabase
      .from("jobs")
      .insert({
        org_id: org.id,
        customer_id: body.customer_id,
        status: scheduledAt ? "scheduled" : "lead",
        assigned_tech_id: body.assigned_tech_id || null,
        scheduled_at: scheduledAt,
        address: body.address || null,
        lat,
        lng,
        description: body.description || null,
        job_type: body.job_type || null,
        total_amount: Number(body.total_amount) || 0,
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const warning = await overlapWarning(supabase, data as Job);
    return NextResponse.json({ job: data, warning }, { status: 201 });
  } catch (err) {
    console.error("[api/jobs] POST failed:", err);
    return NextResponse.json({ error: "Failed to create job" }, { status: 500 });
  }
}
