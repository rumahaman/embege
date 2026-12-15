import type {Metadata} from "next"
import Link from "next/link"
export const metadata:Metadata={title:"Privasi peserta | Manggung Bergizi Gratis",robots:{index:false,follow:false}}
export default function Privacy(){return <main className="m02" style={{minHeight:"100vh",padding:"44px 20px"}}><article style={{maxWidth:680,margin:"auto",display:"grid",gap:20}}>
<Link className="m02-text-link" href="/">← Kembali ke MBG</Link>
<p className="m02-eyebrow">Badan Gigs Nasional · Periode 02</p>
<h1 style={{fontSize:32,fontWeight:800,lineHeight:1.15,color:"#252B80"}}>Privasi peserta</h1>
<p>Badan Gigs Nasional (BGN) mengelola data reservasi Manggung Bergizi Gratis. Kami menggunakan nama, nomor WhatsApp, kota pilihan, dan persetujuanmu untuk mencatat reservasi, menghindari pendaftaran ganda, menghubungimu terkait acara, serta memeriksa kehadiran. Untuk reservasi internal baru mulai 15 Desember 2026, username Instagram wajib diisi sebagai bagian dari identitas reservasi. Email tetap opsional. Kami tidak menggunakan data ini untuk pemasaran. Reservasi sebelumnya tetap berlaku.</p>
<p>Data diproses melalui Vercel dan Supabase. Cloudflare Turnstile membantu mencegah pendaftaran otomatis. Jika diaktifkan, layanan Google digunakan untuk konfirmasi email dan rekap internal. Akses data peserta dibatasi untuk petugas yang berwenang.</p>
<p>Google Analytics hanya berjalan pada halaman informasi publik setelah kamu memilih Izinkan analitik. Kamu dapat menolak atau mengubah pilihan kapan saja; pilihan tersebut tidak memengaruhi reservasi. Nama, nomor WhatsApp, email, nomor reservasi dan data portal petugas tidak dikirim ke Google Analytics.</p>
<p>BGN akan menghapus atau menganonimkan data kontak peserta 90 hari setelah rangkaian acara berakhir. Untuk meminta akses, koreksi, atau penghapusan data, hubungi <a className="m02-text-link" href="https://www.instagram.com/badan.gigs.nasional/">@badan.gigs.nasional</a>. Kami akan memeriksa identitas pemohon sebelum memproses permintaan.</p>
<p>Reservasi Surabaya dikelola langsung oleh pihak venue melalui formulir terpisah. Periksa ketentuan pada formulir tersebut sebelum mengirim data.</p>
<small>Diperbarui 15 Desember 2026 · mbg02-v1</small></article></main>}
