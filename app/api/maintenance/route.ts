import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createPlanCheckoutUrl, stripeConfigured } from "@/lib/stripe";
import type { Customer, MaintenancePlan } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { data, error } = await auth.supabase
    .from("maintenance_plans")
    .select("*, customers(id, name)")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ plans: data });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org } = auth;

  try {
    const body = await req.json();
    if (!body.customer_id || !body.plan_type) {
      return NextResponse.json({ error: "customer_id and plan_type required" }, { status: 400 });
    }
    const interval = ["monthly", "quarterly", "seasonal", "annual"].includes(body.billing_interval)
      ? body.billing_interval
      : "monthly";

    const { data, error } = await supabase
      .from("maintenance_plans")
      .insert({
        org_id: org.id,
        customer_id: body.customer_id,
        plan_type: String(body.plan_type),
        billing_interval: interval,
        price: Number(body.price) || 0,
        next_service_at: body.next_service_at || null,
        status: "active",
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const plan = data as MaintenancePlan;

    // Optional autopay: hand back a Stripe subscription checkout URL the owner
    // sends to the customer. The webhook activates stripe_subscription_id.
    let checkoutUrl: string | null = null;
    if (body.create_stripe_subscription && stripeConfigured() && plan.price > 0) {
      try {
        const { data: cust } = await supabase
          .from("customers")
          .select("*")
          .eq("id", plan.customer_id)
          .maybeSingle();
        checkoutUrl = await createPlanCheckoutUrl(plan, org, (cust as Customer | null)?.email);
      } catch (err) {
        console.error("[api/maintenance] stripe checkout failed:", err);
      }
    }

    return NextResponse.json({ plan, checkout_url: checkoutUrl }, { status: 201 });
  } catch (err) {
    console.error("[api/maintenance] POST failed:", err);
    return NextResponse.json({ error: "Failed to create plan" }, { status: 500 });
  }
}
