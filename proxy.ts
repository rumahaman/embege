import { NextRequest, NextResponse } from "next/server"

// Only the synthetic staging endpoint may pass. Legacy API and check-in remain blocked.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (path === "/api/mbg02-preview/registration" &&
      (request.method === "GET" || request.method === "POST") &&
      process.env.VERCEL_ENV === "preview" &&
      process.env.VERCEL_GIT_COMMIT_REF === "development-mbg-002" &&
      process.env.MBG_STAGING_REGISTRATION_ENABLED === "true") return NextResponse.next()
  if (path.startsWith("/api/")) {
    return NextResponse.json({ success: false, message: "API disabled in preview." }, { status: 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } })
  }
  return NextResponse.redirect(new URL("/?preview=check-in-disabled", request.url))
}
export const config = { matcher: ["/api/:path*", "/check-in/:path*"] }
