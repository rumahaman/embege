import type { Metadata, Viewport } from "next"
import { headers } from "next/headers"
import { indexableHost, SITE_ORIGIN, SITE_NAME } from "@/lib/mbg02-seo.mjs"
import { analyticsEnabled } from "@/lib/mbg02-analytics.mjs"
import { PublicAnalytics } from "@/components/mbg/public-analytics"
import { Poppins } from "next/font/google"
import "./globals.css"
import "./mbg02.css"

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-poppins",
})

export async function generateMetadata(): Promise<Metadata> {
 const live=indexableHost(process.env,(await headers()).get("host"))
 return {title:SITE_NAME,metadataBase:new URL(SITE_ORIGIN),robots:{index:live,follow:live},icons:{icon:"/brand/mbg-02/logo.webp"}}
}
export const viewport: Viewport = { colorScheme: "only light", themeColor: "#F5E8CE", width: "device-width", initialScale: 1 }
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const analytics=analyticsEnabled(process.env,(await headers()).get("host"))
  return <html lang="id" className={poppins.variable + " light"}><body className={poppins.className}>{children}{analytics&&<PublicAnalytics/>}</body></html>
}
