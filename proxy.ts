import { NextRequest, NextResponse } from "next/server"

// This branch is a visual review only. Prevent inherited Vercel preview
// credentials from writing to the MBG 0.1 registration or check-in backend.
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ success: false, message: "API disabled in visual preview." }, { status: 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } })
  }
  return NextResponse.redirect(new URL("/?preview=check-in-disabled", request.url))
}

export const config = { matcher: ["/api/:path*", "/check-in/:path*"] }
