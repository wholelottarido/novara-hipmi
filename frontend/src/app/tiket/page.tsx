import { Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

export const metadata: Metadata = {
  title: "Tiket Saya · HIPMI Padel × Novara",
  robots: { index: false, follow: false }
};

export default function TicketAccessPage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" className="closed-registration-page">
        <section className="shell closed-registration-panel">
          <p className="status-pill">Akses privat</p>
          <h1>Tiket saya.</h1>
          <p>
            Status registrasi dan tiket QR dibuka melalui tautan privat yang dikirim ke email
            pendaftar. Kami tidak meminta login dan tidak menampilkan tiket hanya berdasarkan email
            atau nomor registrasi.
          </p>
          <p className="info-row">
            <Mail aria-hidden="true" />
            <span>Cari email dari panitia HIPMI Padel, lalu buka tautan &ldquo;Lihat status&rdquo;.</span>
          </p>
          <p className="draft-note">
            Registrasi coming soon. Tautan tiket dikirim setelah registrasi dibuka dan pembayaran terverifikasi.
          </p>
          <Link className="button button-blue" href="/">Kembali ke beranda</Link>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
