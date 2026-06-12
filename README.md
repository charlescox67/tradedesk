# TradeDesk

All-in-one back office for 1–10 person trades businesses (HVAC, plumbing, electrical,
lawn care). Automates the **communication → follow-up → payment** loop so the owner
can stay in the field:

- **Scheduling & dispatch** — day board, tech assignment, double-booking warnings,
  route-order suggestion (haversine nearest-neighbor, no maps API)
- **Communication hub** — unified SMS (Twilio) + email (Resend) thread per customer,
  one composer, "tech en route" one-tap text, AI-drafted replies you edit before sending
- **Estimates** — AI line-item generation from a plain-English description, public
  accept/decline links, automatic follow-up when customers go quiet
- **Invoices & payments** — one-click estimate→invoice, Stripe payment links,
  webhook-confirmed payment (manual HMAC verification), automatic overdue reminders
- **Lead attribution** — leads / conversion / revenue per source, auto-tracked
- **Missed-call text-back** — unanswered calls instantly text the customer back and
  create a lead
- **Review generation** — automatic post-job review asks with click tracking
- **Job closeout** — photos (Supabase Storage), notes, checklist, AI customer summary
- **Maintenance plans** — recurring revenue with Stripe subscriptions + MRR dashboard
- **Automations engine** — every rule above is a row in `automations`: toggle,
  retime, and re-template from the UI; a single cron route executes them

**Stack**: Next.js 14 (App Router, TS) · Tailwind · Supabase (Postgres/Auth/Storage/RLS) ·
Stripe · Twilio · Resend · Anthropic Claude (`claude-sonnet-4-6`) · Vercel.

> The UI is intentionally bare — every page component starts with
> `/* TODO: redesign */`. Function first, paint later.

## Quick start

1. **Backend**: follow [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) top to bottom —
   it contains every table, policy, trigger, the storage bucket, all env vars, and
   a numbered checklist. (This is the only manual setup.)
2. ```bash
   cp .env.example .env.local   # fill in Supabase + Anthropic at minimum
   npm install
   npm run seed                 # demo data: owner@tradedesk.demo / demo-password-123
   npm run dev
   ```
3. Sign in at http://localhost:3000/login with the seeded owner account.

Stripe / Twilio / Resend env vars are optional locally — those features return clear
"not configured" errors instead of crashing.

## Project layout

```
app/
  (app)/            authenticated shell: dashboard, jobs, customers, messages,
                    estimates, invoices, lead-sources, maintenance, automations, settings
  e/[id]  i/[id]    public estimate / invoice pages (capability links)
  r/[id]            review-click redirect (records click, bounces to Google/FB)
  api/
    jobs, customers, messages, estimates, invoices, maintenance, automations,
    org, team, reviews, public/estimates/respond
    ai/             draft-reply · line-items · job-summary · parse-lead
    webhooks/       stripe (manual HMAC) · twilio/sms · twilio/voice · twilio/voice-status
    cron/run-automations
components/         small client components (forms, composer, editors)
lib/                supabase clients · auth · ai · stripe · twilio · resend ·
                    messaging · automations · billing · leads · utils
scripts/seed.ts     demo data (DB-only, no external API calls)
```

## The automations engine

Rules live in the `automations` table (`trigger_type`, `enabled`, `config` jsonb with
`action`, timing, and a `{{placeholder}}` template). Two execution paths share one
implementation (`lib/automations.ts`):

- **Cron sweep** — `GET /api/cron/run-automations` (auth: `Authorization: Bearer CRON_SECRET`)
  evaluates time-based rules: estimate follow-ups, overdue invoices (+status flip),
  maintenance reminders, and an idempotent completed-jobs backstop.
- **Inline fires** — job completed (PATCH /api/jobs/:id) and missed calls
  (Twilio voice-status webhook) trigger instantly.

Idempotency markers (`followup_sent_at`, `last_reminder_at`, one-invoice-per-job,
one-review-per-job) make the cron safe at any frequency.

**Vercel Cron**: `vercel.json` schedules every 15 min. **Hobby plan caps crons at
once daily** — change the schedule to `0 13 * * *` or call the endpoint from an
external scheduler with the same bearer header.

## Webhooks (production wiring)

| Service | URL | Notes |
|---|---|---|
| Stripe | `POST /api/webhooks/stripe` | events: `checkout.session.completed`, `customer.subscription.deleted`. Signature verified by **manual HMAC-SHA256 over the raw body** (`lib/stripe.ts`) with timestamp tolerance. |
| Twilio SMS | `POST /api/webhooks/twilio/sms` | "A message comes in". Validates `X-Twilio-Signature`; logs into the thread; unknown numbers become customers + lead jobs. |
| Twilio Voice | `POST /api/webhooks/twilio/voice` | "A call comes in". Forwards to the org's phone (20s); the `<Dial action>` posts to… |
| Twilio Voice status | `POST /api/webhooks/twilio/voice-status` | …which sends the missed-call text-back + creates the lead when unanswered. |

Twilio signature validation reconstructs the public URL from `NEXT_PUBLIC_APP_URL` —
it must exactly match your deployed origin. For local curl testing set
`TWILIO_SKIP_SIGNATURE_VALIDATION=true` (never in production).

## Local development against Stripe

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
# put the whsec_... it prints into .env.local as STRIPE_WEBHOOK_SECRET
stripe trigger checkout.session.completed   # or pay a real test payment link
```

## Deploy to Vercel

```bash
vercel        # preview
vercel --prod # production
```
Then: add every env var from SUPABASE_SETUP.md §7 (with `NEXT_PUBLIC_APP_URL` set to
the production URL), confirm the cron appears under Project → Settings → Cron Jobs,
and wire the Stripe/Twilio webhooks to the production URLs (checklist §8–§10).

## Useful commands

```bash
npm run dev         # local dev server
npm run typecheck   # tsc --noEmit
npm run build       # production build
npm run seed        # seed demo data (aborts if already seeded)
```
