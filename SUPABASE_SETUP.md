# SUPABASE_SETUP.md — TradeDesk backend setup

Everything you need to paste into Supabase, **in order**. Each SQL block goes into
the Supabase Dashboard → **SQL Editor** → New query → Run. Run the blocks in the
order they appear (1 → 6); they are dependency-ordered.

> ⚠ **Copy ONLY the SQL inside each gray code box** — never the surrounding text.
> Every block is **safe to re-run** (idempotent), so if something fails partway,
> fix it and run the whole block again. Run sections one at a time, in order.

At the end: the exact environment variables for Vercel + local dev, and a numbered
do-this-in-order checklist.

---

## 1. Extensions + helper functions

```sql
-- gen_random_uuid() lives in pgcrypto (enabled by default on Supabase, but be explicit)
create extension if not exists pgcrypto;

-- The two `language sql` helpers below reference public.profiles, which is
-- created in section 2. Postgres validates SQL function bodies at CREATE time,
-- so we turn that off for this session (the body is still checked at first
-- execution). This is why section 1 must NOT error about missing tables.
set check_function_bodies = off;

-- ── RLS helpers ───────────────────────────────────────────────────────────────
-- SECURITY DEFINER so policies can look up the caller's org/role WITHOUT
-- recursively triggering RLS on profiles. STABLE → evaluated once per query.

create or replace function public.user_org_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select org_id from public.profiles where id = auth.uid()
$$;

create or replace function public.user_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

-- ── updated_at maintenance ────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
```

---

## 2. Tables (dependency order)

