import Image from "next/image";
import Link from "next/link";
import { Wordmark } from "@/components/landing/site-header";
import { Reveal } from "@/components/motion/motion-primitives";

const options = [
  {
    slug: "tournament",
    eyebrow: "Per tim",
    title: "Mini Tournament",
    description: "Nama tim, anggota, email perwakilan, dan asal delegasi.",
    image: "/assets/illustrations/tournament.webp"
  },
  {
    slug: "fun-match",
    eyebrow: "Per individu",
    title: "Fun Match",
    description: "Nama peserta, email, dan asal delegasi.",
    image: "/assets/illustrations/fun-match.webp"
  }
] as const;

export default function RegistrationIndexPage() {
  return (
    <main id="main-content" className="registration-page">
      <div className="shell registration-nav">
        <Wordmark surface="dark" />
        <Link className="text-link" href="/">Kembali ke beranda</Link>
      </div>
      <Reveal className="shell registration-intro">
        <p className="event-owner">Pilih jalur registrasi.</p>
        <h1>Dua format.<br />Satu lapangan.</h1>
        <p>Registrasi coming soon. Formulir dibuka bersamaan dengan pengumuman resmi jadwal, venue, dan biaya registrasi.</p>
      </Reveal>
      <div className="shell category-grid registration-options">
        {options.map((option) => (
          <article className="category-card" key={option.slug}>
            <Image src={option.image} alt="" width={1920} height={1080} />
            <div className="category-copy">
              <p className="card-eyebrow">{option.eyebrow}</p>
              <h2>{option.title}</h2>
              <p>{option.description}</p>
              <Link className="text-link" href={`/register/${option.slug}`}>Lihat status formulir</Link>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
