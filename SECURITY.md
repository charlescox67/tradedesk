# SECURITY.md — TradeDesk security & website-feature posture

Audit of Pinnacle's FEATURES.md safety inventory, mapped onto TradeDesk.
Status legend: ✅ ported here · 🟰 equivalent-or-better by architecture · ⏸ deferred (listed at bottom).

## Session & auth

| Pinnacle | TradeDesk | Status |
|---|---|---|
| HMAC-signed session tokens, `__Host-sid` HttpOnly cookie | Supabase Auth JWTs in HttpOnly cookies via `@supabase/ssr`; middleware calls `getUser()` (server-validated, never trusts the cookie alone) | 🟰 |
| bcrypt cost-12 hashing, constant-time compare, no user enumeration | Handled inside Supabase Auth (GoTrue) | 🟰 |
| Turnstile CAPTCHA on signup + login | Optional Turnstile on signup/login (token → Supabase Attack Protection) **and** on the public booking form (verified server-side in `lib/turnstile.ts`) | ✅ |
| Login rate limiting per-IP/per-email | Supabase Auth has built-in auth rate limits; our own limiter covers the surfaces Supabase doesn't (below) | 🟰 |

## Transport & headers (`next.config.mjs`)

| Pinnacle | TradeDesk | Status |
|---|---|---|
| CSP, nosniff, Referrer-Policy | CSP (default-src 'self'; script allows Next inline runtime + Turnstile; connect/img allow Supabase), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, **HSTS**, **Permissions-Policy** | ✅ |
| — | `frame-ancestors 'none'` everywhere **except `/book/*`** (booking pages are intentionally iframe-embeddable on the business's site) | ✅ |
| `Cache-Control: no-store` on all API responses | Same, via headers() on `/api/:path*` | ✅ |
| CORS allowlist | All browser calls are same-origin (no cross-origin API consumers); webhooks are signature-authenticated instead | 🟰 |

## Abuse protection (`lib/rate-limit.ts`)

In-memory fixed-window limiter (same model as Pinnacle, same known gap: per-instance, resets on cold start; Upstash is the scale-up path).

- `/api/public/book` — 5 / 10 min / IP, plus **honeypot field** and optional Turnstile
- `/api/public/estimates/respond` — 10 / min / IP (stops uuid-guessing)
- `/api/ai/*` — 20 / 5 min / user (AI spend control)
- `/api/team` — 5 / hour / owner (user creation)
- Webhooks: not rate-limited — authenticated by **signature** (Stripe manual HMAC w/ timestamp tolerance; Twilio X-Twilio-Signature), cron by `CRON_SECRET` bearer

## Data layer

| Pinnacle | TradeDesk | Status |
|---|---|---|
| RLS on `bankrolls` | RLS on **all 12 tables** + Storage policies, org-scoped via security-definer helper | 🟰 |
| Service-role key server-only | Same (`lib/supabase/admin.ts`, used only in webhooks/cron/public capability pages) | 🟰 |
| Parameterized queries | PostgREST throughout | 🟰 |
| Server-side validation, length caps | All mutating routes validate; public booking caps every field | ✅ |
| Stripe holds card data | Same — payment links/checkout only | 🟰 |

## Caching (`lib/cache.ts`)

Pinnacle's two-tier odds cache maps onto TradeDesk's read-mostly lookups:
- webhook org resolution (60s) — Twilio fires several webhooks per call
- public booking org lookup (5 min)
- geocoding results (24h) — also keeps Nominatim usage polite
- HTTP: `no-store` on APIs; static assets immutable via Next defaults

## PII-safe logging (`lib/log.ts`)

Ported from Pinnacle's `api/_lib/log.js`: redacts known-sensitive keys, hashes
email-shaped strings (salted SHA-256, `LOG_HASH_SALT`), caps string length and
depth. Used on the public booking surface; use it anywhere new that logs
user-supplied payloads.

## Website features ported

- robots.txt + sitemap.xml (`app/robots.ts`, `app/sitemap.ts`) — app shell and capability links disallowed
- Custom 404 (`app/not-found.tsx`)
- Accessibility: skip-to-content link, `main#main-content` landmarks, labeled icon buttons
- CI (`.github/workflows/ci.yml`): typecheck + production build on every push/PR (Pinnacle-style)
- Health smoke probe (`scripts/smoke.sh`): pages, auth gates, security headers, robots/sitemap

## Deferred (deliberately, from Pinnacle's list)

- **Web-push / VAPID notifications** — real feature, real scope; add when owners ask for it
- **Sentry observability** — drop-in later (`@sentry/nextjs`); PII-scrub pattern already established in `lib/log.ts`
- **Cookie consent banner / legal pages** — TradeDesk sets only essential auth cookies (no tracking), so a banner isn't required yet; add with marketing pages
- **OAuth providers** — Supabase makes this a dashboard toggle + small UI change when wanted
- **Distributed rate limiter & audit log** — same "before scale/EU GA" items Pinnacle lists
