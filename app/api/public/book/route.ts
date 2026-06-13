import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { geocodeAddress } from "@/lib/geocode";
import { recordLead } from "@/lib/leads";
import { safeError, safeLog } from "@/lib/log";
import { sendSms } from "@/lib/twilio";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { appUrl, digitsOnly, fmtDateTime } from "@/lib/utils";
import type { Customer, Organization } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * PUBLIC website-booking endpoint — the spammiest surface in the app, so it
 * stacks every defense we have: per-IP rate limit, honeypot, optional
 * Turnstile, strict length caps, org existence check, PII-safe logging.
 *
 * On success: find-or-create the customer, record lead attribution
 * ('website'), geocode the address (best-effort), create a `lead` job carrying
 * the requested time, drop the request into the comms thread, confirm to the
 * customer by SMS, and ping the owner.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const rl = rateLimit(`book:${ip}`, 5, 10 * 60_000); // 5 bookings / 10 min / IP
  if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await req.json();

    // Honeypot: real users never fill the hidden "website" field.
    if (typeof body.website === "string" && body.website.trim() !== "") {
      safeLog("book", "honeypot tripped", { ip });
      return NextResponse.json({ ok: true }); // pretend success; tell bots nothing
    }

    const captcha = await verifyTurnstile(body.captcha_token, ip);
    if (!captcha.ok) return NextResponse.json({ error: captcha.error }, { status: 400 });

    const orgId = String(body.org_id || "");
    const name = String(body.name || "").trim().slice(0, 120);
    const phone = String(body.phone || "").trim().slice(0, 30);
    const email = String(body.email || "").trim().slice(0, 200);
    const address = String(body.address || "").trim().slice(0, 300);
    const description = String(body.description || "").trim().slice(0, 2000);
    const preferredAt = body.preferred_at ? new Date(body.preferred_at) : null;
    const preferredIso =
      preferredAt && !Number.isNaN(preferredAt.getTime()) ? preferredAt.toISOString() : null;

    if (!orgId || !name || !phone || !description) {
      return NextResponse.json({ error: "name, phone, and description are required" }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const { data: orgRow } = await admin
      .from("organizations")
      .select("*")
      .eq("id", orgId)
      .maybeSingle();
    const org = orgRow as Organization | null;
    if (!org) return NextResponse.json({ error: "Unknown business" }, { status: 404 });

    // Find-or-create customer: match phone digits first, then email.
    let customer: Customer | null = null;
    const targetDigits = digitsOnly(phone);
    const { data: candidates } = await admin
      .from("customers")
      .select("*")
      .eq("org_id", org.id)
      .or(`phone.not.is.null${email ? `,email.eq.${email.toLowerCase()}` : ""}`);
    customer =
      ((candidates || []) as Customer[]).find(
        (c) =>
          (targetDigits && digitsOnly(c.phone) === targetDigits) ||
          (email && (c.email || "").toLowerCase() === email.toLowerCase())
      ) || null;

    const isNewLead = !customer;
    if (!customer) {
      const { data: created, error } = await admin
        .from("customers")
        .insert({
          org_id: org.id,
          name,
          phone,
          email: email || null,
          address: address || null,
          lead_source: "website",
        })
        .select("*")
        .single();
      if (error || !created) throw new Error(`customer create failed: ${error?.message}`);
      customer = created as Customer;
      await recordLead(admin, org.id, "website");
    }

    // Routing coords, best-effort and silent on failure.
    const coords = await geocodeAddress(address || customer.address);

    const { data: job, error: jobErr } = await admin
      .from("jobs")
      .insert({
        org_id: org.id,
        customer_id: customer.id,
        status: "lead", // owner confirms before it becomes 'scheduled'
        scheduled_at: preferredIso, // requested time — shows on the board immediately
        address: address || customer.address,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        description,
        job_type: "website booking",
      })
      .select("id")
      .single();
    if (jobErr) throw new Error(`job create failed: ${jobErr.message}`);

    // Drop the request into the unified thread so it reads like any inbound message.
    await admin.from("messages").insert({
      org_id: org.id,
      customer_id: customer.id,
      job_id: job.id,
      channel: "email",
      direction: "inbound",
      subject: "Website booking request",
      body:
        description + (preferredIso ? `\n\nRequested time: ${fmtDateTime(preferredIso)}` : ""),
      status: "received",
      sent_at: new Date().toISOString(),
    });

    // Confirmations — best-effort, never block the booking on SMS failures.
    if (customer.phone) {
      await sendSms({
        to: customer.phone,
        from: org.twilio_phone,
        body: `Thanks ${name.split(" ")[0]}! ${org.name} received your request${
          preferredIso ? ` for ${fmtDateTime(preferredIso)}` : ""
        } and will confirm shortly.`,
      });
    }
    if (org.phone) {
      await sendSms({
        to: org.phone,
        from: org.twilio_phone,
        body: `New website booking: ${name} — "${description.slice(0, 100)}"${
          preferredIso ? ` — requested ${fmtDateTime(preferredIso)}` : ""
        }. ${appUrl()}/jobs`,
      });
    }

    safeLog("book", "booking created", { org: org.id, job: job.id, newLead: isNewLead, ip });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    safeError("book", "booking failed", { ip, err: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not submit your request — please call us" }, { status: 500 });
  }
}
