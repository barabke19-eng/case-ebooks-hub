import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const path = req.nextUrl.pathname;

    if (path.startsWith("/admin") && token?.role !== "ADMIN") {
      return NextResponse.redirect(new URL("/dashboard?error=forbidden", req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token,
    },
    pages: { signIn: "/login" },
  }
);

// Only these paths require an authenticated (and for /admin, admin) session.
// Everything else — landing page, case/ebook listings, auth pages, public
// APIs — stays open, and premium content is still individually gated
// server-side inside each API route / page, per the "never trust the
// frontend" requirement.
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/admin/:path*",
    "/api/user/:path*",
    "/api/subscription/:path*",
    "/api/admin/:path*",
    "/api/ebooks/:path*/download",
  ],
};
