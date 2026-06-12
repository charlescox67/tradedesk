import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Automation,
  AutomationConfig,
  Customer,
  Estimate,
  Invoice,
  Job,
  MaintenancePlan,
  Organization,
  ReviewPlatform,
} from "@/lib/types";
import { sendCustomerMessage, sendBoth } from "@/lib/messaging";
import { ensureDraftInvoiceForJob } from "@/lib/billing";
import { fmtDate, money, publicUrl, renderTemplate } from "@/lib/utils";

/**
 * ── The Automations Engine ────────────────────────────────────────────────────
 *
 * `automations` rows are the rules: { trigger_type, enabled, config }.
 * config: { action, template, days_after / repeat_days / days_ahead, platform }
 *
 * Two execution paths share the SAME logic:
 *
 *  1. CRON SWEEP — /api/cron/run-automations calls runAllAutomations() (Vercel
 *     Cron, see vercel.json). Evaluates time-based triggers:
 *       estimate_sent_no_response, invoice_overdue, maintenance_due,
 *       and a job_completed backstop sweep.
 *
 *  2. INLINE FIRES — instant triggers run at the moment the event happens:
 *       job_completed  → fired by PATCH /api/jobs/[id] on status change
 *       missed_call    → fired by the Twilio voice-status webhook
 *     (the cron sweep is idempotent, so inline + cron never double-fire)
 *
 * Idempotency markers, so a 15-minute cron can't spam customers:
 *   estimates.followup_sent_at   — one follow-up per estimate
 *   invoices.last_reminder_at    — re-remind only every `repeat_days`
 *   maintenance_plans.last_reminder_at — one reminder per upcoming service
 *   invoices existence per job   — one auto-draft per job
 *   reviews_requests per job     — one review ask per job
 */

export interface RunReport {
  orgsChecked: number;
  automationsChecked: number;
  actionsFired: number;
  errors: string[];
}

// Template variables shared by every automation message.
function baseVars(org: Organization, customer: Customer): Record<string, string> {
  return {
    customer_name: customer.name.split(" ")[0] || customer.name,
    customer_full_name: customer.name,
    company: org.name,
  };
}

// ── Cron entrypoint ───────────────────────────────────────────────────────────

