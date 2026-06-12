import { Resend } from "resend";

export function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM);
}

/**
 * Send a transactional email via Resend. Body is plain text; we wrap it in a
 * minimal HTML shell so links are clickable. Returns ok/error instead of
 * throwing so callers can log a failed `messages` row.
 */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  body: string;
  orgName?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!resendConfigured()) {
    return { ok: false, error: "Resend is not configured (missing env vars)" };
  }
  try {
    const resend = new Resend(process.env.RESEND_API_KEY!);
    const htmlBody = opts.body
      .split("\n")
      .map((line) => line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"))
      .map((line) => linkify(line))
      .join("<br/>");
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM!,
      to: opts.to,
      subject: opts.subject,
      text: opts.body,
      html: `<div style="font-family: -apple-system, Segoe UI, sans-serif; font-size: 14px; color: #111; line-height: 1.5;">
  ${htmlBody}
  ${opts.orgName ? `<p style="color:#666; font-size:12px; margin-top:24px;">— ${opts.orgName}</p>` : ""}
</div>`,
    });
    if (error) {
      console.error("[resend] send failed:", error);
      return { ok: false, error: error.message };
    }
    return { ok: true, id: data?.id };
  } catch (err) {
    console.error("[resend] send threw:", err);
    return { ok: false, error: err instanceof Error ? err.message : "Email send failed" };
  }
}

/** Turn bare https:// URLs into anchor tags (after HTML-escaping). */
function linkify(escaped: string): string {
  return escaped.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#2563eb;">$1</a>'
  );
}
