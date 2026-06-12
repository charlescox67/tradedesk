/**
 * Hand-written types mirroring the Supabase schema in SUPABASE_SETUP.md.
 * If you change the schema, change these too (or switch to `supabase gen types`
 * later — see DECISIONS.md).
 */

// ── Enums (kept as string unions; DB enforces via CHECK constraints) ─────────

export type Role = "owner" | "admin" | "tech";

export type JobStatus =
  | "lead"
  | "quoted"
  | "scheduled"
  | "in_progress"
  | "completed"
  | "invoiced"
  | "paid"
  | "lost";

export const JOB_STATUSES: JobStatus[] = [
  "lead",
  "quoted",
  "scheduled",
  "in_progress",
  "completed",
  "invoiced",
  "paid",
  "lost",
];

export type EstimateStatus = "draft" | "sent" | "accepted" | "declined" | "expired";
export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue";
export type Channel = "sms" | "email";
export type Direction = "inbound" | "outbound";
export type BillingInterval = "monthly" | "quarterly" | "seasonal" | "annual";
export type PlanStatus = "active" | "paused" | "canceled";
export type ReviewPlatform = "google" | "facebook";

export type TriggerType =
  | "estimate_sent_no_response"
  | "invoice_overdue"
  | "job_completed"
  | "missed_call"
  | "maintenance_due";

export type AutomationAction =
  | "send_sms"
  | "send_email"
  | "send_both"
  | "create_invoice_draft"
  | "send_review_request";

// ── Row shapes ────────────────────────────────────────────────────────────────

export interface Organization {
  id: string;
  name: string;
  trade_type: string;
  timezone: string;
  phone: string | null; // owner's real phone (missed calls forward here)
  twilio_phone: string | null; // the org's Twilio number (maps inbound webhooks → org)
  address: string | null;
  email: string | null;
  google_review_url: string | null;
  facebook_review_url: string | null;
  default_tax_rate: number;
  stripe_customer_id: string | null;
  subscription_tier: string;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  org_id: string;
  full_name: string;
  role: Role;
  phone: string | null;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  org_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  lead_source: string | null;
  lifetime_value: number;
  created_at: string;
  updated_at: string;
}

export interface ChecklistItem {
  text: string;
  done: boolean;
}

export interface Job {
  id: string;
  org_id: string;
  customer_id: string;
  status: JobStatus;
  assigned_tech_id: string | null;
  scheduled_at: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  description: string | null;
  job_type: string | null;
  total_amount: number;
  notes: string | null; // closeout notes
  checklist: ChecklistItem[];
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LineItem {
  description: string;
  qty: number;
  unit_price: number;
}

export interface Estimate {
  id: string;
  org_id: string;
  job_id: string;
  customer_id: string;
  line_items: LineItem[];
  subtotal: number;
  tax_rate: number;
  tax: number;
  total: number;
  status: EstimateStatus;
  sent_at: string | null;
  expires_at: string | null;
  followup_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Invoice {
  id: string;
  org_id: string;
  job_id: string;
  customer_id: string;
  estimate_id: string | null;
  line_items: LineItem[];
  subtotal: number;
  tax_rate: number;
  tax: number;
  total: number;
  status: InvoiceStatus;
  stripe_payment_link: string | null; // URL customers pay at
  stripe_payment_link_id: string | null; // plink_… id, used to match webhooks
  sent_at: string | null;
  paid_at: string | null;
  due_at: string | null;
  last_reminder_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  org_id: string;
  customer_id: string;
  job_id: string | null;
  channel: Channel;
  direction: Direction;
  subject: string | null; // email only
  body: string;
  status: string; // sent | failed | received
  sent_at: string;
  created_at: string;
  updated_at: string;
}

export interface AutomationConfig {
  action?: AutomationAction;
  days_after?: number; // estimate follow-up delay
  repeat_days?: number; // overdue reminder cadence
  days_ahead?: number; // maintenance reminder lead time
  template?: string; // message template with {{placeholders}}
  platform?: ReviewPlatform;
}

export interface Automation {
  id: string;
  org_id: string;
  name: string;
  trigger_type: TriggerType;
  enabled: boolean;
  config: AutomationConfig;
  created_at: string;
  updated_at: string;
}

export interface LeadSource {
  id: string;
  org_id: string;
  name: string;
  total_leads: number;
  converted_leads: number;
  total_revenue: number;
  created_at: string;
  updated_at: string;
}

export interface MaintenancePlan {
  id: string;
  org_id: string;
  customer_id: string;
  plan_type: string;
  billing_interval: BillingInterval;
  price: number; // per billing interval, in dollars
  next_service_at: string | null;
  next_bill_at: string | null;
  status: PlanStatus;
  stripe_subscription_id: string | null;
  last_reminder_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewRequest {
  id: string;
  org_id: string;
  customer_id: string;
  job_id: string | null;
  platform: ReviewPlatform;
  sent_at: string;
  clicked: boolean;
  clicked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobPhoto {
  id: string;
  org_id: string;
  job_id: string;
  storage_path: string;
  caption: string | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

// Common joined shapes used across pages
export type JobWithCustomer = Job & { customers: Pick<Customer, "id" | "name" | "phone"> | null };
export type EstimateWithCustomer = Estimate & { customers: Pick<Customer, "id" | "name"> | null };
export type InvoiceWithCustomer = Invoice & { customers: Pick<Customer, "id" | "name"> | null };
