import Anthropic from "@anthropic-ai/sdk";
import type { LineItem, Message } from "@/lib/types";

/**
 * All Claude calls live here. The API key NEVER leaves the server — these
 * helpers are only imported by route handlers under /app/api/ai/*.
 *
 * Every helper returns a plain result or throws a descriptive Error; the
 * route handlers turn errors into clean { error } JSON for the UI.
 */

const MODEL = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";

function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set — AI features are disabled");
  }
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}

/** Collapse a response's content blocks into one text string. */
async function complete(system: string, userContent: string, maxTokens = 1024): Promise<string> {
  const client = getClient();
  const msg = await client.messages.create({
    model: MODEL(),
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: userContent }],
  });
  let text = "";
  for (const block of msg.content) {
    if (block.type === "text") text += block.text;
  }
  return text.trim();
}

/**
 * Models occasionally wrap JSON in prose or code fences. Extract the first
 * top-level JSON array/object and parse it, or throw.
 */
function extractJson<T>(text: string): T {
  const cleaned = text.replace(/```(?:json)?/g, "").trim();
  const firstBracket = Math.min(
    ...["[", "{"].map((c) => {
      const i = cleaned.indexOf(c);
      return i === -1 ? Infinity : i;
    })
  );
  if (!Number.isFinite(firstBracket)) throw new Error("AI response contained no JSON");
  const open = cleaned[firstBracket];
  const close = open === "[" ? "]" : "}";
  const lastClose = cleaned.lastIndexOf(close);
  if (lastClose <= firstBracket) throw new Error("AI response contained malformed JSON");
  return JSON.parse(cleaned.slice(firstBracket, lastClose + 1)) as T;
}

// ── 1. Draft a customer reply (Communication Hub) ────────────────────────────

export async function draftMessage(opts: {
  orgName: string;
  tradeType: string;
  customerName: string;
  channel: "sms" | "email";
  thread: Pick<Message, "direction" | "body">[];
  instruction?: string;
}): Promise<string> {
  const history = opts.thread
    .slice(-10)
    .map((m) => `${m.direction === "inbound" ? opts.customerName : opts.orgName}: ${m.body}`)
    .join("\n");

  return complete(
    `You write customer messages for ${opts.orgName}, a ${opts.tradeType} business. ` +
      `Voice: friendly, professional, plain-spoken tradesperson — no corporate fluff, no emojis. ` +
      (opts.channel === "sms"
        ? `This is an SMS: keep it under 320 characters.`
        : `This is an email body: a short paragraph or two, no subject line, no signature block.`) +
      ` Output ONLY the message text, nothing else.`,
    `Conversation so far with ${opts.customerName}:\n${history || "(no prior messages)"}\n\n` +
      `Write the next reply from ${opts.orgName}.` +
      (opts.instruction ? ` The owner wants the message to: ${opts.instruction}` : ""),
    500
  );
}

// ── 2. Generate estimate line items from a plain-English description ─────────

export async function generateLineItems(description: string): Promise<LineItem[]> {
  const text = await complete(
    `You help a trades business draft estimate line items. Given a job description, ` +
      `return a JSON array of objects: {"description": string, "qty": number, "unit_price": number}. ` +
      `Split labor and materials into separate lines where sensible. Prices are ROUGH US-market ` +
      `placeholders the owner will edit — never present them as authoritative. ` +
      `4-8 lines max. Output ONLY the JSON array.`,
    `Job description: ${description}`,
    1200
  );
  const raw = extractJson<unknown[]>(text);
  // Coerce defensively — the UI treats these as editable suggestions.
  return raw
    .map((item) => {
      const o = item as Record<string, unknown>;
      return {
        description: String(o.description ?? "").slice(0, 300),
        qty: Math.max(1, Number(o.qty) || 1),
        unit_price: Math.max(0, Number(o.unit_price) || 0),
      };
    })
    .filter((li) => li.description.length > 0)
    .slice(0, 12);
}

// ── 3. Customer-facing job closeout summary ───────────────────────────────────

export async function summarizeJob(opts: {
  orgName: string;
  jobDescription: string;
  notes: string;
  lineItems: LineItem[];
  checklist: { text: string; done: boolean }[];
}): Promise<string> {
  const work = opts.lineItems.map((li) => `- ${li.description} (x${li.qty})`).join("\n");
  const checks = opts.checklist
    .filter((c) => c.done)
    .map((c) => `- ${c.text}`)
    .join("\n");
  return complete(
    `You write short, customer-facing job closeout summaries for ${opts.orgName}. ` +
      `Plain English, warm but professional, 2-4 short paragraphs. Describe what was done, ` +
      `anything the customer should know, and a thank-you. No prices unless present in the notes. ` +
      `Output ONLY the summary text.`,
    `Job: ${opts.jobDescription || "(no description)"}\n\n` +
      `Technician notes:\n${opts.notes || "(none)"}\n\n` +
      `Work performed:\n${work || "(no line items)"}\n\n` +
      `Completed checklist items:\n${checks || "(none)"}`,
    800
  );
}

// ── 4. Parse an inbound lead (voicemail transcript, FB message, etc.) ─────────

export interface ParsedLead {
  name: string;
  phone: string;
  email: string;
  address: string;
  description: string;
  source: string;
}

export async function parseLead(rawText: string): Promise<ParsedLead> {
  const text = await complete(
    `You extract structured lead info for a trades business from messy text ` +
      `(voicemail transcripts, Facebook messages, forwarded emails). Return ONLY a JSON object: ` +
      `{"name": string, "phone": string, "email": string, "address": string, ` +
      `"description": string, "source": string}. Use "" for anything not present. ` +
      `"description" = what work they want, one or two sentences. ` +
      `"source" = where the lead came from if stated (google, facebook, referral, etc.), else "".`,
    `Lead text:\n${rawText}`,
    600
  );
  const o = extractJson<Record<string, unknown>>(text);
  return {
    name: String(o.name ?? ""),
    phone: String(o.phone ?? ""),
    email: String(o.email ?? ""),
    address: String(o.address ?? ""),
    description: String(o.description ?? ""),
    source: String(o.source ?? ""),
  };
}
