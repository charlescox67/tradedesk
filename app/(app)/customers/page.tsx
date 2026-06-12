/* TODO: redesign */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { PageHeader, Empty } from "@/components/ui";
import { money } from "@/lib/utils";
import type { Customer } from "@/lib/types";

export default async function CustomersPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const { data } = await ctx.supabase
    .from("customers")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  const customers = (data || []) as Customer[];

  return (
    <div>
      <PageHeader title="Customers" action={{ href: "/customers/new", label: "+ New customer" }} />
      {customers.length === 0 ? (
        <Empty text="No customers yet." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-basic">
            <thead>
              <tr><th>Name</th><th>Phone</th><th>Email</th><th>Source</th><th>Lifetime value</th></tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link className="text-blue-600 underline" href={`/customers/${c.id}`}>{c.name}</Link>
                  </td>
                  <td>{c.phone || "—"}</td>
                  <td>{c.email || "—"}</td>
                  <td>{c.lead_source || "—"}</td>
                  <td>{money(c.lifetime_value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
