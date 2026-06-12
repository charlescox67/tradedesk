/* TODO: redesign — automations rules engine settings */
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import AutomationRow from "@/components/automation-row";
import { Empty } from "@/components/ui";
import type { Automation } from "@/lib/types";

export default async function AutomationsPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const { data } = await ctx.supabase
    .from("automations")
    .select("*")
    .order("trigger_type");
  const automations = (data || []) as Automation[];

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-xl font-bold">Automations</h1>
      <p className="mb-4 text-sm text-gray-500">
        Rules run every 15 minutes via cron (estimate follow-ups, overdue invoices, maintenance
        reminders) or instantly (job completed, missed-call text-back). Toggle, tune timing, edit
        message templates.
      </p>
      {automations.length === 0 ? (
        <Empty text="No automation rules. They're seeded on signup — re-run the signup trigger or the seed script." />
      ) : (
        <div className="flex flex-col gap-3">
          {automations.map((a) => (
            <AutomationRow key={a.id} automation={a} />
          ))}
        </div>
      )}
    </div>
  );
}
