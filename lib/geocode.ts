import { cached } from "@/lib/cache";

/**
 * Best-effort address → lat/lng via OpenStreetMap Nominatim (free, no key).
 * Populates the coordinates that power the jobs route-order suggestion, so
 * owners never have to type lat/lng by hand.
 *
 * Politeness per Nominatim usage policy: identifying User-Agent, low volume
 * (one lookup per job create / booking), 24h cache, 5s timeout. NEVER throws —
 * a geocode failure must not block creating a job.
 */
export async function geocodeAddress(
  address: string | null | undefined
): Promise<{ lat: number; lng: number } | null> {
  const q = (address || "").trim();
  if (q.length < 8) return null; // too short to be a real address

  try {
    return await cached(`geo:${q.toLowerCase()}`, 24 * 3_600_000, async () => {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, {
        headers: { "User-Agent": "TradeDesk/0.1 (job routing; admin contact via deployed site)" },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { lat?: string; lon?: string }[];
      const hit = json?.[0];
      if (!hit?.lat || !hit?.lon) return null;
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return { lat, lng };
    });
  } catch {
    return null;
  }
}
