# DECISIONS.md — assumptions made while building autonomously

Reasonable-default calls made without stopping to ask, with the why. Everything here
is changeable; nothing is load-bearing beyond its stated scope.

## Architecture

1. **Next.js 14 (not 15)** — the brief said "14+"; 14.2 keeps `cookies()` and route
   params synchronous, which the entire codebase assumes. Upgrading to 15 later means
   adopting async `cookies()`/`params` everywhere.
2. **Hand-written DB types** (`lib/types.ts`) instead of `supabase gen types` — no
   Supabase project existed at build time. The types mirror SUPABASE_SETUP.md exactly;
   switch to generated types whenever you like.
3. **No zod / no extra deps** — request validation is small hand-rolled guards in each
   route. Keeps the dependency surface at exactly the services the brief named.
4. **Mutations via API routes + `router.refresh()`** (not Server Actions) — the brief
   explicitly asked for grouped `/app/api/...` route handlers; one consistent pattern
   everywhere.
5. **vercel.json (not vercel.ts)** — the brief asked for vercel.json with the cron
   config. Vercel now also supports a typed `vercel.ts`; trivial to migrate.

## Schema additions beyond the brief (all documented in SUPABASE_SETUP.md)

6. **organizations**: added `twilio_phone` (maps inbound Twilio webhooks → org in
   multi-tenant setups), `email`, `google_review_url` / `facebook_review_url`
   (review-request targets), `default_tax_rate`.
7. **jobs**: added `lat`/`lng` (optional, feeds route ordering), `notes`, `checklist`
   jsonb, `completed_at` — required by the closeout feature.
8. **estimates**: added `tax_rate`, `subtotal`… and `followup_sent_at` as the
   follow-up automation's idempotency marker.
9. **invoices**: added `subtotal`/`tax_rate`/`tax`, `stripe_payment_link_id` (webhook
   fallback matching), `last_reminder_at` (reminder cadence marker).
10. **maintenance_plans**: added `price` (the brief's MRR dashboard needs a number),
    `last_reminder_at`. `billing_interval` includes `seasonal` = every 6 months.
11. **automations**: added `name` for the UI. `config.action` extends the brief's
    (send_sms | send_email | create_task) with `send_both`, `create_invoice_draft`,
    `send_review_request` — invoice drafting and review asks needed first-class
    actions; generic "create_task" had no task table to land in.

## Behavior

12. **Money is stored in dollars** (numeric 12,2) and converted to cents only at the
    Stripe boundary.
13. **Double-booking warns, never blocks** — same tech within ±2 h (assumed job
    duration; there's no duration field in v1).
14. **Public capability links** — `/e/:id`, `/i/:id`, `/r/:id` use the unguessable
    uuid as the access token (industry-standard for invoice/estimate links). Pages
    use the service-role client read-only + a single status-transition endpoint
    that only allows `sent → accepted|declined`.
15. **Stripe payment links carry ONE price for the invoice total** — Payment Links
    require pre-created Price objects; itemization lives on our public invoice page.
    Webhook matches by `metadata.invoice_id` AND falls back to the payment-link id.
16. **Stripe webhook returns 200 after a valid signature** even if our processing
    hiccups (logged) — prevents infinite retry storms; signature failures are 400.
17. **Estimate accepted ≠ auto-invoice** — the owner clicks convert (or job
    completion auto-drafts). Declining an estimate marks a `quoted` job `lost`.
18. **Re-sending an estimate doesn't reset `sent_at`** — so the follow-up clock and
    expiry don't restart on every re-send.
19. **Inbound SMS/calls from unknown numbers create a customer (named after the
    phone number) + a `lead` job** — leads must show up on the board, not just in a log.
    Org resolution: match `To` against `organizations.twilio_phone`, else if exactly
    one org exists, use it (the self-hosted case).
20. **Lead-source counters live in app logic** (`lib/leads.ts`), not DB triggers —
    visible, debuggable; `converted_leads` increments on a customer's FIRST revenue
    (detected via `lifetime_value` = 0 before payment).
21. **"Today" uses the org's IANA timezone** via a small toLocaleString round-trip
    helper instead of a tz library — day-boundary precision is all that's needed.
22. **Missed-call statuses** treated as missed: `no-answer`, `busy`, `failed`,
    `canceled` (caller gave up early — still a lead). Anonymous callers (no +E.164)
    are skipped.
23. **AI guardrails** — AI drafts are always placed in an editable box, never
    auto-sent; line-item prices are labeled as rough placeholders; lead parsing
    returns "" for unknown fields rather than guessing.
24. **Seed script is DB-only** (no Twilio/Resend/Stripe/Anthropic calls) and aborts
    if the demo owner exists, rather than risking duplicate demo data. Demo phone
    numbers are fake +1555 — real SMS sends to them will log as `failed` (expected).
25. **Maintenance "service done" flow is manual in v1** — owner updates
    `next_service_at` via `PATCH /api/maintenance/:id`; the reminder automation
    re-arms automatically once the date moves.

## Security & booking pass (2026-06-12, ported from Pinnacle's FEATURES.md)

27. **Public booking** lives at `/book/<org-uuid>` (same capability-link pattern as
    estimates/invoices) and is the ONLY route allowed to be iframed
    (`frame-ancestors *` for `/book/*`, `'none'` everywhere else). Bookings create a
    `lead` job with `scheduled_at` = the customer's requested time — visible on the
    board immediately, owner confirms by flipping status to `scheduled`.
28. **Geocoding** uses free OSM Nominatim (identifying UA, 24h cache, 5s timeout,
    never blocks job creation). lat/lng now auto-populate from the address.
29. **Turnstile is optional** everywhere: booking form verified by us
    (`TURNSTILE_SECRET_KEY`); login/signup tokens are verified by Supabase when its
    Attack Protection CAPTCHA is enabled. No keys → no captcha, nothing breaks.
30. **Rate limiter + cache are in-memory per instance** — exactly Pinnacle's model
    including its documented gap (resets on cold start; Upstash when scale demands).
31. Booking requests are logged into the comms thread as `channel='email',
    direction='inbound'` — the channel CHECK constraint allows only sms|email, and a
    `web` value wasn't worth a migration. Subject marks it "Website booking request".
32. Pinnacle items deliberately deferred (web-push, Sentry, cookie banner, OAuth)
    are listed with reasons in SECURITY.md.

## Build environment

26. **Project location**: built at `~/Documents/tradedesk` as a sibling of the repo
    the session started in (`pinnacle-handoff`), whose project rules forbid adding
    build pipelines to that codebase. TradeDesk is its own git repo.
