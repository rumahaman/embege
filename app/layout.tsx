import type { Metadata, Viewport } from "next"
import {seoEnabled} from "@/lib/mbg02-seo.mjs"
import { Poppins } from "next/font/google"
import "./globals.css"
import "./mbg02.css"

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-poppins",
})

export function generateMetadata(): Metadata {
 const live=seoEnabled(process.env)
 const title=process.env.VERCEL_ENV==="production"&&process.env.VERCEL_GIT_COMMIT_REF==="main"?"Manggung Bergizi Gratis 0.2 — Aldy Amis":"MBG 0.2 — Development Preview"
 const description="Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis. Periode 02, 14–19 Desember 2026."
 return {
  title,
  description,
  robots: { index: live, follow: live },
  ...(live?{metadataBase:new URL("https://manggungbergizigratis.id"),alternates:{canonical:"/"},openGraph:{title,description,url:"https://manggungbergizigratis.id",siteName:"Manggung Bergizi Gratis",type:"website",locale:"id_ID",images:[{url:"/brand/mbg-02/logo.webp",alt:"Badan Gigs Nasional — MBG 0.2"}]},twitter:{card:"summary",title,description,images:["/brand/mbg-02/logo.webp"]}}:{}),
  icons: { icon: "/brand/mbg-02/logo.webp" },
}
}
export const viewport: Viewport = { colorScheme: "only light", themeColor: "#F5E8CE", width: "device-width", initialScale: 1 }
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id" className={poppins.variable + " light"}><body className={poppins.className}>{children}</body></html>
}