```sql
-- ══ organizations — the multi-tenant root ════════════════════════════════════
create table if not exists public.organizations (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  trade_type          text not null default 'general',
  timezone            text not null default 'America/New_York',
  phone               text,            -- owner's real phone (missed calls forward here)
  twilio_phone        text,            -- the org's Twilio number (maps inbound webhooks → org)
  address             text,
  email               text,
  google_review_url   text,
  facebook_review_url text,
  default_tax_rate    numeric(5,2) not null default 0,
  stripe_customer_id  text,
  subscription_tier   text not null default 'starter',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- ══ profiles — extends auth.users ════════════════════════════════════════════
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  full_name   text not null,
  role        text not null default 'tech' check (role in ('owner','admin','tech')),
  phone       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ══ customers ════════════════════════════════════════════════════════════════
create table if not exists public.customers (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  name           text not null,
  phone          text,
  email          text,
  address        text,
  notes          text,
  lead_source    text,
  lifetime_value numeric(12,2) not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ══ jobs ═════════════════════════════════════════════════════════════════════
create table if not exists public.jobs (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  customer_id      uuid not null references public.customers(id) on delete cascade,
  status           text not null default 'lead' check (status in
                     ('lead','quoted','scheduled','in_progress','completed','invoiced','paid','lost')),
  assigned_tech_id uuid references public.profiles(id) on delete set null,
  scheduled_at     timestamptz,
  address          text,
  lat              double precision,   -- optional, enables route-order suggestion
  lng              double precision,
  description      text,
  job_type         text,
  total_amount     numeric(12,2) not null default 0,
  notes            text,               -- closeout / technician notes
  checklist        jsonb not null default '[]'::jsonb,  -- [{text, done}]
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ══ estimates ════════════════════════════════════════════════════════════════
create table if not exists public.estimates (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  job_id            uuid not null references public.jobs(id) on delete cascade,
  customer_id       uuid not null references public.customers(id) on delete cascade,
  line_items        jsonb not null default '[]'::jsonb,  -- [{description, qty, unit_price}]
  subtotal          numeric(12,2) not null default 0,
  tax_rate          numeric(5,2) not null default 0,
  tax               numeric(12,2) not null default 0,
  total             numeric(12,2) not null default 0,
  status            text not null default 'draft' check (status in
                      ('draft','sent','accepted','declined','expired')),
  sent_at           timestamptz,
  expires_at        timestamptz,
  followup_sent_at  timestamptz,      -- idempotency marker for the follow-up automation
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ══ invoices ═════════════════════════════════════════════════════════════════
create table if not exists public.invoices (
  id                      uuid primary key default gen_random_uuid(),
  org_id                  uuid not null references public.organizations(id) on delete cascade,
  job_id                  uuid not null references public.jobs(id) on delete cascade,
  customer_id             uuid not null references public.customers(id) on delete cascade,
  estimate_id             uuid references public.estimates(id) on delete set null,
  line_items              jsonb not null default '[]'::jsonb,
  subtotal                numeric(12,2) not null default 0,
  tax_rate                numeric(5,2) not null default 0,
  tax                     numeric(12,2) not null default 0,
  total                   numeric(12,2) not null default 0,
  status                  text not null default 'draft' check (status in
                            ('draft','sent','paid','overdue')),
  stripe_payment_link     text,        -- the URL customers pay at
  stripe_payment_link_id  text,        -- plink_… id (webhook fallback matching)
  sent_at                 timestamptz,
  paid_at                 timestamptz,
  due_at                  timestamptz,
  last_reminder_at        timestamptz, -- idempotency marker for overdue reminders
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- ══ messages — the full comms log (SMS + email, both directions) ═════════════
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  job_id      uuid references public.jobs(id) on delete set null,
  channel     text not null check (channel in ('sms','email')),
  direction   text not null check (direction in ('inbound','outbound')),
  subject     text,                    -- email only
  body        text not null,
  status      text not null default 'sent',  -- sent | failed | received
  sent_at     timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ══ automations — the rules engine config ════════════════════════════════════
create table if not exists public.automations (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  name         text not null default '',
  trigger_type text not null check (trigger_type in
                 ('estimate_sent_no_response','invoice_overdue','job_completed',
                  'missed_call','maintenance_due')),
  enabled      boolean not null default true,
  config       jsonb not null default '{}'::jsonb,
  -- config keys: action (send_sms|send_email|send_both|create_invoice_draft|send_review_request),
  --              days_after, repeat_days, days_ahead, template, platform
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ══ lead_sources — attribution counters ══════════════════════════════════════
create table if not exists public.lead_sources (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  name            text not null,
  total_leads     integer not null default 0,
  converted_leads integer not null default 0,
  total_revenue   numeric(12,2) not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (org_id, name)
);

-- ══ maintenance_plans — recurring revenue ════════════════════════════════════
create table if not exists public.maintenance_plans (
  id                     uuid primary key default gen_random_uuid(),
  org_id                 uuid not null references public.organizations(id) on delete cascade,
  customer_id            uuid not null references public.customers(id) on delete cascade,
  plan_type              text not null,
  billing_interval       text not null default 'monthly' check (billing_interval in
                           ('monthly','quarterly','seasonal','annual')),
  price                  numeric(12,2) not null default 0,  -- per billing interval
  next_service_at        timestamptz,
  next_bill_at           timestamptz,
  status                 text not null default 'active' check (status in
                           ('active','paused','canceled')),
  stripe_subscription_id text,
  last_reminder_at       timestamptz,  -- idempotency marker for service reminders
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

-- ══ reviews_requests — review-ask tracking ═══════════════════════════════════
create table if not exists public.reviews_requests (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  job_id      uuid references public.jobs(id) on delete set null,
  platform    text not null default 'google' check (platform in ('google','facebook')),
  sent_at     timestamptz not null default now(),
  clicked     boolean not null default false,
  clicked_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ══ job_photos — closeout documentation (files live in Storage) ══════════════
create table if not exists public.job_photos (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  job_id       uuid not null references public.jobs(id) on delete cascade,
  storage_path text not null,          -- '<org_id>/<job_id>/<filename>' in bucket job-photos
  caption      text,
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
```

---

## 3. Indexes + updated_at triggers

