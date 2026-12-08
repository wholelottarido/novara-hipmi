import { ArrowUpRight, BadgeCheck, CalendarDays, ClipboardList, Clock3, MapPin, QrCode, ScanLine, Users } from "lucide-react";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { EventCountdown } from "@/components/landing/event-countdown";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { TENTATIVE_NOTE, formatEventDay, formatEventHours, formatEventStamp, formatMeeting, scheduleOf } from "@/lib/event-schedule";
import { EVENT_NAME } from "@/lib/brand";
import { formatRupiah } from "@/lib/format";
import { CATEGORY_SLUG, REGISTRATION_LABEL, loadPublicEvent } from "@/lib/public-event";
import { VenueLink } from "@/components/venue-link";
import {
  HeroSequence,
  HeroSequenceItem,
  ParallaxLayer,
  Reveal,
  SplitLines
} from "@/components/motion/motion-primitives";

// Tampilan statis per kategori (foto, nada warna, data formulir). Judul, deskripsi, harga, kuota,
// benefit dan status pendaftaran datang dari API event yang dipublikasikan (diatur admin di
// /admin/settings/event). Selama acara belum dipublikasikan, nilainya tetap TBA.
const categories = [
  {
    number: "01",
    type: "TOURNAMENT",
    slug: CATEGORY_SLUG.TOURNAMENT,
    tone: "light",
    eyebrow: "Kompetitif · per tim",
    title: "Mini Tournament",
    description: "Bawa tim terbaikmu dan bertanding dalam format kompetitif bersama komunitas.",
    fields: ["Nama tim", "Nama anggota tim", "Email perwakilan", "Asal delegasi"],
    unit: "per tim",
    quotaUnit: "tim",
    image: "/assets/photos/mixed-handshake-court.webp"
  },
  {
    number: "02",
    type: "FUN_MATCH",
    slug: CATEGORY_SLUG.FUN_MATCH,
    tone: "dark",
    eyebrow: "Sosial · per individu",
    title: "Fun Match",
    description: "Datang sendiri, main santai, dan kenalan dengan pemain dari berbagai kampus.",
    fields: ["Nama peserta", "Email", "Asal delegasi"],
    unit: "per orang",
    quotaUnit: "peserta",
    image: "/assets/photos/doubles-match-outdoor.webp"
  }
] as const;

// Foto stok berlisensi (lihat public/assets/photos/PHOTO_MANIFEST.json). Bukan dokumentasi acara.
const aboutPhotos = [
  { src: "/assets/photos/player-serve-blue.webp", alt: "Pemain padel bersiap melakukan servis di lapangan biru", width: 1280, height: 853 },
  { src: "/assets/photos/two-rackets-blue-court.webp", alt: "Dua raket padel tergeletak di lapangan biru", width: 2000, height: 1333 },
  { src: "/assets/photos/net-blue-court.webp", alt: "Net dan dinding lapangan padel dengan permukaan biru", width: 2000, height: 1501 }
] as const;

const steps = [
  { icon: ClipboardList, title: "Pilih kategori", body: "Daftar sebagai tim untuk Mini Tournament atau individu untuk Fun Match." },
  { icon: BadgeCheck, title: "Daftar & bayar", body: "Transfer sesuai instruksi resmi, lalu unggah bukti pembayaran untuk diverifikasi panitia." },
  { icon: QrCode, title: "Terima QR", body: "Tiket QR diterbitkan dan dikirim ke email setelah pembayaran terverifikasi." },
  { icon: ScanLine, title: "Check-in", body: "Tunjukkan QR di meja registrasi pada hari acara. Satu QR hanya bisa dipakai sekali." }
] as const;

