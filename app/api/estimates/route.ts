import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { calcTotals } from "@/lib/utils";
import type { LineItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { data, error } = await auth.supabase
    .from("estimates")
    .select("*, customers(id, name)")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ estimates: data });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    const items = (Array.isArray(body.line_items) ? body.line_items : []) as LineItem[];
    const cleanItems = items
      .map((li) => ({
        description: String(li.description || "").trim(),
        qty: Number(li.qty) || 1,
        unit_price: Number(li.unit_price) || 0,
      }))
      .filter((li) => li.description);
    if (!body.customer_id) return NextResponse.json({ error: "customer_id required" }, { status: 400 });
    if (cleanItems.length === 0) {
      return NextResponse.json({ error: "At least one line item required" }, { status: 400 });
    }

    const taxRate = Number(body.tax_rate) || 0;
    const totals = calcTotals(cleanItems, taxRate);

    // No job yet? Create one so the estimate→job→invoice chain always holds.
    let jobId: string = body.job_id || "";
    if (!jobId) {
      const { data: job, error: jobErr } = await supabase
        .from("jobs")
        .insert({
          org_id: org.id,
          customer_id: body.customer_id,
          status: "quoted",
          description: cleanItems[0].description.slice(0, 200),
          total_amount: totals.total,
        })
        .select("id")
        .single();
      if (jobErr) return NextResponse.json({ error: jobErr.message }, { status: 500 });
      jobId = job.id;
    } else {
      // Keep the linked job's headline number in sync with the quote.
      await supabase.from("jobs").update({ total_amount: totals.total }).eq("id", jobId);
    }

    const { data, error } = await supabase
      .from("estimates")
      .insert({
        org_id: org.id,
        job_id: jobId,
        customer_id: body.customer_id,
        line_items: cleanItems,
        subtotal: totals.subtotal,
        tax_rate: taxRate,
        tax: totals.tax,
        total: totals.total,
        status: "draft",
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ estimate: data }, { status: 201 });
  } catch (err) {
    console.error("[api/estimates] POST failed:", err);
    return NextResponse.json({ error: "Failed to create estimate" }, { status: 500 });
  }
}