```sql
-- ── indexes the app's hot queries rely on ────────────────────────────────────
create index if not exists idx_profiles_org          on public.profiles (org_id);
create index if not exists idx_customers_org         on public.customers (org_id);
create index if not exists idx_customers_org_phone   on public.customers (org_id, phone);
create index if not exists idx_jobs_org_sched        on public.jobs (org_id, scheduled_at);
create index if not exists idx_jobs_org_status       on public.jobs (org_id, status);
create index if not exists idx_jobs_customer         on public.jobs (customer_id);
create index if not exists idx_jobs_tech_sched       on public.jobs (assigned_tech_id, scheduled_at);
create index if not exists idx_estimates_org_status  on public.estimates (org_id, status, sent_at);
create index if not exists idx_estimates_job         on public.estimates (job_id);
create index if not exists idx_invoices_org_status   on public.invoices (org_id, status, due_at);
create index if not exists idx_invoices_job          on public.invoices (job_id);
create index if not exists idx_invoices_plink        on public.invoices (stripe_payment_link_id);
create index if not exists idx_messages_org_cust     on public.messages (org_id, customer_id, sent_at);
create index if not exists idx_messages_org_sent     on public.messages (org_id, sent_at desc);
create index if not exists idx_automations_org       on public.automations (org_id, trigger_type);
create index if not exists idx_lead_sources_org      on public.lead_sources (org_id);
create index if not exists idx_plans_org_service     on public.maintenance_plans (org_id, status, next_service_at);
create index if not exists idx_plans_sub             on public.maintenance_plans (stripe_subscription_id);
create index if not exists idx_reviews_org           on public.reviews_requests (org_id);
create index if not exists idx_reviews_job           on public.reviews_requests (job_id);
create index if not exists idx_photos_job            on public.job_photos (job_id);

-- ── updated_at triggers (one per table; OR REPLACE → re-runnable) ────────────
create or replace trigger trg_orgs_updated        before update on public.organizations     for each row execute function public.set_updated_at();
create or replace trigger trg_profiles_updated    before update on public.profiles          for each row execute function public.set_updated_at();
create or replace trigger trg_customers_updated   before update on public.customers         for each row execute function public.set_updated_at();
create or replace trigger trg_jobs_updated        before update on public.jobs              for each row execute function public.set_updated_at();
create or replace trigger trg_estimates_updated   before update on public.estimates         for each row execute function public.set_updated_at();
create or replace trigger trg_invoices_updated    before update on public.invoices          for each row execute function public.set_updated_at();
create or replace trigger trg_messages_updated    before update on public.messages          for each row execute function public.set_updated_at();
create or replace trigger trg_automations_updated before update on public.automations       for each row execute function public.set_updated_at();
create or replace trigger trg_leadsrc_updated     before update on public.lead_sources      for each row execute function public.set_updated_at();
create or replace trigger trg_plans_updated       before update on public.maintenance_plans for each row execute function public.set_updated_at();
create or replace trigger trg_reviews_updated     before update on public.reviews_requests  for each row execute function public.set_updated_at();
create or replace trigger trg_photos_updated      before update on public.job_photos        for each row execute function public.set_updated_at();
```

---

## 4. Row Level Security

