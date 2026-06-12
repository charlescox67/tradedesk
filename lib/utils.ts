import type { LineItem } from "@/lib/types";

// ── Money / numbers ───────────────────────────────────────────────────────────

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function money(n: number | null | undefined): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
}

/** Subtotal/tax/total from line items. taxRate is a percentage (8.25 = 8.25%). */
export function calcTotals(items: LineItem[], taxRate: number) {
  const subtotal = round2(
    items.reduce((sum, li) => sum + (Number(li.qty) || 0) * (Number(li.unit_price) || 0), 0)
  );
  const tax = round2(subtotal * ((Number(taxRate) || 0) / 100));
  return { subtotal, tax, total: round2(subtotal + tax) };
}

// ── Strings / ids ─────────────────────────────────────────────────────────────

export function shortId(uuid: string): string {
  return uuid.slice(0, 8).toUpperCase();
}

/** Strip a phone number down to digits for fuzzy matching (+1 aware). */
export function digitsOnly(phone: string | null | undefined): string {
  const d = (phone || "").replace(/\D/g, "");
  // Treat 1XXXXXXXXXX and XXXXXXXXXX as the same US number.
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
}

/** Tiny mustache: replaces {{key}} with vars[key]; unknown keys become "". */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => vars[key] ?? "");
}

// ── URLs ──────────────────────────────────────────────────────────────────────

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function publicUrl(path: string): string {
  return `${appUrl()}${path}`;
}

// ── Dates ─────────────────────────────────────────────────────────────────────

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function daysAgo(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

/**
 * [start, end) of "today" in the org's timezone, as UTC instants.
 * Uses the toLocaleString round-trip trick — good enough for day boundaries
 * without pulling in a tz library.
 */
export function zonedDayBounds(timeZone: string, base = new Date()): { start: Date; end: Date } {
  let local: Date;
  try {
    local = new Date(base.toLocaleString("en-US", { timeZone }));
  } catch {
    local = new Date(base); // bad tz string → fall back to server time
  }
  const offsetMs = base.getTime() - local.getTime();
  const startLocal = new Date(local);
  startLocal.setHours(0, 0, 0, 0);
  const start = new Date(startLocal.getTime() + offsetMs);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

// ── Geo (route-order suggestion; no paid maps API) ───────────────────────────

export function haversineMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/**
 * Greedy nearest-neighbor ordering of same-day jobs. Items without coords keep
 * their original relative order at the end (the "skip silently" behavior).
 */
export function nearestNeighborOrder<T>(
  items: T[],
  getCoords: (t: T) => { lat: number | null; lng: number | null }
): T[] {
  const withCoords = items.filter((i) => {
    const c = getCoords(i);
    return c.lat != null && c.lng != null;
  });
  const without = items.filter((i) => !withCoords.includes(i));
  if (withCoords.length < 2) return [...withCoords, ...without];

  const ordered: T[] = [];
  const remaining = [...withCoords];
  let current: T = remaining.shift()!;
  ordered.push(current);
  while (remaining.length) {
    const cur = getCoords(current) as { lat: number; lng: number };
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((cand, idx) => {
      const d = haversineMiles(cur, getCoords(cand) as { lat: number; lng: number });
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    current = remaining.splice(bestIdx, 1)[0];
    ordered.push(current);
  }
  return [...ordered, ...without];
}
