import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_FLAG_COOKIE,
  REFRESH_COOKIE,
  SESSION_COOKIE,
} from "@/lib/auth/cookieNames";
import {
  isAgentInfrastructurePath,
  isInternalMarkdownFetch,
  isPrivateAgentPath,
  markdownPathFromRequest,
  wantsMarkdown,
} from "@/lib/agent/accept";
import { applyDiscoveryHeaders } from "@/lib/agent/headers";

/**
 * Defense-in-depth for admin + technician + dashboard shells.
 * Requires a real session or refresh cookie — the readable `sparesx_auth`
 * flag alone is not enough (it is forgeable from the browser).
 * APIs still enforce requireAdmin / requireUser + role.
 *
 * Public pages also advertise agent discovery headers and can return
 * Markdown when a client asks for it.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const gated =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/technician") ||
    pathname.startsWith("/dashboard");

  if (gated) {
    const session = req.cookies.get(SESSION_COOKIE)?.value;
    const refresh = req.cookies.get(REFRESH_COOKIE)?.value;

    if (!session && !refresh) {
      const login = req.nextUrl.clone();
      const nextPath = `${pathname}${req.nextUrl.search || ""}`;
      login.pathname = "/login";
      login.search = "";
      login.searchParams.set("next", nextPath);
      // Clear a forged soft-auth flag so the shell does not look "logged in"
      const res = NextResponse.redirect(login);
      if (req.cookies.get(AUTH_FLAG_COOKIE)?.value) {
        res.cookies.set(AUTH_FLAG_COOKIE, "", { path: "/", maxAge: 0 });
      }
      return res;
    }
  }

  const markdownPath = markdownPathFromRequest(pathname);
  const wantsMd =
    req.method === "GET" &&
    !isInternalMarkdownFetch(req.headers) &&
    !isAgentInfrastructurePath(pathname) &&
    (Boolean(markdownPath) || wantsMarkdown(req.headers.get("accept")));

  if (wantsMd) {
    const htmlPath = markdownPath || pathname || "/";
    if (isPrivateAgentPath(htmlPath)) {
      const denied = new NextResponse(
        "# Not available\n\nThis page is private and is not published for agents.\n",
        { status: 404 },
      );
      applyDiscoveryHeaders(denied.headers, htmlPath, { markdown: true });
      return denied;
    }
    const rewrite = req.nextUrl.clone();
    const markdownTarget =
      htmlPath === "/"
        ? "/api/agent-markdown/index"
        : `/api/agent-markdown${htmlPath}`;
    rewrite.pathname = markdownTarget;
    rewrite.search = "";
    return NextResponse.rewrite(rewrite);
  }

  const res = NextResponse.next();

  if (
    req.method === "GET" &&
    !pathname.startsWith("/_next/") &&
    !pathname.startsWith("/api/")
  ) {
    applyDiscoveryHeaders(res.headers, pathname);
  }

  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|woff2?)$).*)",
  ],
};
