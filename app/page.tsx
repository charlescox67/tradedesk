import Link from "next/link";

/* TODO: redesign — bare-bones landing page */
export default function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-4xl font-bold">TradeDesk</h1>
      <p className="text-gray-600">
        The all-in-one back office for trades businesses. Scheduling, customer texts &amp; email,
        estimates, invoices, payments, reviews, and follow-ups that run themselves — so you can stay
        in the field.
      </p>
      <div className="flex gap-3">
        <Link href="/signup" className="btn btn-primary">
          Create your business
        </Link>
        <Link href="/login" className="btn">
          Sign in
        </Link>
      </div>
    </main>
  );
}
