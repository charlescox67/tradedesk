"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Browser Supabase client (auth flows + direct Storage uploads). */
export function createBrowserSupabase() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
