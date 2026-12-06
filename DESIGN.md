# DESIGN.md — HIPMI Padel × Novara

**Design direction:** Option B — Urban Professional / Electric Blue & Lime  
**Audience:** anggota HIPMI PT Jakarta dan mahasiswa eksternal  
**Platform:** responsive Next.js website (peserta dan dashboard panitia)  
**Status:** spesifikasi desain untuk implementasi MVP, bukan branding resmi yang telah disahkan.

## 0. Instructions for Codex

Baca `AGENTS.md`, `PROJECT_SPEC.md`, dan dokumen ini sebelum mengimplementasikan UI. `DESIGN.md` menjadi acuan utama visual, layout, responsive behavior, motion, serta interaction states; `PROJECT_SPEC.md` tetap menjadi acuan business logic, API, data, dan security. Gunakan `docs/UML_Activity_Diagram_HIPMI_Novara.pdf` sebagai acuan alur. Jika ada konflik, jangan mengubah business rules demi visual; dokumentasikan dan selesaikan sesuai instruksi terbaru pemilik proyek.

Dokumen ini berdiri sendiri sebagai pengganti kebutuhan menyertakan HTML dan PNG prototype ke `docs/references/`. Arah visual di bawah dirangkum dari prototype Option B yang telah dipilih, termasuk screenshot-nya, dengan peningkatan motion dan layout yang diminta. Tidak perlu menyalin HTML demo, QR demo, localStorage, tombol simulasi pembayaran, atau admin tanpa autentikasi ke aplikasi production.

**Struktur repository yang diinginkan pemilik proyek (menggantikan rujukan lokasi dokumen pada spesifikasi lama):**

```text
hipmi-padel/
  AGENTS.md
  PROJECT_SPEC.md
  DESIGN.md
  docs/
    UML_Activity_Diagram_HIPMI_Novara.pdf
  public/
    images/
    logos/
  src/
    components/
      ui/
      landing/
      motion/
      registration/
      payment/
      ticket/
      admin/
  README.md
  IMPLEMENTATION_STATUS.md  # root project, living progress ledger
  TESTING_REPORT.md         # root project, actual test outcomes
  DEPLOYMENT_GUIDE.md       # root project, deployment preparation
```

Folder `docs/` khusus UML. Dokumentasi progress, testing, dan deployment yang diminta dokumen lama tetap dibuat, tetapi letakkan di root. Jangan membuat `docs/references/` hanya untuk menyimpan prototype. Aset yang diperlukan runtime berada di `public/` atau source component; aset tambahan harus memiliki izin penggunaan. Tidak ada perubahan pada infrastruktur, database, atau metode pembayaran akibat dokumen desain ini.

## 1. Visual direction

Desain harus terasa seperti kampanye event olahraga perkotaan, bukan template SaaS, formulir generik, atau landing page klub yang menjual membership. Kombinasi **competitive, urban, youthful, social, professional**. Gunakan headline display besar, kontras tegas, garis lapangan, bentuk geometris, dan whitespace editorial. Padel adalah identitas utama: ilustrasi raket berlubang (tanpa senar), bola, lapangan dengan net dan dinding. Jangan gunakan visual tenis yang keliru.

- Pertahankan komposisi hero split seperti prototype: teks kiri, artwork court/racket kanan, blue canvas penuh, CTA lime.
- Pertahankan motif angka besar, label kecil uppercase dengan tracking lebar, garis diagonal/arah panah, dan category card putih versus dark navy.
- Gunakan ilustrasi SVG orisinal atau aset berlisensi. Buat visual court dalam perspektif/isometrik dengan garis putih/biru muda, raket lime dan bola lime. Hindari emoji sebagai ikon utama, foto stok yang tidak relevan, efek glass berlebihan, neon glow, gradient generik, atau tumpukan card membulat.
- Admin harus fungsional dan tenang; gunakan identitas warna yang sama tanpa dekorasi kampanye mengganggu tugas operasional.
- Semua nama acara, logo teks, headline, harga, tanggal, venue, kuota, benefit dan detail lain yang belum disahkan harus diperlakukan sebagai draft/konfigurasi. Jangan mengarang sponsor, venue, hadiah, atau testimoni.

