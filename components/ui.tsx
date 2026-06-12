/* TODO: redesign — minimal shared atoms */
import Link from "next/link";

export function PageHeader({
  title,
  action,
}: {
  title: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <h1 className="text-xl font-bold">{title}</h1>
      {action && (
        <Link href={action.href} className="btn btn-primary">
          {action.label}
        </Link>
      )}
    </div>
  );
}

const STATUS_COLORS: Record<string, string> = {
  // jobs
  lead: "bg-purple-100 text-purple-700",
  quoted: "bg-amber-100 text-amber-700",
  scheduled: "bg-blue-100 text-blue-700",
  in_progress: "bg-cyan-100 text-cyan-700",
  completed: "bg-green-100 text-green-700",
  invoiced: "bg-indigo-100 text-indigo-700",
  paid: "bg-emerald-100 text-emerald-800",
  lost: "bg-gray-200 text-gray-600",
  // estimates / invoices
  draft: "bg-gray-100 text-gray-600",
  sent: "bg-blue-100 text-blue-700",
  accepted: "bg-green-100 text-green-700",
  declined: "bg-red-100 text-red-700",
  expired: "bg-gray-200 text-gray-600",
  overdue: "bg-red-100 text-red-700",
  // plans
  active: "bg-green-100 text-green-700",
  paused: "bg-amber-100 text-amber-700",
  canceled: "bg-gray-200 text-gray-600",
  // messages
  failed: "bg-red-100 text-red-700",
  received: "bg-gray-100 text-gray-600",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
        STATUS_COLORS[status] || "bg-gray-100 text-gray-600"
      }`}
    >
      {status.replace("_", " ")}
    </span>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-gray-400">{text}</p>;
}