const faqs = [
  {
    q: "Siapa yang boleh ikut?",
    a: "Anggota HIPMI PT dan peserta eksternal (delegasi kampus atau komunitas lain). Asal delegasi dicatat saat registrasi."
  },
  {
    q: "Apakah perlu membuat akun?",
    a: "Tidak. Setelah mendaftar kamu mendapat nomor pendaftaran. Buka menu Tiket Saya, lalu masukkan nomor itu dan email pendaftar untuk melihat status pembayaran dan tiket QR."
  },
  {
    q: "Bagaimana pembayaran diverifikasi?",
    a: "Panitia mencocokkan bukti yang kamu unggah dengan mutasi rekening resmi. Mengunggah bukti saja belum berarti lunas; status berubah setelah panitia menyetujui."
  },
  {
    q: "Kapan QR tiket dikirim?",
    a: "Setelah pembayaran terverifikasi. Panitia menargetkan seluruh tiket terkirim paling lambat H-3 sebelum technical meeting. Jadwal technical meeting: {meeting}."
  },
  {
    q: "Satu tiket untuk siapa?",
    a: "Mini Tournament mendapat satu QR per tim. Fun Match mendapat satu QR per peserta."
  },
  {
    q: "Bagaimana kalau QR tidak bisa dibuka saat check-in?",
    a: "Panitia dapat memeriksa namamu di guest list dengan verifikasi identitas. Tanpa verifikasi identitas, check-in tidak dapat dilakukan."
  },
  {
    q: "Ke mana saya bisa bertanya?",
    a: "Kontak resmi panitia: coming soon. Kontak akan dimuat di halaman ini bersama pengumuman acara."
  }
] as const;

/** Art-directed hero photo without identifiable faces: landscape on desktop, portrait on mobile. */
function HeroPicture() {
  const common = { alt: "", fill: true, priority: true, sizes: "100vw" } as const;
  const {
    props: { srcSet: desktopSrcSet }
  } = getImageProps({ ...common, src: "/assets/photos/balls-long-shadow-blue.webp" });
  const {
    props: { srcSet: mobileSrcSet, ...mobileImg }
  } = getImageProps({ ...common, src: "/assets/photos/balls-shadow-blue-court.webp" });

  return (
    <picture>
      <source media="(min-width: 64rem)" srcSet={desktopSrcSet} />
      <source media="(max-width: 63.9375rem)" srcSet={mobileSrcSet} />
      <img {...mobileImg} alt="" className="hero-backdrop-image" />
    </picture>
  );
}

/** "Sabtu," / "12 Desember" / "2026" — three balanced display lines. */
function dateHeadingLines(iso: string): string[] {
  const [weekday = "", rest = ""] = formatEventDay(iso).split(", ");
  const parts = rest.split(" ");
  return [`${weekday},`, parts.slice(0, -1).join(" "), parts.at(-1) ?? ""];
}

