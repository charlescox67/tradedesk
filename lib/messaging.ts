import type { SupabaseClient } from "@supabase/supabase-js";
import type { Channel, Customer, Organization } from "@/lib/types";
import { sendSms } from "@/lib/twilio";
import { sendEmail } from "@/lib/resend";

/**
 * The single chokepoint for outbound customer messages. Used by:
 *  - POST /api/messages (manual sends from the comms hub)
 *  - estimate/invoice send routes
 *  - the automations engine + webhooks (with the admin client)
 *
 * Sends via the right provider AND logs a `messages` row either way, so the
 * comms log is the complete history — including failures.
 *
 * `db` may be a user-scoped client (RLS applies) or the admin client
 * (webhooks/cron); org_id is always written explicitly.
 */
export async function sendCustomerMessage(
  db: SupabaseClient,
  opts: {
    org: Organization;
    customer: Customer;
    channel: Channel;
    body: string;
    subject?: string;
    jobId?: string | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  const { org, customer, channel, body, subject, jobId } = opts;

  let ok = false;
  let error: string | undefined;

  if (channel === "sms") {
    if (!customer.phone) {
      error = "Customer has no phone number";
    } else {
      const res = await sendSms({ to: customer.phone, body, from: org.twilio_phone });
      ok = res.ok;
      error = res.error;
    }
  } else {
    if (!customer.email) {
      error = "Customer has no email address";
    } else {
      const res = await sendEmail({
        to: customer.email,
        subject: subject || `Message from ${org.name}`,
        body,
        orgName: org.name,
      });
      ok = res.ok;
      error = res.error;
    }
  }

  const { error: insertError } = await db.from("messages").insert({
    org_id: org.id,
    customer_id: customer.id,
    job_id: jobId || null,
    channel,
    direction: "outbound",
    subject: channel === "email" ? subject || `Message from ${org.name}` : null,
    body,
    status: ok ? "sent" : "failed",
    sent_at: new Date().toISOString(),
  });
  if (insertError) console.error("[messaging] failed to log message row:", insertError);

  return ok ? { ok } : { ok, error: error || "Send failed" };
}

/** Convenience for "send_both" automations: SMS if possible, email if possible. */
export async function sendBoth(
  db: SupabaseClient,
  opts: {
    org: Organization;
    customer: Customer;
    body: string;
    subject?: string;
    jobId?: string | null;
  }
): Promise<{ ok: boolean }> {
  let any = false;
  if (opts.customer.phone) {
    const r = await sendCustomerMessage(db, { ...opts, channel: "sms" });
    any = any || r.ok;
  }
  if (opts.customer.email) {
    const r = await sendCustomerMessage(db, { ...opts, channel: "email" });
    any = any || r.ok;
  }
  return { ok: any };
}
