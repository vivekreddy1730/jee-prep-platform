/**
 * Refreshes the Supabase session cookie on every request and sends signed-out users
 * to /login for protected pages. Role checks happen in pages/route handlers (lib/auth/guard.ts).
 */
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isDemoBlockedApi, isDemoMode } from "@/lib/demo-mode";

const PUBLIC_PATHS = ["/login", "/demo", "/help", "/system-check", "/api/auth/login", "/api/health"];
const REQUEST_ID_HEADER = "x-request-id";

export async function middleware(request: NextRequest) {
  const incomingId = request.headers.get(REQUEST_ID_HEADER)?.trim();
  const requestId = incomingId && incomingId.length <= 128 ? incomingId : crypto.randomUUID();
  const path = request.nextUrl.pathname;

  if (isDemoMode()) {
    if (path.startsWith("/api/") && isDemoBlockedApi(path, request.method)) {
      return NextResponse.json(
        { error: { code: "DEMO_READ_ONLY", message: "This action is disabled in the public demo." } },
        { status: 403, headers: { [REQUEST_ID_HEADER]: requestId } },
      );
    }
    if (path === "/coach" || path.startsWith("/coach/")) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      const redirectRes = NextResponse.redirect(url);
      redirectRes.headers.set(REQUEST_ID_HEADER, requestId);
      return redirectRes;
    }
    if (path === "/signup" || path.startsWith("/signup/")) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      const redirectRes = NextResponse.redirect(url);
      redirectRes.headers.set(REQUEST_ID_HEADER, requestId);
      return redirectRes;
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(REQUEST_ID_HEADER, requestId);

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: requestHeaders } });
        response.headers.set(REQUEST_ID_HEADER, requestId);
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Local JWT check (ES256 public key, cached) — refreshes the session cookie only when it is about to expire.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ?? null;

  const isPublic = path === "/" || PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + "/"));
  if (!user && !isPublic && !path.startsWith("/api/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const redirectRes = NextResponse.redirect(url);
    redirectRes.headers.set(REQUEST_ID_HEADER, requestId);
    return redirectRes;
  }
  return response;
}

export const config = {
  // Skip static files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js|offline\\.html|manifest\\.webmanifest|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|js)$).*)"],
};
