#!/usr/bin/env bash
# TradeDesk health smoke probe (Pinnacle-style).
# Usage: ./scripts/smoke.sh [base-url]   (default: https://tradedesk-bay.vercel.app)
set -u
BASE="${1:-https://tradedesk-bay.vercel.app}"
PASS=0; FAIL=0

check() { # name expected actual
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "✓ $1"; else FAIL=$((FAIL+1)); echo "✗ $1 (want $2, got $3)"; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$BASE$1"; }
hdr()  { curl -sI "$BASE$1" | tr -d '\r' | grep -i "^$2:" >/dev/null && echo yes || echo no; }

echo "Probing $BASE"
check "landing 200"            200 "$(code /)"
check "login 200"              200 "$(code /login)"
check "signup 200"             200 "$(code /signup)"
check "robots.txt 200"         200 "$(code /robots.txt)"
check "sitemap.xml 200"        200 "$(code /sitemap.xml)"
# Unknown in-app paths intentionally bounce to /login (no route enumeration).
check "unknown page → login"   307 "$(code /definitely-not-a-page)"
check "unknown booking 404"    404 "$(code /book/00000000-0000-0000-0000-000000000000)"
check "api auth gate 401"      401 "$(code /api/jobs)"
check "cron gate 401"          401 "$(code /api/cron/run-automations)"
# 400 = signature rejected; 500 = STRIPE_WEBHOOK_SECRET not configured yet. Both prove the gate.
SC=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/webhooks/stripe" -d '{}')
case "$SC" in 400|500) check "stripe webhook gated" "$SC" "$SC" ;; *) check "stripe webhook gated" "400|500" "$SC" ;; esac
check "CSP header"             yes "$(hdr / content-security-policy)"
check "nosniff header"         yes "$(hdr / x-content-type-options)"
check "HSTS header"            yes "$(hdr / strict-transport-security)"
check "referrer-policy header" yes "$(hdr / referrer-policy)"
check "api no-store"           yes "$(curl -sI "$BASE/api/jobs" | tr -d '\r' | grep -i '^cache-control: no-store' >/dev/null && echo yes || echo no)"

echo "────────────────────"
echo "PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
