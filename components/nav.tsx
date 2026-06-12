"use client";

/* TODO: redesign — utilitarian left nav */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/client";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/jobs", label: "Jobs" },
  { href: "/customers", label: "Customers" },
  { href: "/messages", label: "Messages" },
  { href: "/estimates", label: "Estimates" },
  { href: "/invoices", label: "Invoices" },
  { href: "/lead-sources", label: "Lead Sources" },
  { href: "/maintenance", label: "Maintenance" },
  { href: "/automations", label: "Automations" },
  { href: "/settings", label: "Settings" },
];

export default function Nav({ orgName, userName }: { orgName: string; userName: string }) {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    await createBrowserSupabase().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <nav className="flex w-full shrink-0 flex-col border-b border-gray-200 bg-white md:min-h-screen md:w-48 md:border-b-0 md:border-r">
      <div className="border-b border-gray-200 p-4">
        <div className="text-sm font-bold">TradeDesk</div>
        <div className="truncate text-xs text-gray-500" title={orgName}>
          {orgName}
        </div>
      </div>
      <ul className="flex flex-row flex-wrap gap-0.5 p-2 md:flex-col">
        {LINKS.map((l) => {
          const active = pathname === l.href || pathname.startsWith(l.href + "/");
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                className={`block rounded px-3 py-1.5 text-sm ${
                  active ? "bg-blue-50 font-semibold text-blue-700" : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto border-t border-gray-200 p-3 text-xs text-gray-500">
        <div className="mb-1 truncate">{userName}</div>
        <button onClick={signOut} className="text-blue-600 underline">
          Sign out
        </button>
      </div>
    </nav>
  );
}
