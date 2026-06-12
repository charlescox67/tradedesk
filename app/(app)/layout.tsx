import { redirect } from "next/navigation";
import Nav from "@/components/nav";
import { getAuthContext } from "@/lib/auth";

/** Authenticated app shell: left nav + content. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Nav orgName={ctx.org.name} userName={ctx.profile.full_name} />
      <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
    </div>
  );
}