export default async function HomePage() {
  const publicEvent = await loadPublicEvent();
  const schedule = scheduleOf(publicEvent);
  const tentative = Boolean(schedule.startsAt) && !schedule.confirmed;
  const venue = schedule.venue ?? "TBA";
  const meeting = formatMeeting(schedule);
  const registrationOpen = publicEvent.published && publicEvent.categories.some((category) => category.state === "open");
  const liveCategory = (type: "TOURNAMENT" | "FUN_MATCH") =>
    publicEvent.published ? publicEvent.categories.find((category) => category.type === type) : undefined;
  return (
    <>
      <SiteHeader />

      <main id="main-content">
        <section className="hero hero-photo" aria-labelledby="hero-title">
          <ParallaxLayer className="hero-backdrop" entranceClassName="hero-backdrop-entrance" range={28}>
            <HeroPicture />
          </ParallaxLayer>
          <div className="shell hero-grid">
            <HeroSequence>
              <HeroSequenceItem index={0}><p className="eyebrow eyebrow-on-blue">HIPMI PT UNJ presents</p></HeroSequenceItem>
              <HeroSequenceItem index={1}>
                <h1 id="hero-title" className="hero-title hero-title-name" aria-label={EVENT_NAME}>
                  <span aria-hidden="true" className="hero-title-accent">HIPMI</span>
                  <span aria-hidden="true">Beyond</span>
                  <span aria-hidden="true">the <span className="hero-title-accent">Court</span></span>
                </h1>
              </HeroSequenceItem>
              <HeroSequenceItem index={2}>
                <p className="hero-lead">
                  Mini tournament &amp; fun match. Satu lapangan, banyak koneksi. Saatnya bertemu
                  komunitas muda yang siap bermain dan bertumbuh.
                </p>
              </HeroSequenceItem>
              <HeroSequenceItem index={3}>
                <div className="hero-actions">
                  <Link className="button button-arrow" href="/register">
                    Daftar sekarang <ArrowUpRight aria-hidden="true" />
                  </Link>
                  <Link className="button button-ghost-light" href="/#categories">Lihat kategori</Link>
                </div>
              </HeroSequenceItem>
              <HeroSequenceItem index={4}>
                <p className="draft-note">
                  {schedule.startsAt ? `${formatEventDay(schedule.startsAt)} · ${formatEventHours(schedule)}` : "Date: TBA"} · Venue: {venue} ·
                  Registrasi: {registrationOpen ? "dibuka" : "coming soon"}
                </p>
              </HeroSequenceItem>
            </HeroSequence>
            <p className="hero-photo-tag" aria-hidden="true">
              <span>01 / 26</span>
              <span>Play · Connect · Compete</span>
            </p>
          </div>
        </section>

        <section className="event-band" aria-label="Ringkasan acara">
          <Reveal as="ul" variant="stagger" className="shell band-row">
            <li>Date: {schedule.startsAt ? formatEventStamp(schedule.startsAt) : "TBA"}</li>
            <li aria-hidden="true">✳</li>
            <li>Mini Tournament</li>
            <li aria-hidden="true">✳</li>
            <li>Fun Match</li>
            <li aria-hidden="true">✳</li>
            <li>Venue: {venue}</li>
          </Reveal>
        </section>

        <section className="section section-date" id="date" aria-labelledby="date-title">
          <div className="shell date-layout">
            <Reveal variant="lines" className="date-heading">
              <p className="eyebrow eyebrow-on-blue" data-reveal-fade>Save the date</p>
              <h2 id="date-title">
                <SplitLines lines={schedule.startsAt ? dateHeadingLines(schedule.startsAt) : ["Date:", "TBA."]} />
              </h2>
              {tentative ? <p className="date-badge">Jadwal dapat berubah</p> : null}
            </Reveal>
            <Reveal className="date-panel" delay={0.1}>
              <dl className="date-facts">
                <div>
                  <dt><CalendarDays aria-hidden="true" /> Tanggal</dt>
                  <dd>{schedule.startsAt ? formatEventDay(schedule.startsAt) : "TBA"}</dd>
                </div>
                <div>
                  <dt><Clock3 aria-hidden="true" /> Waktu</dt>
                  <dd>{formatEventHours(schedule)}</dd>
                </div>
                <div>
                  <dt><MapPin aria-hidden="true" /> Venue</dt>
                  <dd><VenueLink schedule={schedule} fallback="TBA · diumumkan segera" address /></dd>
                </div>
                <div>
                  <dt><Users aria-hidden="true" /> Technical meeting</dt>
                  <dd>{meeting}</dd>
                </div>
              </dl>
              <p className="date-countdown-label">Menuju hari H</p>
              <EventCountdown schedule={schedule} />
              <p className="date-note">{tentative || !schedule.startsAt ? TENTATIVE_NOTE : "Jadwal final. Sampai jumpa di lapangan."}</p>
            </Reveal>
          </div>
        </section>

        <section className="section section-about" id="about" aria-labelledby="about-title">
          <div className="shell about-grid">
            <Reveal variant="lines">
              <p className="eyebrow" data-reveal-fade>Tentang acara</p>
              <h2 id="about-title"><SplitLines lines={["Satu lapangan.", "Banyak koneksi."]} /></h2>
            </Reveal>
            <Reveal className="about-copy" delay={0.08}>
              <p>
                Main padel, kenalan sama anak HIPMI PT dan <span className="nowrap">teman-teman</span> dari luar, pulang bawa relasi
                baru. <span className="nowrap">Networking-nya</span> di lapangan, bukan di ruang rapat.
              </p>
              <p>
                Mau tanding serius bareng tim atau main santai sendiri? <span className="nowrap">Dua-duanya</span> bisa. Detail jadwal
                dan venue resmi diumumkan di halaman ini, jadi pantau terus.
              </p>
            </Reveal>
          </div>
          <div className="shell about-mosaic">
            {aboutPhotos.map((photo, index) => (
              <Reveal variant="clip" className={`about-photo about-photo-${index + 1}`} key={photo.src} delay={index * 0.12}>
                <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} sizes="(max-width: 40rem) 100vw, 33vw" />
              </Reveal>
            ))}
          </div>
        </section>

        <section className="section section-categories" id="categories" aria-labelledby="categories-title">
          <div className="shell">
            <Reveal variant="lines" className="section-heading">
              <div>
                <h2 id="categories-title"><SplitLines lines={["Your court.", "Your rules."]} /></h2>
              </div>
            </Reveal>
            <div className="category-grid">
              {categories.map((category, index) => {
                const live = liveCategory(category.type);
                const state = live?.state ?? "upcoming";
                const title = live?.title ?? category.title;
                const fields = category.type === "TOURNAMENT" && live?.teamSize
                  ? category.fields.map((field) => (field === "Nama anggota tim" ? `Nama ${live.teamSize} anggota tim` : field))
                  : category.fields;
                return (
                  <Reveal as="article" className={`category-card category-card-${category.tone}`} key={category.slug} delay={index * 0.1}>
                    <span className="category-number" aria-hidden="true">{category.number}</span>
                    <div className="category-media">
                      <Image src={category.image} alt="" width={2000} height={1333} sizes="(max-width: 40rem) 100vw, 50vw" />
                    </div>
                    <div className="category-copy">
                      <div className="category-topline">
                        <p className="eyebrow">{category.eyebrow}</p>
                        <span className={`category-state category-state-${state}`}>{REGISTRATION_LABEL[state]}</span>
                      </div>
                      <h3>{title}</h3>
                      <p>{live?.description || category.description}</p>
                      <dl className="category-facts">
                        <div>
                          <dt>Biaya</dt>
                          <dd>{live && live.priceIdr > 0 ? formatRupiah(live.priceIdr) : "TBA"} <span>{category.unit}</span></dd>
                        </div>
                        <div>
                          <dt>Kuota</dt>
                          <dd>
                            {live && live.quota > 0 ? `${live.quota} ${category.quotaUnit}` : <>TBA <span>{category.quotaUnit}</span></>}
                            {live && live.quota > 0 ? <span>{live.remaining > 0 ? `Sisa ${live.remaining} slot` : "Slot habis"}</span> : null}
                          </dd>
                        </div>
                      </dl>
                      {live?.prize ? (
                        <p className="category-prize">
                          <span>Prizepool</span>
                          <strong>{live.prize}</strong>
                        </p>
                      ) : null}
                      {live && live.benefits.length > 0 ? (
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
                      <p className="category-fields-label">Data yang diperlukan</p>
                      <ul className="category-fields">
                        {fields.map((field) => <li key={field}>{field}</li>)}
                      </ul>
                      {state === "full" || state === "closed" ? (
                        <span className="button category-cta is-unavailable" aria-disabled="true">
                          {state === "full" ? "Slot penuh" : "Pendaftaran ditutup"}
                        </span>
                      ) : (
                        <Link className="button button-arrow category-cta" href={`/register/${category.slug}`}>
                          {state === "open" ? `Daftar ${title}` : `Pilih ${title}`} <ArrowUpRight aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        <section className="section section-steps" id="how-to-join" aria-labelledby="steps-title">
          <div className="shell">
            <Reveal variant="lines" className="section-heading">
              <div>
                <h2 id="steps-title"><SplitLines lines={["Four steps", "to play."]} /></h2>
              </div>
            </Reveal>
            <Reveal as="ol" variant="stagger" className="steps-grid">
              {steps.map((step, index) => (
                <li className="step" key={step.title}>
                  <span className="step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  <step.icon className="step-icon" aria-hidden="true" />
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </li>
              ))}
            </Reveal>
          </div>
        </section>

        <section className="section section-questions" id="questions" aria-labelledby="faq-title">
          <div className="shell questions-layout">
            <Reveal variant="lines">
              <h2 id="faq-title"><SplitLines lines={["Good", "to know."]} /></h2>
            </Reveal>
            <Reveal variant="stagger" className="question-list" delay={0.1}>
              {faqs.map((item) => ({ ...item, a: item.a.replace("{meeting}", meeting) })).map((faq) => (
                <details key={faq.q}>
                  <summary>{faq.q}</summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </Reveal>
          </div>
        </section>

        <section className="final-cta final-cta-photo" aria-labelledby="final-cta-title">
          {/* Foto pilihan owner 2026-12-06 (stok berlisensi, lihat PHOTO_MANIFEST.json). */}
          <ParallaxLayer className="final-cta-backdrop" entranceClassName="final-cta-backdrop-inner" range={24}>
            <Image
              src="/assets/photos/player-backhand-blue-court.webp"
              alt=""
              fill
              sizes="(min-width: 64rem) 70vw, 100vw"
              className="final-cta-backdrop-image"
            />
          </ParallaxLayer>
          <Reveal variant="lines" className="shell final-cta-inner">
            <h2 id="final-cta-title"><SplitLines lines={["Ready", { text: "to play?", className: "text-accent" }]} /></h2>
            <div data-reveal-fade>
              <p>Registrasi coming soon. Siapkan tim terbaikmu dan pantau pengumuman resmi di halaman ini.</p>
              <Link className="button button-arrow" href="/register">
                Lihat jalur registrasi <ArrowUpRight aria-hidden="true" />
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