## 2. Design tokens

Gunakan semantic CSS variables dan Tailwind theme yang terpusat. Jangan hardcode warna di setiap komponen. Token berikut mempertahankan palet prototype; status warna merupakan tambahan untuk accessibility dan UI operasional.

| Token | Hex | Usage |
|---|---|---|
| `primary` | `#233BC5` | Hero, primary CTA, active navigation |
| `primary-deep` | `#152889` | Artwork depth, hover/pressed |
| `accent` | `#D0F544` | CTA lime, competitive emphasis, ticker |
| `background` | `#F5F6F2` | Off-white page canvas |
| `surface` | `#FFFFFF` | Forms, cards, tables |
| `foreground` | `#101828` | Main text, dark panel, sidebar |
| `muted` | `#647084` | Secondary text (check contrast on tinted backgrounds) |
| `border` | `#DFE3E8` | Dividers and non-interactive borders |
| `success` | `#166534` | Paid / check-in success text |
| `success-bg` | `#DCFCE7` | Success background |
| `warning` | `#92400E` | Pending status text |
| `warning-bg` | `#FEF3C7` | Pending background |
| `danger` | `#B91C1C` | Error/rejected text |
| `danger-bg` | `#FEE2E2` | Error background |

Primary CTA: lime on blue hero with dark navy text; blue with white text on light backgrounds. Secondary CTA: outlined, readable on its actual surface. Do not use white text on lime. Status must use labels/icons as well as colors. Check WCAG AA contrast, including input borders, focus rings and muted text.

### 2.1 Typography

Use Archivo Black (or compatible licensed bold display) for campaign headings and DM Sans for body/UI; use locally hosted fonts or `next/font` with appropriate licensing and fallback. No font download dependency at runtime if assets can be bundled. Actual HTML prototype used system sans; these fonts are the proposed implementation typography, not a claim about the demo.

| Role | Desktop | Mobile | Style |
|---|---|---|---|
| Hero headline | 84–112px | 48–72px responsive | Extra bold, tight leading (~0.9–1), tracking -0.05em |
| Section heading | 44–58px | 30–40px | Bold, editorial |
| Page heading | 32–44px | 28–36px | Clear and compact |
| Card heading | 26–36px | 24–30px | Bold |
| Body | 15–17px | 15–16px | Line height 1.5–1.65 |
| Eyebrow | 11–12px | 11–12px | Uppercase, tracking 0.12–0.18em |
| Admin table | 13–14px | 13–14px | Tabular numerals for prices and counts |

Use `clamp()` where appropriate and adapt headline layout to actual font metrics. On 360px, prevent clipping of `CONNECT.` and `COMPETE.`; reduce display size as needed instead of forcing overflow. UI instructions use Indonesian; sports headlines and compact labels may use English.

### 2.2 Geometry, spacing, layout

- 4px base spacing; common values 8, 12, 16, 24, 32, 48, 64, 80, 96px.
- Main max-width 1220px including gutters; desktop gutters 28–40px, tablet 24px, mobile 16–20px. Full-bleed hero and ticker.
- Header ~76px desktop / ~64px mobile. Desktop hero ~515–580px minimum height, grid 1.05fr/0.95fr. Mobile hero stacks text then artwork; no fixed viewport-height requirement.
- Section spacing ~64–96px desktop, 40–56px mobile; prototype's tighter 56px section spacing may be retained for compact screens.
- Radius 4–12px (buttons 4–6px; cards 4–8px; dialog 10–12px). Keep geometry sporty. Thin borders; restrained shadows only for elevation or overlay.
- Responsive breakpoints: mobile <640px; tablet 640–1023px; desktop >=1024px. Test 360, 390, 768, 1024 and 1440px. Avoid horizontal overflow and inaccessible nested scrolling.
- Touch targets at least 44x44px; focus-visible rings clear on light, dark and blue surfaces.