export async function runAllAutomations(admin: SupabaseClient): Promise<RunReport> {
  const report: RunReport = { orgsChecked: 0, automationsChecked: 0, actionsFired: 0, errors: [] };

  const { data: autoRows, error } = await admin
    .from("automations")
    .select("*")
    .eq("enabled", true);
  if (error) {
    report.errors.push(`load automations: ${error.message}`);
    return report;
  }
  const automations = (autoRows || []) as Automation[];
  if (automations.length === 0) return report;

  const orgIds = Array.from(new Set(automations.map((a) => a.org_id)));
  const { data: orgRows } = await admin.from("organizations").select("*").in("id", orgIds);
  const orgs = new Map(((orgRows || []) as Organization[]).map((o) => [o.id, o]));
  report.orgsChecked = orgs.size;

  for (const automation of automations) {
    const org = orgs.get(automation.org_id);
    if (!org) continue;
    report.automationsChecked++;
    try {
      switch (automation.trigger_type) {
        case "estimate_sent_no_response":
          report.actionsFired += await runEstimateFollowups(admin, org, automation);
          break;
        case "invoice_overdue":
          report.actionsFired += await runOverdueInvoices(admin, org, automation);
          break;
        case "job_completed":
          report.actionsFired += await sweepCompletedJobs(admin, org, automation);
          break;
        case "maintenance_due":
          report.actionsFired += await runMaintenanceReminders(admin, org, automation);
          break;
        case "missed_call":
          // Realtime-only trigger — handled by the Twilio webhook, nothing to sweep.
          break;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      report.errors.push(`${automation.trigger_type} (org ${org.name}): ${msg}`);
      console.error("[automations]", automation.trigger_type, msg);
    }
  }
  return report;
}

// ── estimate_sent_no_response ────────────────────────────────────────────────

async function runEstimateFollowups(
  admin: SupabaseClient,
  org: Organization,
  automation: Automation
): Promise<number> {
  const days = automation.config.days_after ?? 3;
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();

  const { data } = await admin
    .from("estimates")
    .select("*, customers(*)")
    .eq("org_id", org.id)
    .eq("status", "sent")
    .is("followup_sent_at", null)
    .lte("sent_at", cutoff);

  let fired = 0;
  for (const row of (data || []) as (Estimate & { customers: Customer | null })[]) {
    const customer = row.customers;
    if (!customer) continue;
    const { data: jobRow } = await admin
      .from("jobs")
      .select("description, job_type")
      .eq("id", row.job_id)
      .maybeSingle();

    const body = renderTemplate(
      automation.config.template ||
        "Hi {{customer_name}}, just checking in on the estimate we sent for {{job_description}}. Happy to answer any questions! View it here: {{link}} — {{company}}",
      {
        ...baseVars(org, customer),
        job_description: jobRow?.description || jobRow?.job_type || "your project",
        amount: money(row.total),
        link: publicUrl(`/e/${row.id}`),
      }
    );
    const result = await dispatchMessage(admin, org, customer, automation.config, body, {
      subject: `Following up on your estimate from ${org.name}`,
      jobId: row.job_id,
    });
    if (result) {
      await admin
        .from("estimates")
        .update({ followup_sent_at: new Date().toISOString() })
        .eq("id", row.id);
      fired++;
    }
  }
  return fired;
}

// ── invoice_overdue ──────────────────────────────────────────────────────────

async function runOverdueInvoices(
  admin: SupabaseClient,
  org: Organization,
  automation: Automation
): Promise<number> {
  const nowIso = new Date().toISOString();
  const repeatDays = automation.config.repeat_days ?? 3;

  const { data } = await admin
    .from("invoices")
    .select("*, customers(*)")
    .eq("org_id", org.id)
    .in("status", ["sent", "overdue"])
    .lte("due_at", nowIso);

  let fired = 0;
  for (const row of (data || []) as (Invoice & { customers: Customer | null })[]) {
    // First pass: flip sent → overdue so the UI shows the real state.
    if (row.status === "sent") {
      await admin.from("invoices").update({ status: "overdue" }).eq("id", row.id);
    }
    // Re-remind only every `repeat_days`.
    const last = row.last_reminder_at ? new Date(row.last_reminder_at).getTime() : 0;
    if (Date.now() - last < repeatDays * 86_400_000) continue;

    const customer = row.customers;
    if (!customer) continue;
    const body = renderTemplate(
      automation.config.template ||
        "Hi {{customer_name}}, friendly reminder that your invoice for {{amount}} is past due. You can pay online here: {{link}} — {{company}}",
      {
        ...baseVars(org, customer),
        amount: money(row.total),
        due_date: fmtDate(row.due_at),
        link: row.stripe_payment_link || publicUrl(`/i/${row.id}`),
      }
    );
    const result = await dispatchMessage(admin, org, customer, automation.config, body, {
      subject: `Payment reminder from ${org.name}`,
      jobId: row.job_id,
    });
    if (result) {
      await admin
        .from("invoices")
        .update({ last_reminder_at: new Date().toISOString() })
        .eq("id", row.id);
      fired++;
    }
  }
  return fired;
}

// ── job_completed (inline + cron backstop) ───────────────────────────────────

/**
 * Fire all enabled job_completed automations for ONE job — called inline by
 * PATCH /api/jobs/[id] the moment a job is marked completed.
 */
export async function fireJobCompletedAutomations(
  db: SupabaseClient,
  org: Organization,
  job: Job
): Promise<void> {
  const { data } = await db
    .from("automations")
    .select("*")
    .eq("org_id", org.id)
    .eq("trigger_type", "job_completed")
    .eq("enabled", true);

  const { data: cust } = await db
    .from("customers")
    .select("*")
    .eq("id", job.customer_id)
    .maybeSingle();
  const customer = cust as Customer | null;

  for (const automation of (data || []) as Automation[]) {
    try {
      if (automation.config.action === "create_invoice_draft") {
        await ensureDraftInvoiceForJob(db, org, job);
      } else if (automation.config.action === "send_review_request" && customer) {
        await sendReviewRequestForJob(db, org, job, customer, automation.config);
      }
    } catch (err) {
      console.error("[automations] job_completed inline:", err);
    }
  }
}

/** Cron backstop: catch completed jobs the inline path missed (idempotent). */
async function sweepCompletedJobs(
  admin: SupabaseClient,
  org: Organization,
  automation: Automation
): Promise<number> {
  const { data } = await admin
    .from("jobs")
    .select("*")
    .eq("org_id", org.id)
    .in("status", ["completed", "paid"]);

  let fired = 0;
  for (const job of (data || []) as Job[]) {
    if (automation.config.action === "create_invoice_draft") {
      if (job.status !== "completed") continue; // paid jobs already billed
      const before = await admin
        .from("invoices")
        .select("id")
        .eq("job_id", job.id)
        .limit(1)
        .maybeSingle();
      if (before.data) continue;
      const inv = await ensureDraftInvoiceForJob(admin, org, job);
      if (inv) fired++;
    } else if (automation.config.action === "send_review_request") {
      const { data: existing } = await admin
        .from("reviews_requests")
        .select("id")
        .eq("job_id", job.id)
        .limit(1)
        .maybeSingle();
      if (existing) continue;
      const { data: cust } = await admin
        .from("customers")
        .select("*")
        .eq("id", job.customer_id)
        .maybeSingle();
      if (!cust) continue;
      const sent = await sendReviewRequestForJob(admin, org, job, cust as Customer, automation.config);
      if (sent) fired++;
    }
  }
  return fired;
}

// ── Review requests ──────────────────────────────────────────────────────────

/**
 * Create a reviews_requests row, then send the customer a link to /r/:id —
 * a redirect route that records the click before forwarding to Google/Facebook.
 * Skips quietly (returns false) if the org hasn't configured a review URL.
 * One request per job (idempotent).
 */
export async function sendReviewRequestForJob(
  db: SupabaseClient,
  org: Organization,
  job: Job,
  customer: Customer,
  config: AutomationConfig
): Promise<boolean> {
  const platform: ReviewPlatform = config.platform === "facebook" ? "facebook" : "google";
  const reviewUrl = platform === "google" ? org.google_review_url : org.facebook_review_url;
  if (!reviewUrl) {
    console.warn(`[automations] org ${org.name} has no ${platform} review URL — skipping review request`);
    return false;
  }

  const { data: existing } = await db
    .from("reviews_requests")
    .select("id")
    .eq("job_id", job.id)
    .limit(1)
    .maybeSingle();
  if (existing) return false;

  const { data: created, error } = await db
    .from("reviews_requests")
    .insert({
      org_id: org.id,
      customer_id: customer.id,
      job_id: job.id,
      platform,
      sent_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !created) return false;

  const body = renderTemplate(
    config.template ||
      "Thanks for choosing {{company}}, {{customer_name}}! If you were happy with our work, would you mind leaving us a quick review? {{link}}",
    { ...baseVars(org, customer), link: publicUrl(`/r/${created.id}`) }
  );
  await dispatchMessage(db, org, customer, { ...config, action: config.action === "send_review_request" ? "send_both" : config.action }, body, {
    subject: `How did we do? — ${org.name}`,
    jobId: job.id,
  });
  return true;
}

// ── maintenance_due ──────────────────────────────────────────────────────────

async function runMaintenanceReminders(
  admin: SupabaseClient,
  org: Organization,
  automation: Automation
): Promise<number> {
  const daysAhead = automation.config.days_ahead ?? 7;
  const horizon = new Date(Date.now() + daysAhead * 86_400_000).toISOString();

  const { data } = await admin
    .from("maintenance_plans")
    .select("*, customers(*)")
    .eq("org_id", org.id)
    .eq("status", "active")
    .not("next_service_at", "is", null)
    .lte("next_service_at", horizon);

  let fired = 0;
  for (const row of (data || []) as (MaintenancePlan & { customers: Customer | null })[]) {
    const customer = row.customers;
    if (!customer) continue;
    // One reminder per upcoming service: skip if we reminded after the point
    // where this service window opened (last_reminder_at within the window).
    if (row.last_reminder_at) {
      const windowOpened = new Date(row.next_service_at!).getTime() - daysAhead * 86_400_000;
      if (new Date(row.last_reminder_at).getTime() >= windowOpened) continue;
    }
    const body = renderTemplate(
      automation.config.template ||
        "Hi {{customer_name}}, your {{plan_type}} service with {{company}} is coming up around {{service_date}}. Reply here to schedule a time!",
      {
        ...baseVars(org, customer),
        plan_type: row.plan_type,
        service_date: fmtDate(row.next_service_at),
      }
    );
    const result = await dispatchMessage(admin, org, customer, automation.config, body, {
      subject: `Time to schedule your ${row.plan_type} — ${org.name}`,
    });
    if (result) {
      await admin
        .from("maintenance_plans")
        .update({ last_reminder_at: new Date().toISOString() })
        .eq("id", row.id);
      fired++;
    }
  }
  return fired;
}

// ── Shared dispatch ──────────────────────────────────────────────────────────

/** Route a rendered message according to the automation's action. */
async function dispatchMessage(
  db: SupabaseClient,
  org: Organization,
  customer: Customer,
  config: AutomationConfig,
  body: string,
  extra: { subject?: string; jobId?: string | null } = {}
): Promise<boolean> {
  const action = config.action || "send_both";
  if (action === "send_sms") {
    const r = await sendCustomerMessage(db, { org, customer, channel: "sms", body, ...extra });
    return r.ok;
  }
  if (action === "send_email") {
    const r = await sendCustomerMessage(db, { org, customer, channel: "email", body, ...extra });
    return r.ok;
  }
  // send_both (and message-bearing fallbacks)
  const r = await sendBoth(db, { org, customer, body, ...extra });
  return r.ok;
}
