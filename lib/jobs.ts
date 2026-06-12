import type { SupabaseClient } from "@supabase/supabase-js";
import type { Job } from "@/lib/types";

// Jobs default to a 2-hour window for overlap detection (no duration field in v1).
export const ASSUMED_JOB_HOURS = 2;

/**
 * Double-booking check: same tech, scheduled within ±ASSUMED_JOB_HOURS of this
 * job. We WARN, never block — owners overbook on purpose all the time.
 */
export async function overlapWarning(supabase: SupabaseClient, job: Job): Promise<string | null> {
  if (!job.assigned_tech_id || !job.scheduled_at) return null;
  const center = new Date(job.scheduled_at).getTime();
  const windowMs = ASSUMED_JOB_HOURS * 3_600_000;
  const { data } = await supabase
    .from("jobs")
    .select("id, scheduled_at, description")
    .eq("assigned_tech_id", job.assigned_tech_id)
    .neq("id", job.id)
    .in("status", ["scheduled", "in_progress"])
    .gte("scheduled_at", new Date(center - windowMs).toISOString())
    .lte("scheduled_at", new Date(center + windowMs).toISOString())
    .limit(1);
  if (data && data.length > 0) {
    return `This tech already has a job within ${ASSUMED_JOB_HOURS} hours of that time.`;
  }
  return null;
}
