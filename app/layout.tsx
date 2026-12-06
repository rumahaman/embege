import type { Metadata, Viewport } from "next"
import { Poppins } from "next/font/google"
import "./globals.css"
import "./mbg02.css"

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-poppins",
})

export const metadata: Metadata = {
  title: "MBG 0.2 — Development Preview",
  description: "Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis. Periode 02, 14–19 Desember 2026.",
  robots: { index: false, follow: false },
  icons: { icon: "/brand/mbg-02/logo.webp" },
}
export const viewport: Viewport = { colorScheme: "only light", themeColor: "#F5E8CE", width: "device-width", initialScale: 1 }
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id" className={poppins.variable + " light"}><body className={poppins.className}>{children}</body></html>
}
