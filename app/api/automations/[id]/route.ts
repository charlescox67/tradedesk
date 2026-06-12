import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import type { Automation } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase } = auth;

  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};
    if (typeof body.enabled === "boolean") patch.enabled = body.enabled;

    // config is MERGED (not replaced) so the UI can save just a template or
    // just a timing value without clobbering the action.
    if (body.config && typeof body.config === "object") {
      const { data: current } = await supabase
        .from("automations")
        .select("config")
        .eq("id", params.id)
        .maybeSingle();
      if (!current) return NextResponse.json({ error: "Automation not found" }, { status: 404 });
      patch.config = { ...(current.config as Automation["config"]), ...body.config };
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("automations")
      .update(patch)
      .eq("id", params.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ automation: data });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
