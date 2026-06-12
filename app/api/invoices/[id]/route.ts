import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { markInvoicePaid } from "@/lib/billing";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase } = auth;

  try {
    const body = await req.json();

    // Manual "mark paid" (cash/check) routes through the same chokepoint as
    // the Stripe webhook → job status + lead attribution stay consistent.
    if (body.status === "paid") {
      const ok = await markInvoicePaid(supabase, params.id);
      if (!ok) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
      return NextResponse.json({ ok: true });
    }

    const patch: Record<string, unknown> = {};
    if (body.status && ["draft", "sent", "overdue"].includes(body.status)) patch.status = body.status;
    if (body.due_at) patch.due_at = new Date(body.due_at).toISOString();
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("invoices")
      .update(patch)
      .eq("id", params.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ invoice: data });
  } catch (err) {
    console.error("[api/invoices/:id] PATCH failed:", err);
    return NextResponse.json({ error: "Failed to update invoice" }, { status: 500 });
  }
}
