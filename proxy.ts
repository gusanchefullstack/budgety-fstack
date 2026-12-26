import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

const PUBLIC_PATHS = new Set(["/", "/login", "/signup", "/forgot-password", "/reset-password"]);

// eve's agent routes have their own auth (a service token, agents/*/agent/channels/eve.ts): server-to-agent
// calls carry no user cookie, so the login redirect must not intercept them.
function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname) || pathname.startsWith("/api/auth/") || pathname.startsWith("/eve/");
}

// Neon Auth's middleware protects everything outside its own skip list and drops the requested path,
// so public routes bypass it and each protected request gets its own login URL carrying returnTo (AC-03.5).
export default async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();
  const loginUrl = `/login?returnTo=${encodeURIComponent(pathname + search)}`;
  const response = await auth.middleware({ loginUrl })(request);
  // The library also copies the page's own query params onto the login URL; returnTo already carries them.
  const location = response.headers.get("location");
  if (location && new URL(location, request.url).pathname === "/login") {
    response.headers.set("location", new URL(loginUrl, request.url).toString());
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|vtt)$).*)"],
};
