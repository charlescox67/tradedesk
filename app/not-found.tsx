import Link from "next/link";

/* TODO: redesign */
export default function NotFound() {
  return (
    <main id="main-content" className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-3xl font-bold">404</h1>
      <p className="text-gray-600">That page doesn&apos;t exist (or the link has expired).</p>
      <Link href="/" className="btn btn-primary">Back to TradeDesk</Link>
    </main>
  );
}
