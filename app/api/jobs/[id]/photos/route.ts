import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Record a job photo row AFTER the client has uploaded the file directly to
 * Supabase Storage (bucket: job-photos, path: orgId/jobId/filename — enforced
 * by Storage RLS).
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if ("res" in auth) return auth.res;
  const { supabase, org, profile } = auth;

  try {
    const body = await req.json();
    const storagePath = String(body.storage_path || "");
    // Path sanity: must live under this org + this job.
    if (!storagePath.startsWith(`${org.id}/${params.id}/`)) {
      return NextResponse.json({ error: "storage_path outside this job's folder" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("job_photos")
      .insert({
        org_id: org.id,
        job_id: params.id,
        storage_path: storagePath,
        caption: body.caption ? String(body.caption) : null,
        uploaded_by: profile.id,
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ photo: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