```sql
-- RLS is the real tenant boundary — every row is scoped to the caller's org
-- via public.user_org_id(). The service-role key (webhooks/cron/seed) bypasses
-- RLS by design; user sessions cannot.

-- ── start clean: drop any existing policies on our tables (re-runnable) ──────
do $$
declare
  pol record;
begin
  for pol in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('organizations','profiles','customers','jobs','estimates',
                        'invoices','messages','automations','lead_sources',
                        'maintenance_plans','reviews_requests','job_photos')
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- ── enable RLS everywhere ─────────────────────────────────────────────────────
alter table public.organizations     enable row level security;
alter table public.profiles          enable row level security;
alter table public.customers         enable row level security;
alter table public.jobs              enable row level security;
alter table public.estimates         enable row level security;
alter table public.invoices          enable row level security;
alter table public.messages          enable row level security;
alter table public.automations       enable row level security;
alter table public.lead_sources      enable row level security;
alter table public.maintenance_plans enable row level security;
alter table public.reviews_requests  enable row level security;
alter table public.job_photos        enable row level security;

-- ── organizations: members read; owner/admin write; rows are created only by
--    the signup trigger (definer) or service role ─────────────────────────────
create policy "org members read their org"
  on public.organizations for select
  using (id = public.user_org_id());

create policy "owner/admin update their org"
  on public.organizations for update
  using (id = public.user_org_id() and public.user_role() in ('owner','admin'));

-- ── profiles: see your org's roster; edit yourself ───────────────────────────
create policy "org members read org profiles"
  on public.profiles for select
  using (org_id = public.user_org_id() or id = auth.uid());

create policy "users update own profile"
  on public.profiles for update
  using (id = auth.uid());

-- ── every business table: full CRUD inside your own org ─────────────────────
-- (same four policies, repeated per table)

create policy "org select" on public.customers for select using (org_id = public.user_org_id());
create policy "org insert" on public.customers for insert with check (org_id = public.user_org_id());
create policy "org update" on public.customers for update using (org_id = public.user_org_id());
create policy "org delete" on public.customers for delete using (org_id = public.user_org_id());

create policy "org select" on public.jobs for select using (org_id = public.user_org_id());
create policy "org insert" on public.jobs for insert with check (org_id = public.user_org_id());
create policy "org update" on public.jobs for update using (org_id = public.user_org_id());
create policy "org delete" on public.jobs for delete using (org_id = public.user_org_id());

create policy "org select" on public.estimates for select using (org_id = public.user_org_id());
create policy "org insert" on public.estimates for insert with check (org_id = public.user_org_id());
create policy "org update" on public.estimates for update using (org_id = public.user_org_id());
create policy "org delete" on public.estimates for delete using (org_id = public.user_org_id());

create policy "org select" on public.invoices for select using (org_id = public.user_org_id());
create policy "org insert" on public.invoices for insert with check (org_id = public.user_org_id());
create policy "org update" on public.invoices for update using (org_id = public.user_org_id());
create policy "org delete" on public.invoices for delete using (org_id = public.user_org_id());

create policy "org select" on public.messages for select using (org_id = public.user_org_id());
create policy "org insert" on public.messages for insert with check (org_id = public.user_org_id());
create policy "org update" on public.messages for update using (org_id = public.user_org_id());
create policy "org delete" on public.messages for delete using (org_id = public.user_org_id());

create policy "org select" on public.automations for select using (org_id = public.user_org_id());
create policy "org insert" on public.automations for insert with check (org_id = public.user_org_id());
create policy "org update" on public.automations for update using (org_id = public.user_org_id());
create policy "org delete" on public.automations for delete using (org_id = public.user_org_id());

create policy "org select" on public.lead_sources for select using (org_id = public.user_org_id());
create policy "org insert" on public.lead_sources for insert with check (org_id = public.user_org_id());
create policy "org update" on public.lead_sources for update using (org_id = public.user_org_id());
create policy "org delete" on public.lead_sources for delete using (org_id = public.user_org_id());

create policy "org select" on public.maintenance_plans for select using (org_id = public.user_org_id());
create policy "org insert" on public.maintenance_plans for insert with check (org_id = public.user_org_id());
create policy "org update" on public.maintenance_plans for update using (org_id = public.user_org_id());
create policy "org delete" on public.maintenance_plans for delete using (org_id = public.user_org_id());

create policy "org select" on public.reviews_requests for select using (org_id = public.user_org_id());
create policy "org insert" on public.reviews_requests for insert with check (org_id = public.user_org_id());
create policy "org update" on public.reviews_requests for update using (org_id = public.user_org_id());
create policy "org delete" on public.reviews_requests for delete using (org_id = public.user_org_id());

create policy "org select" on public.job_photos for select using (org_id = public.user_org_id());
create policy "org insert" on public.job_photos for insert with check (org_id = public.user_org_id());
create policy "org update" on public.job_photos for update using (org_id = public.user_org_id());
create policy "org delete" on public.job_photos for delete using (org_id = public.user_org_id());
```

---

## 5. The signup trigger (auth.users → org + profile + default automations)