## 3. Public website — section blueprint

### 3.1 Header / navigation

White header with provisional HIPMI PADEL text mark, small `PT UNJ / 2026` label and geometric blue/lime mark until official branding supplied. Navigation: About, Categories, How to Join, FAQ, Tiket Saya and Register CTA. On mobile use accessible menu/drawer and compact CTA. Header may be sticky, with subtle elevation after scroll; do not obscure anchor targets or mobile keyboard. Admin login may be a discreet footer link, not a public demo admin switch.

### 3.2 Hero (reference composition)

```text
┌─────────────────────────────────────────────────────────────┐
│ HIPMI PADEL                About · FAQ · Tiket Saya · Daftar│
├───────────────────────────────┬─────────────────────────────┤
│ HIPMI PT UNJ PRESENTS         │   / white court lines /    │
│ PLAY.                         │  / perspective blue court /│
│ CONNECT.                      │      lime padel racket      │
│ COMPETE. (lime)               │           lime ball        │
│ Short Indonesian event copy   │             01 / 26         │
│ [REGISTER NOW ↗] [Kategori]   │                             │
├───────────────────────────────┴─────────────────────────────┤
│ 18 DES 2026 · TENTATIF  ✳  MINI TOURNAMENT  ✳  FUN MATCH    │
└─────────────────────────────────────────────────────────────┘
```

Blue background, white first two headline lines, lime last line. Use staggered headline entrance and artwork entrance; do not let art compete with CTA or become an obstacle to reading. Copy baseline from prototype: “Mini tournament & fun match. Satu lapangan, banyak koneksi. Saatnya bertemu komunitas muda yang siap bermain dan bertumbuh.” Date is tentative and driven by configured event data. No fake countdown.

### 3.3 Event information / athletic strip

Lime information band with date, event categories and location if confirmed (otherwise label tentative). Use a static row or restrained ticker with accessible pause control. Add concise About section with community and networking context; do not invent match rules or venue. Can use editorial two-column composition on desktop, stacked on mobile. About may be grouped with category intro for compact MVP.

> **Keputusan owner 2026-12-06 (menggantikan detail di §3.4–§3.6 bila bertentangan):** eyebrow bernomor `01 / CHOOSE YOUR GAME`, `02 / ROAD TO THE COURT`, `03 / QUESTIONS` serta kalimat pendamping di samping judul Kategori dan Cara Daftar dihapus; judul section tampil besar (token `--size-section-title`) membentang penuh; paragraf About rata kiri di bawah judul. Informasi acara yang belum diumumkan ditulis `TBA`, status registrasi `Coming soon`. Hero memakai foto tanpa wajah; foto pemain backhand dipakai di section CTA.

### 3.4 Categories — “YOUR COURT. YOUR RULES.”

Section eyebrow `01 / CHOOSE YOUR GAME`. Two cards of equal visual weight: white Mini Tournament (team/competitive), navy Fun Match (individual/social). Oversized decorative 01/02, accessible headings, price and unit, available slots when backed by DB, approved benefit list, and actionable CTA. Tournament estimated Rp350.000–400.000/tim, Fun Match estimated Rp150.000/orang; actual payment values must come from configured event settings, not static demo prices. Show availability and registration closed states; no fake scarcity. On mobile stack full-width cards. Hover/tap/selected states distinct; selecting card navigates to correct registration route.

### 3.5 How to Join — “FOUR STEPS TO PLAY.”

Section eyebrow `02 / ROAD TO THE COURT`. Four numbered steps with line motifs: pilih kategori → daftar & bayar → terima QR → check-in. Copy adapts to active payment method; manual explicitly includes upload and admin verification. Four columns desktop, two-by-two tablet/mobile or one column when necessary.

### 3.6 FAQ and final CTA

