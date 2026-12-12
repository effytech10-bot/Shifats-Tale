import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cookie-free Supabase client for reading public website content.
 *
 * Public CMS views are readable by the anon role, so these reads do not
 * need the visitor's session. Because it never touches cookies(), pages
 * that only use this client can be prerendered and served from the cache
 * instead of being rendered on every request.
 */
export function createPublicClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables"
    );
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
