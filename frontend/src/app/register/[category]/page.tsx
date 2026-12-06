import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

const categories = {
  tournament: {
    title: "Mini Tournament",
    scope: "registrasi tim"
  },
  "fun-match": {
    title: "Fun Match",
    scope: "registrasi individu"
  }
} as const;

type CategorySlug = keyof typeof categories;

export default async function CategoryRegistrationPage({
  params
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;

  if (!(category in categories)) {
    notFound();
  }

  const selected = categories[category as CategorySlug];

  return (
    <>
    <SiteHeader />
    <main id="main-content" className="closed-registration-page">
      <section className="shell closed-registration-panel">
        <p className="status-pill">Coming soon</p>
        <h1>{selected.title}</h1>
        <p>
          Formulir {selected.scope} dibuka bersamaan dengan pengumuman resmi jadwal, venue, dan
          biaya registrasi. Jadwal pembukaan: TBA.
        </p>
        <p className="draft-note">Belum ada kuota yang dipesan maupun pembayaran yang diminta pada tahap ini.</p>
        <div className="hero-actions">
          <Link className="button button-blue" href="/register">Ganti kategori</Link>
          <Link className="text-link" href="/">Kembali ke beranda</Link>
        </div>
      </section>
    </main>
    <SiteFooter />
    </>
  );
}
