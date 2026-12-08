import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { RegistrationForm } from "@/components/registration/registration-form";
import { formatRupiah } from "@/lib/format";
import { loadPublicEvent } from "@/lib/public-event";

const categories = {
  tournament: {
    type: "TOURNAMENT",
    title: "Mini Tournament",
    scope: "registrasi tim"
  },
  "fun-match": {
    type: "FUN_MATCH",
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
  const publicEvent = await loadPublicEvent();
  const live = publicEvent.published ? publicEvent.categories.find((item) => item.type === selected.type) : undefined;
  const state = live?.state ?? "upcoming";
  const title = live?.title ?? selected.title;
  const status = {
    upcoming: {
      pill: "Coming soon",
      body: `Formulir ${selected.scope} dibuka bersamaan dengan pengumuman resmi jadwal, venue, dan biaya registrasi. Jadwal pembukaan: TBA.`
    },
    open: { pill: "Pendaftaran dibuka", body: "" },
    full: { pill: "Slot penuh", body: `Semua slot ${title} sudah terisi. Pantau halaman ini bila panitia menambah kuota.` },
    closed: { pill: "Pendaftaran ditutup", body: `Pendaftaran ${title} sudah ditutup panitia.` }
  }[state];

  if (live && state === "open" && publicEvent.published) {
    return (
      <>
        <SiteHeader />
        <main id="main-content" className="reg-page">
          <div className="shell reg-layout">
            <aside className="reg-aside" aria-labelledby="reg-title">
              <p className="status-pill">{status.pill}</p>
              <p className="eyebrow">{publicEvent.event.title}</p>
              <h1 id="reg-title">{title}</h1>
              {live.description ? <p className="reg-aside-description">{live.description}</p> : null}
              <dl className="reg-aside-facts">
                <div>
                  <dt>Biaya</dt>
                  <dd>
                    {formatRupiah(live.priceIdr)} <span>{selected.type === "TOURNAMENT" ? "per tim" : "per orang"}</span>
                  </dd>
                </div>
                <div>
                  <dt>Sisa slot</dt>
                  <dd>
                    {live.remaining} <span>dari {live.quota}</span>
                  </dd>
                </div>
              </dl>
              {live.prize ? (
                <p className="category-prize">
                  <span>Prizepool</span>
                  <strong>{live.prize}</strong>
                </p>
              ) : null}
              {live.benefits.length > 0 ? (
                <>
                  <p className="category-fields-label">Benefit</p>
                  <ul className="category-benefits">
                    {live.benefits.map((benefit) => (
                      <li key={benefit.label}>
                        {benefit.label}
                        {benefit.quantity > 1 ? ` ×${benefit.quantity}` : ""}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              <Link className="text-link" href="/#categories">
                Ganti kategori
              </Link>
            </aside>
            <RegistrationForm
              category={{
                type: live.type,
                title,
                description: live.description,
                priceIdr: live.priceIdr,
                adminFeeIdr: publicEvent.published ? (publicEvent.event.adminFeeIdr ?? 0) : 0,
                teamSize: live.teamSize,
                remaining: live.remaining,
                benefits: live.benefits
              }}
            />
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  return (
    <>
    <SiteHeader />
    <main id="main-content" className="closed-registration-page">
      <section className="shell closed-registration-panel">
        <p className="status-pill">{status.pill}</p>
        <h1>{title}</h1>
        <p>{status.body}</p>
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