Section eyebrow `03 / QUESTIONS`, headline `GOOD TO KNOW.` Accordion with accessible keyboard and expanded state. Questions: eligible participants, payment verification, when QR arrives (target H-3 before technical meeting), ticket per team/individual, check-in, guest list, support. Refund/benefit/venue only if configured. Add bold final CTA panel with consistent hero palette and footer attribution HIPMI PT UNJ × Novara, contact/privacy links when provided. Do not invent social URLs.

## 4. Participant screens

Keep public pages in a consistent visual shell. Forms use centered content max-width 900px, with primary form/summary side-by-side on desktop if useful, stacked on mobile. Show steps with current/completed indicators and explicit text. No account creation requirement for participants unless product scope changes. No public payment method switch.

| Screen | Design & interaction requirements |
|---|---|
| Category selection | Repeat visual category cards, selection indication, price and availability, back action. |
| Registration | Heading `LET’S GET YOU ON COURT.`; dynamic fields for team or individual from spec, input labels, helper text, inline errors, review and consent as required; preserve form values between steps. |
| Order review | Show reference, category, names as appropriate, total from server, and next action; allow corrections before order finalized where business logic permits. |
| Manual payment (default) | Heading `COMPLETE YOUR REGISTRATION.`; official bank/recipient/nominal, copy controls, deadline, upload proof with filename/preview/removal, validation, upload progress if measured, explicit submit; pending-verification state after accepted upload. |
| Midtrans (when ready) | Secure provider checkout; clear amount and status, pending/expired/failure instructions, retry only per transaction rules. No fake paid button, no fake QR payment. |
| Ticket lookup / status | Secure reference access per PROJECT_SPEC, status timeline, pending action, rejection reason and reupload, ticket only after verified payment, email resend/support per permissions. |
| E-ticket | Blue ticket header, white body, large readable QR on white with quiet zone, event/category/reference, one per team or individual; save/download action; no moving QR pixels. Print-friendly layout. |
| Errors / closed registration | Explicit reason, safe next action, retry/back where relevant. No blank page or misleading success. |

Use phone-friendly input modes, accessible file inputs, and price formatting `id-ID`/IDR. Disable duplicate submissions while pending; show textual loading feedback; keep errors visible with associated fields and focus on first invalid field when helpful. Do not put private data in animation debug logs, public URL parameters, or screenshots used for testing.

## 5. Admin dashboard

### 5.1 Shell

Desktop dark navy sidebar ~215–240px, lime active item with dark text; main content off-white, white data panels, clear hierarchy. Topbar includes page title, breadcrumbs where useful, event context and authenticated account/logout. Mobile use a drawer or compact horizontally accessible nav, not a squeezed desktop sidebar. Tables support controlled horizontal scrolling or appropriate card adaptation, never whole-page overflow.

### 5.2 Page inventory

| Page | Main UI |
|---|---|
| Login | Compact branded panel, labeled fields, visible errors, password show/hide, loading; no default credentials. |
| Overview | Registration count, verified payment total, check-ins, pending verification, recent registrations. Separate team/individual counts if helpful; data from server, no fabricated metrics. |
| Participants | Search, filters category/status/delegation, paginated table, detail view including team members, clear empty state. |
| Payments | Filters all modes/history; manual queue with private proof viewer, compare amount/transaction, approve/reject with confirmation and required rejection reason. Midtrans status read-only except authorized reconciliation actions defined in spec. |
| Tickets | Issued/pending delivery status, permitted resend action, reference, ticket detail. |
| QR Scanner | Large camera area, scan state, permission prompt/fallback manual token entry, result panel with success/invalid/already-used/unpaid, next-scan control; separate benefit status where required. |
| Guest List | Search/invite records, authorized guest check-in, prevent duplicates. |
| Reports | Attendance/payment filters, counts, export actions; clear data definitions. |
| Event Settings | Authorized event/category/price/quota/deadline configuration; use role-based actions from PROJECT_SPEC. |
| Developer Payment Settings | See below; not visible or accessible to ordinary admin. |