```sql
-- New signups carry metadata from the app:
--   owner signup (/signup):      { full_name, org_name, trade_type }
--     → creates an organization, an 'owner' profile, and default automations
--   teammate add (/api/team):    { full_name, org_id, role }
--     → attaches a profile to the EXISTING org instead

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  meta    jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  new_org uuid;
begin
  if meta->>'org_id' is not null then
    -- Invited teammate → join the existing org.
    insert into public.profiles (id, org_id, full_name, role, phone)
    values (
      new.id,
      (meta->>'org_id')::uuid,
      coalesce(nullif(meta->>'full_name',''), new.email, 'New user'),
      case when meta->>'role' in ('owner','admin','tech') then meta->>'role' else 'tech' end,
      meta->>'phone'
    );
  else
    -- Fresh signup → new organization + owner profile.
    insert into public.organizations (name, trade_type)
    values (
      coalesce(nullif(meta->>'org_name',''), 'My Business'),
      coalesce(nullif(meta->>'trade_type',''), 'general')
    )
    returning id into new_org;

    insert into public.profiles (id, org_id, full_name, role)
    values (new.id, new_org, coalesce(nullif(meta->>'full_name',''), new.email, 'Owner'), 'owner');

    -- Default automation rules (all enabled; templates editable in the UI).
    insert into public.automations (org_id, name, trigger_type, enabled, config) values
      (new_org, 'Estimate follow-up', 'estimate_sent_no_response', true,
       '{"action":"send_both","days_after":3,"template":"Hi {{customer_name}}, just checking in on the estimate we sent for {{job_description}}. Happy to answer any questions! View it here: {{link}} — {{company}}"}'::jsonb),
      (new_org, 'Overdue invoice reminder', 'invoice_overdue', true,
       '{"action":"send_both","repeat_days":3,"template":"Hi {{customer_name}}, friendly reminder that your invoice for {{amount}} is past due. You can pay online here: {{link}} — {{company}}"}'::jsonb),
      (new_org, 'Auto-draft invoice on completion', 'job_completed', true,
       '{"action":"create_invoice_draft"}'::jsonb),
      (new_org, 'Review request on completion', 'job_completed', true,
       '{"action":"send_review_request","platform":"google","template":"Thanks for choosing {{company}}, {{customer_name}}! If you were happy with our work, would you mind leaving us a quick review? {{link}}"}'::jsonb),
      (new_org, 'Missed-call text-back', 'missed_call', true,
       '{"action":"send_sms","template":"Sorry we missed your call! This is {{company}} — how can we help? Reply here and we''ll get right back to you."}'::jsonb),
      (new_org, 'Maintenance service reminder', 'maintenance_due', true,
       '{"action":"send_sms","days_ahead":7,"template":"Hi {{customer_name}}, your {{plan_type}} service with {{company}} is coming up around {{service_date}}. Reply here to schedule a time!"}'::jsonb);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

---

## 6. Storage — job photos bucket + policies

```sql
-- Bucket: job-photos (private). Files live at <org_id>/<job_id>/<filename>;
-- policies key off the first folder = caller's org.

insert into storage.buckets (id, name, public)
values ('job-photos', 'job-photos', false)
on conflict (id) do nothing;

drop policy if exists "org members upload job photos" on storage.objects;
create policy "org members upload job photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'job-photos'
    and (storage.foldername(name))[1] = public.user_org_id()::text
  );

drop policy if exists "org members read job photos" on storage.objects;
create policy "org members read job photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'job-photos'
    and (storage.foldername(name))[1] = public.user_org_id()::text
  );

drop policy if exists "org members delete job photos" on storage.objects;
create policy "org members delete job photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'job-photos'
    and (storage.foldername(name))[1] = public.user_org_id()::text
  );
