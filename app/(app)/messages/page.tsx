/* TODO: redesign — unified inbox (latest thread per customer) */
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { Empty } from "@/components/ui";
import { fmtDateTime } from "@/lib/utils";
import type { Message } from "@/lib/types";

type MessageWithCustomer = Message & { customers: { id: string; name: string } | null };

export default async function MessagesPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  // Latest 300 messages, collapsed to one row per customer (most recent first).
  const { data } = await ctx.supabase
    .from("messages")
    .select("*, customers(id, name)")
    .order("sent_at", { ascending: false })
    .limit(300);

  const threads = new Map<string, MessageWithCustomer>();
  for (const m of (data || []) as MessageWithCustomer[]) {
    if (!threads.has(m.customer_id)) threads.set(m.customer_id, m);
  }

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Messages</h1>
      {threads.size === 0 ? (
        <Empty text="No conversations yet. Inbound texts to your Twilio number land here automatically." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-basic">
            <thead>
              <tr><th>Customer</th><th>Last message</th><th>Via</th><th>When</th></tr>
            </thead>
            <tbody>
              {Array.from(threads.values()).map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link className="text-blue-600 underline" href={`/customers/${m.customer_id}`}>
                      {m.customers?.name || "Unknown"}
                    </Link>
                  </td>
                  <td className="max-w-[360px]">
                    <span className={m.direction === "inbound" ? "font-semibold" : "text-gray-500"}>
                      {m.direction === "inbound" ? "← " : "→ "}
                    </span>
                    <span className="line-clamp-1">{m.body}</span>
                  </td>
                  <td>{m.channel}</td>
                  <td className="whitespace-nowrap">{fmtDateTime(m.sent_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