Use shadcn/ui or equivalent accessible primitives: Dialog, AlertDialog, Sheet, Select, Table, Input, Button, Toast/Sonner and Skeleton. Don't blindly retain default SaaS styling. Confirmation required before payment approval/rejection or other consequential action. Show server-confirmed success; toast is supplementary to inline status.

### 5.3 Developer-only payment settings

Route `/admin/settings/payment`. Show current active method, merchant readiness, historical pending counts per method, and last change metadata. Two radio cards: `MANUAL` and `MIDTRANS`. Default is Manual while merchant is being verified. Disable Midtrans selection/activation if readiness is not satisfied; explanatory text and no exposure of credentials. On save, show a confirmation dialog with consequences for new vs existing registrations and the developer re-authentication field. Password masked, show/hide optional, rate-limit/error/expired states as specified; do not hardcode password or implement client-only guard. Backend validates developer role and password, then saves setting atomically. Only confirmed success updates the active mode indicator. Admin operational users cannot see or access this page; public sees only the method assigned to the registration. Existing registrations retain their method per PROJECT_SPEC.

## 6. Motion design — required deliverable

The previous prototype is the visual baseline, but motion must be noticeably richer. Implement Motion for React (`motion/react`) and CSS transitions, with shared components rather than per-page duplicated animation. Use motion to clarify navigation, hierarchy, feedback and progress, not to make the application slower. Static content should be server-rendered when practical.

| Interaction | Motion | Timing target |
|---|---|---|
| First hero entry | Eyebrow fade, each headline line reveal via clipped wrapper/translate, body and CTA stagger; court and racket enter on right with subtle offset/scale | 450–700ms, stagger 70–100ms |
| Artwork | Layered court/ball/racket movement, subtle scroll-linked translation (20–40px maximum); optional slight ball/racket rotation on entry only | Smooth; disable/reduce on mobile and reduced motion |
| Scroll reveal | Section heading then supporting content/card stagger, once when ~15–20% visible; no repeated hiding when scrolling back | 350–550ms, stagger 60–90ms |
| Athletic strip | Optional slow horizontal movement with pause; static when reduced motion or content fits | Long linear cycle, nonessential |
| Header/navigation | Elevation change, active link underline, drawer slide/fade; preserve focus | 180–250ms |
| Route entry | Fade plus 8–12px vertical offset; use Next.js loading boundaries; don't block navigation for exit animation | 180–300ms |
| CTA hover/tap | Arrow shifts 3–5px; button subtle elevation/brightness; pressed scale 0.97–0.99 | 120–180ms |
| Card hover/selection | Lift <=4px, border/selection indicator transition; no jump in surrounding layout | 160–250ms |
| FAQ | Expand/collapse with chevron rotation, keyboard accessible and visible immediately if reduced motion | 180–250ms |
| Form steps | Step content fade/slide, progress indicator interpolates; preserve state and validation | 200–300ms |
| Input / file upload | Focus ring, inline validation fade, upload progress only when real, no disruptive shake | 120–180ms |
| Loading / pending | Skeleton with fixed layout, subtle pulse; no fake progress or forced timers | Until actual request resolves |
| Payment / ticket | Verified success icon reveal, ticket scale from ~0.98 to 1 + fade; QR remains static | 250–400ms |
| Admin dialogs / counters | Dialog fade/scale, toast entry, actual changed counts interpolate; stable tables | 150–300ms |
| Scanner | Short border/result highlight + text/icon; never animate camera or QR; prevent repeat events | 120–200ms |

### 6.1 Shared primitives and implementation notes

Suggested components: `MotionProvider`, `Reveal`, `StaggerGroup`, `AnimatedButton`, `PageEnter`, `AnimatedStatus`, `AnimatedNumber`, `HeroArtwork`, `ScrollProgress` (optional). Implement only what is needed; follow installed dependency APIs.