```

---

## 7. Environment variables

### Vercel (Project → Settings → Environment Variables) — and `.env.local` for local dev

| Variable | Where to get it | Required for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL | everything |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page → anon public key | everything |
| `SUPABASE_SERVICE_ROLE_KEY` | same page → service_role key (**secret!**) | webhooks, cron, seed, public pages |
| `NEXT_PUBLIC_APP_URL` | your deployed origin, e.g. `https://tradedesk.vercel.app` (no trailing slash) | links in SMS/email, Twilio signature validation |
| `ANTHROPIC_API_KEY` | console.anthropic.com | AI features |
| `ANTHROPIC_MODEL` | optional, defaults to `claude-sonnet-4-6` | AI features |
| `STRIPE_SECRET_KEY` | Stripe Dashboard → Developers → API keys | payments, subscriptions |
| `STRIPE_WEBHOOK_SECRET` | created in step 8 of the checklist | payment confirmation |
| `RESEND_API_KEY` | resend.com → API keys | email |
| `RESEND_FROM` | a verified sender, e.g. `"Demo Heating & Air <billing@yourdomain.com>"` | email |
| `TWILIO_ACCOUNT_SID` | Twilio Console | SMS |
| `TWILIO_AUTH_TOKEN` | Twilio Console (**secret!**) | SMS + webhook validation |
| `TWILIO_PHONE_NUMBER` | your Twilio number, E.164 | SMS default sender |
| `TWILIO_SKIP_SIGNATURE_VALIDATION` | `false` in production; `true` only for local curl testing | — |
| `CRON_SECRET` | any long random string (`openssl rand -hex 32`) | automations cron |

### In Supabase itself
No env vars needed inside Supabase. One **setting** to decide:

- **Auth → Sign In / Up → Email → "Confirm email"**: turn **OFF** for the fastest
  setup (signups land in the dashboard immediately). Leave ON if you want
  confirmation emails — the signup page handles both.

---

## 8. Do this in order — full checklist

1. **Create the Supabase project** (any region). Wait for it to provision.
2. **Run the SQL**: paste sections **1 → 6** above into the SQL Editor and run them
   in order (each section is one query, copy only the code boxes). All blocks are
   re-runnable — if one errors, fix and run that whole block again before moving on.
3. *(Optional but recommended)* **Auth → disable "Confirm email"** for instant signups.
4. **Copy your keys** (Project Settings → API): URL, anon key, service_role key.
5. **Local setup**: `cp .env.example .env.local`, paste the Supabase values, set
   `NEXT_PUBLIC_APP_URL=http://localhost:3000`, add `ANTHROPIC_API_KEY`, and a
   random `CRON_SECRET`. Stripe/Twilio/Resend can wait — features degrade politely.
6. **Install + seed + run**:
   ```bash
   npm install
   npm run seed       # demo org: owner@tradedesk.demo / demo-password-123
   npm run dev        # http://localhost:3000
   ```
7. **Deploy**: push to GitHub → import in Vercel (or `vercel --prod`). Add ALL env
   vars from section 7 in Vercel, with `NEXT_PUBLIC_APP_URL` = your production URL.
   `vercel.json` registers the cron (`/api/cron/run-automations`, every 15 min).
   ⚠ **Hobby plan**: crons run at most once/day — edit the schedule to
   `0 13 * * *`, or hit the endpoint from an external scheduler with header
   `Authorization: Bearer <CRON_SECRET>`.
8. **Stripe webhook**: Dashboard → Developers → Webhooks → Add endpoint →
   `https://YOUR-APP/api/webhooks/stripe`, events: `checkout.session.completed`,
   `customer.subscription.deleted`. Copy the signing secret → `STRIPE_WEBHOOK_SECRET`
   in Vercel → redeploy. (Local: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`.)
9. **Twilio number wiring**: Phone Numbers → your number →
   - Messaging → "A message comes in" → Webhook, **POST** `https://YOUR-APP/api/webhooks/twilio/sms`
   - Voice → "A call comes in" → Webhook, **POST** `https://YOUR-APP/api/webhooks/twilio/voice`
10. **In the app → Settings**: set the org's **Twilio number** (so inbound webhooks
    map to your business), the **owner phone** (calls forward there), tax rate, and
    your **Google/Facebook review URLs** (enables review requests).
11. **Resend**: verify your sending domain (or test with `onboarding@resend.dev`)
    and set `RESEND_FROM` accordingly.
12. **Smoke test**: text your Twilio number → it appears in Messages; call it and
    don't pick up → text-back + new lead; send an estimate → accept it from the
    public link → convert to invoice → pay via the Stripe link (test mode) → invoice
    flips to paid and the job/lead-source stats update.
