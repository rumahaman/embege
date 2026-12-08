import type {Metadata} from "next"
import Link from "next/link"
export const metadata:Metadata={title:"Layanan belum dibuka",robots:{index:false,follow:false}}
export default function Unavailable(){return <main className="m02" style={{minHeight:"100vh",padding:"48px 24px",background:"#F5E8CE",color:"#252B80"}}><article style={{maxWidth:640,margin:"auto",display:"grid",gap:18}}><p>BADAN GIGS NASIONAL / MBG 0.2</p><h1 style={{fontSize:"clamp(28px,5vw,44px)",fontWeight:800}}>Layanan operasional belum dibuka.</h1><p>Website saat ini hanya menyediakan informasi acara. Portal petugas dan administrator tidak aktif.</p><Link className="m02-text-link" href="/">Kembali ke website MBG</Link></article></main>}
