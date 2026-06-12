/* TODO: redesign */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import JobForm from "@/components/job-form";
import type { Customer, Profile } from "@/lib/types";

export default async function NewJobPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase } = ctx;

  const [{ data: customers }, { data: techs }] = await Promise.all([
    supabase.from("customers").select("*").order("name"),
    supabase.from("profiles").select("*").order("full_name"),
  ]);

  if (!customers || customers.length === 0) {
    return (
      <div>
        <h1 className="mb-4 text-xl font-bold">New job</h1>
        <p className="text-sm text-gray-600">
          You need a customer first.{" "}
          <Link href="/customers/new" className="text-blue-600 underline">
            Add one →
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">New job</h1>
      <JobForm customers={customers as Customer[]} techs={(techs || []) as Profile[]} />
    </div>
  );
}
