import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { Organization, ReviewRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Review-link click tracker. The SMS/email contains /r/:id — we record the
 * click on the reviews_requests row, then bounce the customer to the org's
 * actual Google/Facebook review URL.
 */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = createAdminSupabase();
    const { data } = await admin
      .from("reviews_requests")
      .select("*, organizations(*)")
      .eq("id", params.id)
      .maybeSingle();
    const row = data as (ReviewRequest & { organizations: Organization | null }) | null;
    if (!row || !row.organizations) {
      return NextResponse.redirect("https://www.google.com/maps", 302);
    }

    if (!row.clicked) {
      await admin
        .from("reviews_requests")
        .update({ clicked: true, clicked_at: new Date().toISOString() })
        .eq("id", row.id);
    }

    const target =
      (row.platform === "facebook"
        ? row.organizations.facebook_review_url
        : row.organizations.google_review_url) || "https://www.google.com/maps";
    return NextResponse.redirect(target, 302);
  } catch (err) {
    console.error("[review redirect] failed:", err);
    return NextResponse.redirect("https://www.google.com/maps", 302);
  }
}
