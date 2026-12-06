import { NextRequest, NextResponse } from "next/server"

// Allow only synthetic staging endpoints and the new staging check-in page. Legacy API stays blocked.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (path === "/api/mbg02-preview/registration" &&
      (request.method === "GET" || request.method === "POST") &&
      process.env.VERCEL_ENV === "preview" &&
      process.env.VERCEL_GIT_COMMIT_REF === "development-mbg-002" &&
      process.env.MBG_STAGING_REGISTRATION_ENABLED === "true") return NextResponse.next()
  if ((path === "/check-in" || path === "/api/mbg02-preview/staff") &&
      process.env.VERCEL_ENV === "preview" &&
      process.env.VERCEL_GIT_COMMIT_REF === "development-mbg-002" &&
      process.env.MBG_STAGING_STAFF_ENABLED === "true" &&
      (request.method === "GET" || (path === "/api/mbg02-preview/staff" && request.method === "POST"))) return NextResponse.next()
  if ((path === "/admin" || path === "/api/mbg02-preview/admin") &&
      process.env.VERCEL_ENV === "preview" &&
      process.env.VERCEL_GIT_COMMIT_REF === "development-mbg-002" &&
      process.env.MBG_STAGING_STAFF_ENABLED === "true" &&
      (request.method === "GET" || (path === "/api/mbg02-preview/admin" && request.method === "POST"))) return NextResponse.next()
  if (path === "/api/mbg02-preview/release-diagnostic" && request.method === "GET" &&
      process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "development-mbg-002" &&
      process.env.MBG_STAGING_REGISTRATION_ENABLED === "true") return NextResponse.next()
  if ((path==="/check-in" || path==="/api/mbg02-staff") &&
      process.env.VERCEL_ENV==="production" && process.env.VERCEL_GIT_COMMIT_REF==="main" &&
      (request.method==="GET" || (path==="/api/mbg02-staff" && request.method==="POST" && process.env.MBG_PRODUCTION_STAFF_ENABLED==="true"))) return NextResponse.next()
  if (path==="/api/mbg02-preview/health" && request.method==="GET" && process.env.VERCEL_ENV==="preview" && process.env.VERCEL_GIT_COMMIT_REF==="development-mbg-002" && process.env.MBG_STAGING_STAFF_ENABLED==="true") return NextResponse.next()
  if ((path==="/admin" || path==="/api/mbg02-admin") && process.env.VERCEL_ENV==="production" && process.env.VERCEL_GIT_COMMIT_REF==="main" && (request.method==="GET" || (path==="/api/mbg02-admin"&&request.method==="POST"&&process.env.MBG_PRODUCTION_ADMIN_ENABLED==="true"))) return NextResponse.next()
  if (path === "/api/mbg02-events" && request.method === "GET" &&
      process.env.VERCEL_ENV === "production" && process.env.VERCEL_GIT_COMMIT_REF === "main") return NextResponse.next()
  if (path === "/api/mbg02-registration" && request.method === "POST" &&
      process.env.VERCEL_ENV === "production" && process.env.VERCEL_GIT_COMMIT_REF === "main" &&
      process.env.MBG_PRODUCTION_REGISTRATION_ENABLED === "true") return NextResponse.next()
  if (path.startsWith("/api/")) {
    return NextResponse.json({ success: false, message: "API disabled in preview." }, { status: 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } })
  }
  return NextResponse.redirect(new URL("/?preview=check-in-disabled", request.url))
}
export const config = { matcher: ["/api/:path*", "/check-in/:path*", "/admin/:path*"] }
