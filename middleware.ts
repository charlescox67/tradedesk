import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Auth middleware:
 *  - keeps the Supabase session cookie fresh on every request
 *  - redirects unauthenticated users away from the app shell
 *  - leaves webhooks / cron / public customer-facing pages alone
 *
 * Route handlers ALSO re-check auth (defense in depth) — middleware is the
 * convenience layer, RLS is the real enforcement boundary.
 */

// Paths that never require a session.
function isPublicPath(pathname: string): boolean {
  if (pathname === "/" || pathname === "/login" || pathname === "/signup") return true;
  // SEO files are served by route handlers and must stay crawlable.
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") return true;
  // Customer-facing capability links (estimate / invoice / review-click / booking)
  if (
    pathname.startsWith("/e/") ||
    pathname.startsWith("/i/") ||
    pathname.startsWith("/r/") ||
    pathname.startsWith("/book/")
  )
    return true;
  // Machine-to-machine endpoints authenticate themselves (signatures / CRON_SECRET)
  if (
    pathname.startsWith("/api/webhooks") ||
    pathname.startsWith("/api/cron") ||
    pathname.startsWith("/api/public")
  )
    return true;
  return false;
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getUser() validates the JWT against Supabase (don't trust getSession() here).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (!user && !isPublicPath(pathname)) {
    // API calls get a JSON 401; pages get a login redirect.
    if (pathname.startsWith("/api")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Already signed in? Skip the auth pages.
  if (user && (pathname === "/login" || pathname === "/signup")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // Run on everything except Next internals and static assets.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
