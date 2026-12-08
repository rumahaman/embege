"use client"

import Image from "next/image"
import { useState } from "react"

// Add only verified, organizer-authorized venue photos stored in public/brand/mbg-02/venues.
// Key by city code and match venue name to avoid displaying the wrong venue after a schedule change.
const photos: Record<string, { venue: string; src: string }> = {
  DMK: { venue: "Ababil Bergerak", src: "/brand/mbg-02/venues/demak-ababil-bergerak.webp" },
  MDN: { venue: "Warung Garasi Cozy Space", src: "/brand/mbg-02/venues/madiun-warung-garasi.webp" },
  SKB: { venue: "Literastreet Coffee", src: "/brand/mbg-02/venues/sukabumi-literastreet.webp" },
}

export function VenueCover({code, venue, city}: {code: string; venue: string; city: string}) {
  const photo = photos[code]
  const [failedSrc, setFailedSrc] = useState("")
  const src = photo && photo.venue === venue && photo.src !== failedSrc ? photo.src : ""
  return (
    <div className="m02-explorer-cover m02-venue-media">
      <Image src={src || "/brand/mbg-02/venues/mbg-art.webp"}
        alt={src ? "Foto " + venue + ", " + city : "Ilustrasi MBG 0.2 (bukan foto venue)"}
        width={1200} height={675} sizes="(max-width: 767px) 100vw, 45vw"
        className={src ? "m02-venue-photo" : "m02-venue-fallback-art"}
        onError={src ? () => setFailedSrc(src) : undefined}/>
      {!src && <span className="m02-venue-photo-note">Foto venue menyusul</span>}
    </div>
  )
}
