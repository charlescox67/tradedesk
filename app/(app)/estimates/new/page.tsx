/* TODO: redesign */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import EstimateForm from "@/components/estimate-form";
import type { Customer, Job } from "@/lib/types";

export default async function NewEstimatePage({
  searchParams,
}: {
  searchParams: { customer?: string; job?: string };
}) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase, org } = ctx;

  const [{ data: customers }, { data: jobs }] = await Promise.all([
    supabase.from("customers").select("*").order("name"),
    supabase
      .from("jobs")
      .select("id, customer_id, description, job_type, status")
      .not("status", "in", "(paid,lost)")
      .order("created_at", { ascending: false }),
  ]);

  if (!customers || customers.length === 0) {
    return (
      <div>
        <h1 className="mb-4 text-xl font-bold">New estimate</h1>
        <p className="text-sm text-gray-600">
          You need a customer first.{" "}
          <Link href="/customers/new" className="text-blue-600 underline">Add one →</Link>
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">New estimate</h1>
      <EstimateForm
        customers={customers as Customer[]}
        jobs={(jobs || []) as Pick<Job, "id" | "customer_id" | "description" | "job_type" | "status">[]}
        defaultTaxRate={org.default_tax_rate || 0}
        presetCustomerId={searchParams.customer}
        presetJobId={searchParams.job}
      />
    </div>
  );
}
