/* TODO: redesign */
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { OrgSettingsForm, TeamSection } from "@/components/settings-form";
import type { Profile } from "@/lib/types";

export default async function SettingsPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const { supabase, org, profile } = ctx;

  const { data: team } = await supabase.from("profiles").select("*").order("full_name");
  const canEdit = profile.role === "owner" || profile.role === "admin";

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-xl font-bold">Settings</h1>
      <OrgSettingsForm org={org} canEdit={canEdit} />
      <TeamSection team={(team || []) as Profile[]} isOwner={profile.role === "owner"} />
      <div className="card text-xs text-gray-500">
        <h2 className="mb-1 text-sm font-semibold text-gray-700">Wiring checklist</h2>
        <ul className="list-inside list-disc space-y-1">
          <li>Twilio number → Messaging webhook: <code>/api/webhooks/twilio/sms</code> (POST)</li>
          <li>Twilio number → Voice webhook: <code>/api/webhooks/twilio/voice</code> (POST) — enables missed-call text-back</li>
          <li>Stripe → webhook endpoint: <code>/api/webhooks/stripe</code> (checkout.session.completed, customer.subscription.deleted)</li>
          <li>Set the Twilio number above so inbound messages map to this business</li>
          <li>Add your Google/Facebook review links to enable review requests</li>
        </ul>
      </div>
    </div>
  );
}
