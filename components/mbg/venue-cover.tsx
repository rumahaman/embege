"use client"

import Image from "next/image"
import { useState } from "react"

// Add only verified, organizer-authorized venue photos stored in public/brand/mbg-02/venues.
// Key by city code and match venue name to avoid displaying the wrong venue after a schedule change.
const photos: Record<string, { venue: string; src: string; credit?: string; source?: string; description?: string }> = {
  DMK: { venue: "Ababil Bergerak", src: "/brand/mbg-02/venues/demak-ababil-bergerak.webp" },
  MDN: { venue: "Warung Garasi Cozy Space", src: "/brand/mbg-02/venues/madiun-warung-garasi.webp" },
  TSK: { venue: "Veloce Garage", src: "/brand/mbg-02/venues/tasikmalaya-veloce.webp", credit: "Foto: Kabar Priangan", source: "https://kabarpriangan.pikiran-rakyat.com/pariwisata/pr-1488463960/jelajah-wisata-kuliner-terdekat-dari-stasiun-tasikmalaya-veloce-garage-coffee-cocok-buat-nongki-bareng-teman" },
  SBY: { venue: "Lstari Food & Common House", src: "/brand/mbg-02/venues/surabaya-lstari.webp", credit: "Pratinjau: @otakdori_ / Lemon8", source: "https://www.lemon8-app.com/%40otakdori_/7431074286863286800?region=id", description: "Pratinjau eksterior Lstari Food & Common House" },
  BGR: { venue: "Creofil Social Hub", src: "/brand/mbg-02/venues/bogor-creofil.webp", credit: "Dokumentasi: Media Warta Nasional", source: "https://mediawartanasional.com/foto/1858hut-ke-1-bmsn-siap-perangi-hoaks-dan-sajikan-berita-berbasis-data-yang-akurat/", description: "Dokumentasi kegiatan outdoor di Creofil Social Hub" },
  SKB: { venue: "Literastreet Coffee", src: "/brand/mbg-02/venues/sukabumi-literastreet.webp" },
}

export function VenueCover({code, venue, city}: {code: string; venue: string; city: string}) {
  const photo = photos[code]
  const [failedSrc, setFailedSrc] = useState("")
  const src = photo && photo.venue === venue && photo.src !== failedSrc ? photo.src : ""
  return (
    <div className="m02-explorer-cover m02-venue-media">
      <Image src={src || "/brand/mbg-02/venues/mbg-art.webp"}
        alt={src ? (photo?.description || "Foto " + venue) + ", " + city : "Ilustrasi MBG 0.2 (bukan foto venue)"}
        width={1200} height={675} sizes="(max-width: 767px) 100vw, 45vw"
        className={src ? "m02-venue-photo" : "m02-venue-fallback-art"}
        onError={src ? () => setFailedSrc(src) : undefined}/>
      {!src && <span className="m02-venue-photo-note">Foto venue menyusul</span>}
      {src && photo?.source && <a className="m02-venue-photo-note" href={photo.source} target="_blank" rel="noopener noreferrer">{photo.credit}</a>}
    </div>
  )
}
