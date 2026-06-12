/* TODO: redesign — maintenance plans / recurring revenue */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import MaintenanceForm from "@/components/maintenance-form";
import { StatusBadge, Empty } from "@/components/ui";
import { fmtDate, money } from "@/lib/utils";
import type { Customer, MaintenancePlan } from "@/lib/types";

type PlanWithCustomer = MaintenancePlan & { customers: { id: string; name: string } | null };
const MRR_FACTOR: Record<string, number> = { monthly: 1, quarterly: 1 / 3, seasonal: 1 / 6, annual: 1 / 12 };

export default async function MaintenancePage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase } = ctx;

  const [{ data: planRows }, { data: customerRows }] = await Promise.all([
    supabase
      .from("maintenance_plans")
      .select("*, customers(id, name)")
      .order("created_at", { ascending: false }),
    supabase.from("customers").select("*").order("name"),
  ]);
  const plans = (planRows || []) as PlanWithCustomer[];
  const customers = (customerRows || []) as Customer[];

  const active = plans.filter((p) => p.status === "active");
  const mrr = active.reduce((s, p) => s + p.price * (MRR_FACTOR[p.billing_interval] || 1), 0);

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold">Maintenance plans</h1>
      <p className="mb-4 text-sm text-gray-600">
        {active.length} active · <strong>{money(mrr)}/mo</strong> recurring revenue
      </p>

      <div className="grid gap-4 lg:grid-cols-[1fr_minmax(320px,420px)]">
        <div>
          {plans.length === 0 ? (
            <Empty text="No plans yet — recurring revenue starts here." />
          ) : (
            <div className="card overflow-x-auto">
              <table className="table-basic">
                <thead>
                  <tr>
                    <th>Customer</th><th>Plan</th><th>Billing</th><th>Price</th>
                    <th>Next service</th><th>Status</th><th>Autopay</th>
                  </tr>
                </thead>
                <tbody>
                  {plans.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.customers ? (
                          <Link className="text-blue-600 underline" href={`/customers/${p.customers.id}`}>
                            {p.customers.name}
                          </Link>
                        ) : "—"}
                      </td>
                      <td>{p.plan_type}</td>
                      <td>{p.billing_interval}</td>
                      <td>{money(p.price)}</td>
                      <td>{fmtDate(p.next_service_at)}</td>
                      <td><StatusBadge status={p.status} /></td>
                      <td>{p.stripe_subscription_id ? "✓ Stripe" : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-gray-400">
            The maintenance_due automation texts customers when next service approaches. After
            performing a service, update the plan&apos;s next service date from the API or DB (v1).
          </p>
        </div>

        {customers.length > 0 ? (
          <MaintenanceForm customers={customers} />
        ) : (
          <p className="text-sm text-gray-500">
            <Link href="/customers/new" className="text-blue-600 underline">Add a customer</Link> to create a plan.
          </p>
        )}
      </div>
    </div>
  );
}
