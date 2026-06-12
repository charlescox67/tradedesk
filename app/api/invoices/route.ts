import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { DEFAULT_DUE_DAYS } from "@/lib/billing";
import { calcTotals } from "@/lib/utils";
import type { Estimate, LineItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { data, error } = await auth.supabase
    .from("invoices")
    .select("*, customers(id, name)")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ invoices: data });
}

/**
 * Create an invoice — two modes:
 *   { estimate_id }                  → one-click convert (copies items/totals)
 *   { job_id, customer_id, line_items, tax_rate } → from scratch
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();

    let fields: Record<string, unknown>;
    if (body.estimate_id) {
      const { data } = await supabase
        .from("estimates")
        .select("*")
        .eq("id", body.estimate_id)
        .maybeSingle();
      if (!data) return NextResponse.json({ error: "Estimate not found" }, { status: 404 });
      const est = data as Estimate;
      if (est.status !== "accepted") {
        return NextResponse.json({ error: "Only accepted estimates can be converted" }, { status: 400 });
      }
      fields = {
        job_id: est.job_id,
        customer_id: est.customer_id,
        estimate_id: est.id,
        line_items: est.line_items,
        subtotal: est.subtotal,
        tax_rate: est.tax_rate,
        tax: est.tax,
        total: est.total,
      };
    } else {
      const items = ((Array.isArray(body.line_items) ? body.line_items : []) as LineItem[])
        .map((li) => ({
          description: String(li.description || "").trim(),
          qty: Number(li.qty) || 1,
          unit_price: Number(li.unit_price) || 0,
        }))
        .filter((li) => li.description);
      if (!body.job_id || !body.customer_id || items.length === 0) {
        return NextResponse.json(
          { error: "estimate_id OR (job_id + customer_id + line_items) required" },
          { status: 400 }
        );
      }
      const taxRate = Number(body.tax_rate) || 0;
      const totals = calcTotals(items, taxRate);
      fields = {
        job_id: body.job_id,
        customer_id: body.customer_id,
        estimate_id: null,
        line_items: items,
        subtotal: totals.subtotal,
        tax_rate: taxRate,
        tax: totals.tax,
        total: totals.total,
      };
    }

    const { data, error } = await supabase
      .from("invoices")
      .insert({
        org_id: org.id,
        ...fields,
        status: "draft",
        due_at: new Date(Date.now() + DEFAULT_DUE_DAYS * 86_400_000).toISOString(),
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ invoice: data }, { status: 201 });
  } catch (err) {
    console.error("[api/invoices] POST failed:", err);
    return NextResponse.json({ error: "Failed to create invoice" }, { status: 500 });
  }
}
