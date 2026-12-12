import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = ["/student", "/teacher", "/pending-approval", "/account-disabled"];
const AUTH_PREFIXES = ["/login", "/register", "/forgot-password", "/reset-password"];

export default async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // Public website pages read no session on the server, so they skip the
  // Supabase round trip below. Only signed-in areas and the auth pages need it.
  const isProtectedPath = PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix));
  const isAuthPath = AUTH_PREFIXES.some((prefix) => path.startsWith(prefix));
  if (!isProtectedPath && !isAuthPath) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return response;
  }

  // Instantiate Supabase client for proxy cookie sync & user checking
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // Authoritatively fetch user session details (syncing/refreshing session token cookies)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Redirect to login if user attempts to access protected routes without a session
  if (isProtectedPath && !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", path);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - images (public images)
     * - api (API routes)
     */
    "/((?!_next/static|_next/image|favicon.ico|images|api|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
