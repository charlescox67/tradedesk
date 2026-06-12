/* TODO: redesign */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { StatusBadge, Empty } from "@/components/ui";
import { fmtDate, money, shortId } from "@/lib/utils";
import type { InvoiceWithCustomer } from "@/lib/types";

export default async function InvoicesPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const { data } = await ctx.supabase
    .from("invoices")
    .select("*, customers(id, name)")
    .order("created_at", { ascending: false })
    .limit(200);
  const invoices = (data || []) as InvoiceWithCustomer[];

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Invoices</h1>
      <p className="mb-3 text-xs text-gray-500">
        Invoices are created from accepted estimates (Estimates → convert) or auto-drafted when a job
        is completed (Automations).
      </p>
      {invoices.length === 0 ? (
        <Empty text="No invoices yet." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-basic">
            <thead>
              <tr><th>#</th><th>Customer</th><th>Total</th><th>Status</th><th>Due</th><th>Paid</th></tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td>
                    <Link className="text-blue-600 underline" href={`/invoices/${i.id}`}>
                      {shortId(i.id)}
                    </Link>
                  </td>
                  <td>{i.customers?.name || "—"}</td>
                  <td>{money(i.total)}</td>
                  <td><StatusBadge status={i.status} /></td>
                  <td>{fmtDate(i.due_at)}</td>
                  <td>{fmtDate(i.paid_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