- Use global `MotionConfig reducedMotion="user"`, `useReducedMotion()` and `prefers-reduced-motion` CSS for custom effects. With reduced motion, remove parallax, looping, transforms and smooth scroll; preserve content and instant feedback.
- Use transform and opacity, not frequent layout recalculation. No scroll hijacking, custom forced scrolling, giant blur layers, constant JS scroll rerenders, blanket `will-change`, flashing, or animated QR/camera.
- Suggested easing `cubic-bezier(0.22, 1, 0.36, 1)` for entry/reveal; ease-out for UI interactions. Timing values are design targets, not required to hold navigation.
- Progressive enhancement: content must be visible if JS fails, reduced motion is enabled, or observer is unsupported. Avoid SSR markup that permanently hides content before hydration. Avoid hydration mismatch. Preserve deep links, focus, and scroll behavior.
- Keep client animation boundaries small; prefer CSS for simple hover/focus/tap. Use lazy loading for camera and noncritical artwork if appropriate. Never delay a payment result, scan result, or form action just to finish an animation.
- Hover enhancement only for devices that support hover. Touch users get pressed feedback and the same functionality.

## 7. Responsive, accessibility and states

- Desktop: full split hero, two category cards, four steps, sidebar admin. Tablet: adjust grid as available. Mobile: single-column hero/form, artwork below CTA, stacked categories, accessible menu, no clipped text or controls.
- Maintain contrast WCAG AA, semantic landmarks, heading order, labels, accessible validation, focus-visible, keyboard access, skip link and dialog focus management. Announce async status via appropriate live region; don't rely on motion or color alone.
- All interactive components need default, hover (where available), focus, pressed, disabled, loading and error/success states as applicable. Distinguish empty data from loading/error. Buttons must perform real actions in the app; prototype-only behavior clearly confined to development.
- Ensure ticket is printable and scannable. Never overlay design shapes, animation, or text on QR quiet zone.
- Use responsive SVG/images, explicit dimensions, optimized assets and sensible font loading. Target LCP <=2.5s and CLS <=0.1 on documented test profile when feasible. Design for modest phones and VPS Nebula resources; don't add a separate animation/rendering backend.

## 8. Visual QA / acceptance criteria

Record actual results in root `IMPLEMENTATION_STATUS.md` and `TESTING_REPORT.md`; do not claim tests passed without execution.

- [ ] At 1440px hero visibly follows Option B: blue, huge PLAY/CONNECT/COMPETE, lime CTA, padel court/racket artwork, ticker and editorial section.
- [ ] 360/390/768/1024/1440px layouts have no clipping, unexpected horizontal overflow or overlapping controls; admin scanner usable on mobile.
- [ ] Hero entrance, scroll reveal, page entry, CTA click/hover, selection, form progress, loading, ticket reveal and scanner feedback are implemented and demonstrable.
- [ ] Reduced motion removes decorative motion without hiding content; keyboard, focus, contrast, labels and feedback work.
- [ ] Manual flow is clear from registration to upload, verification, rejection/reupload and e-ticket; Midtrans UI cannot falsely mark paid or appear selectable publicly.
- [ ] Developer payment settings correctly render role restrictions, readiness, re-auth and confirmed state. No secret value in UI bundle, committed files or logs.
- [ ] All images/illustrations and fonts are appropriately licensed or original, with no invented official details.
- [ ] Verify real app screenshots and keyboard/interaction paths; use test data only. Compare with composition and tokens specified here. If prototype files are not in workspace, do not claim pixel-perfect comparison against original screenshot.
- [ ] Lint, typecheck, relevant tests and production build run per AGENTS.md. Report performance measurements and limitations honestly.

## 9. Handoff and open design decisions

The prior prototype establishes the direction, not an immutable pixel-perfect layout. Motion timings, semantic status colors, About/final CTA layout, mobile menu and component organization are proposed implementation decisions. Official event branding, logo, sponsor/venue imagery, copy, final dates/prices/benefits, contact details and exact operational rules remain subject to Bidang 6 confirmation. Keep draft/placeholder states explicit until approved.

Deliver working responsive screens and reusable components. No extra design files are required in `docs/`; keep UML there and maintain implementation notes at repository root. Do not deploy or change the existing VPS, production database, or payment configuration as part of visual implementation.
