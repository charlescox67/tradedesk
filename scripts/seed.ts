/**
 * TradeDesk demo seeder.
 *
 * Run AFTER executing SUPABASE_SETUP.md in your Supabase project:
 *   npm run seed
 *
 * Creates: 1 demo org (via the signup trigger), 1 owner + 2 techs,
 * 5 customers, jobs in every interesting state, estimates, invoices,
 * a message thread, a maintenance plan, lead-source stats, and a review
 * request — so every page has something on it.
 *
 * DB-only: never calls Twilio/Resend/Stripe/Anthropic.
 * Idempotency: aborts if the demo owner already exists (delete the
 * "Demo Heating & Air" org / owner@tradedesk.demo user to re-seed).
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

// ── tiny .env loader (no dotenv dependency) ──────────────────────────────────
for (const file of [".env.local", ".env"]) {
  const p = path.join(process.cwd(), file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (set them in .env.local)");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const OWNER_EMAIL = "owner@tradedesk.demo";
const DEMO_PASSWORD = "demo-password-123";

const daysFromNow = (d: number, hour = 9) => {
  const t = new Date();
  t.setDate(t.getDate() + d);
  t.setHours(hour, 0, 0, 0);
  return t.toISOString();
};

async function main() {
  console.log("Seeding TradeDesk demo data…");

  // ── owner (signup trigger creates org + profile + default automations) ─────
  const { data: existing } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (existing?.users.some((u) => u.email === OWNER_EMAIL)) {
    console.error(`✋ ${OWNER_EMAIL} already exists — demo data is already seeded.`);
    console.error("   Delete that user (and the Demo Heating & Air org) in Supabase to re-seed.");
    process.exit(1);
  }

  const { data: ownerRes, error: ownerErr } = await admin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: "Dale Owner", org_name: "Demo Heating & Air", trade_type: "hvac" },
  });
  if (ownerErr || !ownerRes.user) throw new Error(`owner create failed: ${ownerErr?.message}`);
  const ownerId = ownerRes.user.id;

  // The handle_new_user trigger runs synchronously, but poll defensively.
  let orgId = "";
  for (let i = 0; i < 10 && !orgId; i++) {
    const { data } = await admin.from("profiles").select("org_id").eq("id", ownerId).maybeSingle();
    if (data?.org_id) orgId = data.org_id;
    else await new Promise((r) => setTimeout(r, 500));
  }
  if (!orgId) throw new Error("Signup trigger didn't create the org — did you run SUPABASE_SETUP.md?");
  console.log(`✓ owner + org created (${orgId})`);

  await admin
    .from("organizations")
    .update({
      phone: "+15125550100",
      twilio_phone: "+15125550199",
      address: "4501 Spicewood Springs Rd, Austin, TX",
      email: "office@demoheatingair.test",
      default_tax_rate: 8.25,
      google_review_url: "https://g.page/r/demo-heating-air/review",
    })
    .eq("id", orgId);

  // ── techs (org_id metadata → trigger attaches them to the demo org) ────────
  const techIds: string[] = [];
  for (const t of [
    { email: "marcus@tradedesk.demo", full_name: "Marcus Reyes" },
    { email: "jenny@tradedesk.demo", full_name: "Jenny Park" },
  ]) {
    const { data, error } = await admin.auth.admin.createUser({
      email: t.email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: t.full_name, org_id: orgId, role: "tech" },
    });
    if (error || !data.user) throw new Error(`tech create failed: ${error?.message}`);
    techIds.push(data.user.id);
  }
  console.log("✓ 2 techs created");

  // ── customers (varied lead sources; fake +1555 numbers won't really text) ──
  const customersSeed = [
    { name: "Rita Alvarez", phone: "+15555550101", email: "rita@example.test", address: "1200 Barton Hills Dr, Austin, TX", lead_source: "google", lifetime_value: 1450.0, lat: 30.254, lng: -97.773 },
    { name: "Tom Becker", phone: "+15555550102", email: "tom@example.test", address: "2304 E 6th St, Austin, TX", lead_source: "referral", lifetime_value: 0, lat: 30.262, lng: -97.717 },
    { name: "Grace Liu", phone: "+15555550103", email: "grace@example.test", address: "5900 Cameron Rd, Austin, TX", lead_source: "facebook", lifetime_value: 0, lat: 30.324, lng: -97.697 },
    { name: "+15555550104", phone: "+15555550104", email: null, address: null, lead_source: "missed_call", lifetime_value: 0, lat: null, lng: null },
    { name: "Hal Jordan", phone: "+15555550105", email: "hal@example.test", address: "8704 Mesa Dr, Austin, TX", lead_source: "yard_sign", lifetime_value: 320.0, lat: 30.369, lng: -97.759 },
  ];
  const customerIds: string[] = [];
  for (const c of customersSeed) {
    const { lat: _lat, lng: _lng, ...row } = c;
    const { data, error } = await admin
      .from("customers")
      .insert({ org_id: orgId, ...row })
      .select("id")
      .single();
    if (error) throw new Error(`customer insert failed: ${error.message}`);
    customerIds.push(data.id);
  }
  console.log("✓ 5 customers created");

  // ── lead source counters (consistent with the rows above) ──────────────────
  await admin.from("lead_sources").insert([
    { org_id: orgId, name: "google", total_leads: 1, converted_leads: 1, total_revenue: 1450.0 },
    { org_id: orgId, name: "referral", total_leads: 1, converted_leads: 0, total_revenue: 0 },
    { org_id: orgId, name: "facebook", total_leads: 1, converted_leads: 0, total_revenue: 0 },
    { org_id: orgId, name: "missed_call", total_leads: 1, converted_leads: 0, total_revenue: 0 },
    { org_id: orgId, name: "yard_sign", total_leads: 1, converted_leads: 1, total_revenue: 320.0 },
  ]);

  // ── jobs in every interesting state ────────────────────────────────────────
  const insertJob = async (row: Record<string, unknown>) => {
    const { data, error } = await admin
      .from("jobs")
      .insert({ org_id: orgId, ...row })
      .select("id")
      .single();
    if (error) throw new Error(`job insert failed: ${error.message}`);
    return data.id as string;
  };

  const jobToday1 = await insertJob({
    customer_id: customerIds[0], status: "scheduled", assigned_tech_id: techIds[0],
    scheduled_at: daysFromNow(0, 9), address: customersSeed[0].address,
    lat: customersSeed[0].lat, lng: customersSeed[0].lng,
    description: "AC not cooling — suspected capacitor", job_type: "repair", total_amount: 380,
  });
  const jobToday2 = await insertJob({
    customer_id: customerIds[4], status: "scheduled", assigned_tech_id: techIds[0],
    scheduled_at: daysFromNow(0, 13), address: customersSeed[4].address,
    lat: customersSeed[4].lat, lng: customersSeed[4].lng,
    description: "Seasonal tune-up (maintenance plan)", job_type: "maintenance", total_amount: 0,
  });
  const jobCompleted = await insertJob({
    customer_id: customerIds[1], status: "completed", assigned_tech_id: techIds[1],
    scheduled_at: daysFromNow(-2, 10), completed_at: daysFromNow(-2, 14),
    address: customersSeed[1].address, lat: customersSeed[1].lat, lng: customersSeed[1].lng,
    description: "Replace blower motor", job_type: "repair", total_amount: 640,
    notes: "Replaced ECM blower motor, cleaned squirrel cage, verified static pressure within spec.",
    checklist: [
      { text: "Old motor disposed", done: true },
      { text: "Amp draw verified", done: true },
      { text: "Thermostat cycle test", done: true },
    ],
  });
  const jobQuoted = await insertJob({
    customer_id: customerIds[2], status: "quoted",
    address: customersSeed[2].address, lat: customersSeed[2].lat, lng: customersSeed[2].lng,
    description: "Full system replacement — 3-ton condenser + coil", job_type: "install", total_amount: 8450,
  });
  await insertJob({
    customer_id: customerIds[3], status: "lead",
    description: "Missed call — texted back automatically", job_type: null, total_amount: 0,
  });
  const jobPaid = await insertJob({
    customer_id: customerIds[0], status: "paid", assigned_tech_id: techIds[1],
    scheduled_at: daysFromNow(-20, 11), completed_at: daysFromNow(-20, 15),
    address: customersSeed[0].address, description: "Spring tune-up + refrigerant top-off",
    job_type: "maintenance", total_amount: 1450,
  });
  console.log("✓ 6 jobs created");

  // ── estimates ───────────────────────────────────────────────────────────────
  // Sent 5 days ago with no response → the follow-up automation will fire on
  // the next cron run (days_after default = 3).
  const estLineItems = [
    { description: "3-ton 16 SEER condenser (equipment)", qty: 1, unit_price: 4200 },
    { description: "Evaporator coil", qty: 1, unit_price: 1400 },
    { description: "New lineset + fittings", qty: 1, unit_price: 650 },
    { description: "Labor — removal & install", qty: 16, unit_price: 125 },
  ];
  const estSubtotal = 4200 + 1400 + 650 + 16 * 125;
  const estTax = Math.round(estSubtotal * 0.0825 * 100) / 100;
  const { data: estSent, error: estErr } = await admin
    .from("estimates")
    .insert({
      org_id: orgId, job_id: jobQuoted, customer_id: customerIds[2],
      line_items: estLineItems, subtotal: estSubtotal, tax_rate: 8.25, tax: estTax,
      total: estSubtotal + estTax, status: "sent",
      sent_at: daysFromNow(-5, 10), expires_at: daysFromNow(25, 10),
    })
    .select("id")
    .single();
  if (estErr) throw new Error(estErr.message);

  // Accepted estimate backing the completed job (ready to convert → invoice).
  const accItems = [
    { description: "ECM blower motor (part)", qty: 1, unit_price: 420 },
    { description: "Labor — diagnose & replace", qty: 2, unit_price: 110 },
  ];
  await admin.from("estimates").insert({
    org_id: orgId, job_id: jobCompleted, customer_id: customerIds[1],
    line_items: accItems, subtotal: 640, tax_rate: 0, tax: 0, total: 640,
    status: "accepted", sent_at: daysFromNow(-4, 9), expires_at: daysFromNow(26, 9),
  });
  console.log("✓ estimates created (1 sent-awaiting-response, 1 accepted)");

  // ── invoices ────────────────────────────────────────────────────────────────
  // Overdue invoice → the invoice_overdue automation flips/reminds on next cron.
  await admin.from("invoices").insert({
    org_id: orgId, job_id: jobToday1, customer_id: customerIds[0],
    line_items: [{ description: "Capacitor replacement + service call", qty: 1, unit_price: 380 }],
    subtotal: 380, tax_rate: 0, tax: 0, total: 380,
    status: "sent", sent_at: daysFromNow(-10, 9), due_at: daysFromNow(-3, 9),
  });
  await admin.from("invoices").insert({
    org_id: orgId, job_id: jobPaid, customer_id: customerIds[0],
    line_items: [{ description: "Spring tune-up + 2lb R-410A", qty: 1, unit_price: 1450 }],
    subtotal: 1450, tax_rate: 0, tax: 0, total: 1450,
    status: "paid", sent_at: daysFromNow(-19, 9), due_at: daysFromNow(-5, 9), paid_at: daysFromNow(-15, 9),
  });
  console.log("✓ invoices created (1 overdue-pending, 1 paid)");

  // ── message thread (Rita) ───────────────────────────────────────────────────
  const msgs = [
    { direction: "inbound", body: "Hi, our AC stopped cooling last night. Can someone come out?", hoursAgo: 30 },
    { direction: "outbound", body: "Hi Rita, sorry to hear that! We can have Marcus out tomorrow at 9am — does that work?", hoursAgo: 29 },
    { direction: "inbound", body: "9am works great, thank you!", hoursAgo: 28 },
    { direction: "outbound", body: "You're booked for 9am. You'll get a text when Marcus is on the way.", hoursAgo: 28 },
  ];
  for (const m of msgs) {
    await admin.from("messages").insert({
      org_id: orgId, customer_id: customerIds[0], job_id: jobToday1,
      channel: "sms", direction: m.direction, body: m.body,
      status: m.direction === "inbound" ? "received" : "sent",
      sent_at: new Date(Date.now() - m.hoursAgo * 3_600_000).toISOString(),
    });
  }
  console.log("✓ message thread created");

  // ── maintenance plan (drives MRR + the maintenance_due automation) ─────────
  await admin.from("maintenance_plans").insert({
    org_id: orgId, customer_id: customerIds[4],
    plan_type: "Comfort Club — 2 tune-ups/yr", billing_interval: "monthly", price: 29,
    next_service_at: daysFromNow(5, 9), next_bill_at: daysFromNow(12, 0), status: "active",
  });
  console.log("✓ maintenance plan created ($29/mo)");

  // ── review request (sent + clicked, so the tracking UI has data) ───────────
  await admin.from("reviews_requests").insert({
    org_id: orgId, customer_id: customerIds[0], job_id: jobPaid,
    platform: "google", sent_at: daysFromNow(-14, 16), clicked: true, clicked_at: daysFromNow(-14, 18),
  });

  // Sanity: default automations from the signup trigger.
  const { count } = await admin
    .from("automations")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId);
  console.log(`✓ ${count ?? 0} automation rules present (seeded by signup trigger)`);

  console.log(`
──────────────────────────────────────────────
Demo ready. Sign in at /login with:

  owner:  ${OWNER_EMAIL}  /  ${DEMO_PASSWORD}
  tech:   marcus@tradedesk.demo  /  ${DEMO_PASSWORD}
  tech:   jenny@tradedesk.demo   /  ${DEMO_PASSWORD}

Note: demo phone numbers are fake (+1555…) — SMS sends
will log as "failed" in the thread, which is expected.
──────────────────────────────────────────────`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
