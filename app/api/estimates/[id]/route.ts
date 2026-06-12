import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { calcTotals } from "@/lib/utils";
import type { Estimate, LineItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase } = auth;

  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};

    if (body.status) {
      if (!["draft", "sent", "accepted", "declined", "expired"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      patch.status = body.status;
    }

    if (Array.isArray(body.line_items)) {
      const items = (body.line_items as LineItem[])
        .map((li) => ({
          description: String(li.description || "").trim(),
          qty: Number(li.qty) || 1,
          unit_price: Number(li.unit_price) || 0,
        }))
        .filter((li) => li.description);
      const { data: current } = await supabase
        .from("estimates")
        .select("tax_rate")
        .eq("id", params.id)
        .maybeSingle();
      const taxRate = Number(body.tax_rate ?? current?.tax_rate ?? 0);
      const totals = calcTotals(items, taxRate);
      Object.assign(patch, {
        line_items: items,
        tax_rate: taxRate,
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
      });
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("estimates")
      .update(patch)
      .eq("id", params.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const estimate = data as Estimate;

    // Accepted estimate → reflect on the job so the pipeline reads true.
    if (patch.status === "accepted") {
      await supabase
        .from("jobs")
        .update({ total_amount: estimate.total })
        .eq("id", estimate.job_id)
        .in("status", ["lead", "quoted"]);
    }

    return NextResponse.json({ estimate });
  } catch (err) {
    console.error("[api/estimates/:id] PATCH failed:", err);
    return NextResponse.json({ error: "Failed to update estimate" }, { status: 500 });
  }
}
