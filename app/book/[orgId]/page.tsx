/* TODO: redesign — public booking page; designed to be linked OR embedded
   in an <iframe> on the business's marketing site (frame-ancestors is open
   for /book/* only — see next.config.mjs). */
import { notFound } from "next/navigation";
import BookingForm from "@/components/booking-form";
import { cached } from "@/lib/cache";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function PublicBookingPage({ params }: { params: { orgId: string } }) {
  // Org names change ~never; cache the lookup per instance for 5 minutes.
  let org: { id: string; name: string; phone: string | null } | null = null;
  try {
    org = await cached(`book-org:${params.orgId}`, 300_000, async () => {
      const admin = createAdminSupabase();
      const { data } = await admin
        .from("organizations")
        .select("id, name, phone")
        .eq("id", params.orgId)
        .maybeSingle();
      return (data as typeof org) || null;
    });
  } catch (err) {
    console.error("[book] org lookup failed:", err);
  }
  if (!org) notFound();

  return (
    <main id="main-content" className="mx-auto max-w-xl p-6">
      <h1 className="mb-1 text-2xl font-bold">Book {org.name}</h1>
      <p className="mb-4 text-sm text-gray-600">
        Tell us what you need and when works for you — we&apos;ll confirm your appointment
        {org.phone ? <> or call us at {org.phone}</> : null}.
      </p>
      <div className="card">
        <BookingForm orgId={org.id} orgName={org.name} />
      </div>
    </main>
  );
}
