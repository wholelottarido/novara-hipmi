# PROJECT_SPEC — HIPMI Padel × Novara

**Dokumen instruksi implementasi untuk Codex**  
**Status:** MVP baru, infrastruktur VPS tersedia, aplikasi production belum dibangun.  
**Bahasa UI:** Indonesia, dengan headline olahraga dalam bahasa Inggris bila sesuai.  
**Prioritas:** alur registrasi dan pembayaran manual yang lengkap, aman, dapat diuji, serta visual sport/padel yang memiliki motion design berkualitas.

## 0. Instruksi kerja untuk Codex

Bertindak sebagai fullstack engineer sekaligus UI engineer. Implementasikan aplikasi sungguhan, bukan mockup HTML statis. Baca dokumen ini seluruhnya sebelum menulis kode. Inspeksi workspace dan file referensi terlebih dahulu; jangan menimpa pekerjaan yang sudah ada tanpa alasan. Gunakan monorepo `frontend/` Next.js dan `backend/` Express.js. Kerjakan secara bertahap, jalankan pengujian setiap fase, dan dokumentasikan hasil nyata di root `IMPLEMENTATION_STATUS.md` serta `HANDOFF.md`.

- Jangan membeli layanan, mengubah VPS, menghubungkan rekening, menggunakan kredensial production, menjalankan migrasi production, atau deploy tanpa persetujuan terpisah dari pengelola proyek.
- Gunakan database PostgreSQL lokal selama development. Jangan mengakses database VPS selama development.
- Jangan membuat dummy functionality yang seolah-olah sukses. Mock hanya di mode development yang diberi label jelas dan tidak tersedia pada production.
- Gunakan data fiktif saat testing. Jangan masukkan data peserta sungguhan ke seed, log, screenshot, atau repository.
- Jangan memasukkan password, API key, token, atau URL database berisi kredensial ke source code, dokumentasi yang di-commit, browser bundle, atau output log. Buat `.env.example` dengan placeholder.
- Dokumentasikan keputusan yang masih berupa asumsi. Jangan menganggap harga, lokasi, jumlah anggota tim, kuota, rekening, benefit, atau tanggal technical meeting sudah final.
- Prioritaskan implementasi MVP. Apabila ada kendala, laporkan secara spesifik dan lanjutkan pekerjaan independen yang tidak terblokir. Jangan mengklaim fitur selesai jika belum diuji.

### Referensi yang harus disertakan dalam workspace bila tersedia

| File | Kegunaan |
|---|---|
| `UML_Activity_Diagram_HIPMI_Novara.pdf` | Referensi swimlane Midtrans dan manual |

Cari file tersebut di workspace atau `docs/references/`. Jika belum tersedia, tetap implementasikan berdasarkan spesifikasi di bawah; catat bahwa perbandingan visual terhadap file asli belum dilakukan. Jangan menghapus aset referensi.

## 1. Konteks bisnis dan scope

Novara mengembangkan website registrasi event olahraga padel Bidang 6 HIPMI PT UNJ untuk anggota HIPMI PT Jakarta dan mahasiswa eksternal dengan kuota terbatas. Acara terdiri dari mini turnamen dan fun match/exhibition match. Target acara Jumat, 18 Desember 2026, masih tentatif; perubahan tanggal harus dapat diakomodasi.

| Parameter | Kebutuhan |
|---|---|
| Turnamen | Registrasi per tim, nama tim, email perwakilan, nama anggota, asal delegasi |
| Fun Match | Registrasi per individu, nama, email aktif, asal delegasi |
| Asal delegasi | HIPMI PT atau eksternal; identitas institusi dapat diisi |
| Harga turnamen | Estimasi Rp350.000–400.000/tim, belum final |
| Harga fun match | Estimasi Rp150.000/orang, belum final |
| QR kehadiran | 1 per tim turnamen, 1 per orang fun match |
| Distribusi QR | Otomatis setelah pembayaran terverifikasi; paling lambat H-3 sebelum technical meeting sesuai ketentuan panitia |
| Hari H | Panitia scan QR menggunakan HP, catat kehadiran, serahkan benefit |
| Guest list | Tamu undangan dapat check-in tanpa QR setelah identitas diverifikasi panitia |

**Perubahan keputusan terbaru:** Midtrans masih menjalani verifikasi merchant. Sediakan dua implementasi pembayaran dalam satu codebase, tetapi hanya satu metode aktif untuk pendaftaran baru pada satu waktu. Default MVP adalah **MANUAL**. Developer dapat mengubah metode aktif melalui pengaturan khusus di dashboard admin, tanpa redeploy, setelah integrasi Midtrans benar-benar siap. Peserta tidak memilih antara Midtrans dan manual. Opsi pembayaran ini bukan dua kategori event.

MVP tidak memerlukan akun peserta, aplikasi native, bracket pertandingan, live score, multi-event management penuh, atau microservices. Jangan menambah fitur tersebut tanpa kebutuhan baru. Sistem dapat menyimpan satu event aktif dengan model data yang memungkinkan pengembangan kelak.

## 2. Infrastruktur yang sudah tersedia (jangan beli ulang)

| Komponen | Kondisi |
|---|---|
| Provider | Jagoan Hosting, next-vm Nebula, Rp100.000/bulan |
| VPS | 2 core CPU, 2 GB RAM, storage nominal 40 GB |
| OS host | Ubuntu 24.04 LTS |
| Control panel | EasyPanel v2.41.2 saat diperiksa, Docker Swarm |
| EasyPanel project | `hipmi-padel` |
| Database service | `postgres`, PostgreSQL 18.7 saat diperiksa |
| Database production | `novara_hipmi` |
| Host internal | `hipmi-padel_postgres` |
| Port internal | `5432` |
| User database saat ini | `ridho` (akun provisioning; buat role aplikasi dengan hak minimum saat deployment) |
| Exposed Port | `0` (tidak dipublikasikan melalui EasyPanel) |
| Data directory | `/var/lib/postgresql/data` |
| Bind mount host | `/etc/easypanel/projects/hipmi-padel/postgres/data` |
| Backup | Provider Google Drive `backupnovara-hipmi` sudah ditambahkan; konfigurasi dilaporkan selesai oleh pemilik proyek |
| Domain | Belum ditentukan, ditunda |
| Akses panel | SSH tunnel dari Windows, `http://localhost:3000` |

Koneksi psql, versi server, database/user, dan bind mount telah diperiksa. Screenshot menunjukkan database belum memiliki tabel pada saat pengecekan. Jangan mengasumsikan password telah dirotasi, backup terjadwal benar-benar berjalan, restore telah diuji, firewall sudah benar, atau swap tersedia; semua itu merupakan checklist sebelum production. Kredensial PostgreSQL pernah terlihat pada screenshot; wajib rotasi sebelum penggunaan production. Token Google yang pernah terlihat juga harus dicabut/diotorisasi ulang bila belum ditangani. Gunakan password baru yang benar, bukan URL lama yang mungkin masih tercantum di panel.

Tidak diperlukan Supabase, Vercel, VPS tambahan, atau database managed berbayar untuk arsitektur ini. Resend atau SMTP yang disetujui penyelenggara adalah layanan email terpisah yang opsional sampai tahap production.

## 3. Tech stack dan setup development lokal

- Next.js App Router, TypeScript strict, React, npm dengan lockfile, Node.js 24 LTS (versi patch yang masih didukung).
- Tailwind CSS, shadcn/ui untuk primitive yang memang diperlukan; Lucide icons.
- Motion for React (`motion`, impor dari `motion/react`) untuk motion design. CSS transitions untuk feedback sederhana.
- PostgreSQL 18 lokal dan production; Prisma ORM v7 (pin major, gunakan adapter PostgreSQL dan `pg` sesuai dokumentasi versi yang dipilih). Jangan mencampur pola konfigurasi Prisma v6/v7/v8. Gunakan migrasi versi kontrol.
- Zod, React Hook Form, Auth.js atau mekanisme session server-side yang setara; password hash Argon2id/scrypt dengan parameter aman; `qrcode`, `html5-qrcode` atau scanner browser setara yang teruji.
- Midtrans Snap via server-side API; Resend/SMTP provider melalui interface; Vitest dan Playwright untuk tes.
- Jangan install semua library tanpa kebutuhan. Pilih versi stabil kompatibel, jalankan `npm ci` dan commit lockfile.

### 3.1 Setup awal

Apabila belum ada project, jalankan dari parent folder:

```bash
npx create-next-app@latest hipmi-padel --typescript --tailwind --eslint --app --src-dir --use-npm --import-alias "@/*"
```

Jika workspace sudah merupakan folder project kosong, gunakan `.` sebagai target agar tidak membuat nested folder. Gunakan port **3001** agar tidak bertabrakan dengan SSH tunnel EasyPanel port 3000. Sediakan script `dev` yang konsisten menggunakan 3001. Untuk production, gunakan port 3000 di dalam container (bukan di host Windows).

### 3.2 PostgreSQL lokal native dengan Laragon

Instruksi terbaru pemilik proyek menetapkan PostgreSQL 18 native melalui Laragon sebagai jalur development. Docker tidak digunakan untuk database lokal. Target tetap `127.0.0.1:5433`, database `hipmi_padel_dev`, role `hipmi_dev`, serta database disposable `hipmi_padel_test`. Ikuti `docs/LOCAL_DATABASE.md`.

Buat `.env` lokal yang diabaikan Git untuk Prisma CLI. Set password lokal acak, URL-encode password di connection URI bila diperlukan. Verifikasi target dengan panduan native Laragon, lalu jalankan:

```bash
npx prisma migrate dev --name init
npx prisma generate
npx prisma db seed
npm run dev
```

`prisma.config.ts` harus memuat env secara eksplisit dan menentukan seed script serta lokasi migrasi sesuai versi Prisma. Jangan pernah gunakan `migrate reset` pada production. Seed hanya boleh berjalan untuk database development yang tervalidasi.

### 3.3 Environment contract (contoh `.env.example`)

```dotenv
# LOCAL DEVELOPMENT ONLY — replace placeholders in ignored .env
DATABASE_URL=postgresql://hipmi_dev:REPLACE_LOCAL_DB_PASSWORD@127.0.0.1:5433/hipmi_padel_dev
LOCAL_DB_PASSWORD=REPLACE_LOCAL_DB_PASSWORD
APP_URL=http://localhost:3001
AUTH_SECRET=REPLACE_RANDOM_SECRET
# Initial seed only. After initialization, DB settings are authoritative.
INITIAL_PAYMENT_MODE=MANUAL
# Developer re-auth credential: supply privately; never hardcode.
DEVELOPER_SETTINGS_PASSWORD=REPLACE_PRIVATE_BOOTSTRAP_PASSWORD
# Development-only bootstrap users, no default password in code.
BOOTSTRAP_DEVELOPER_EMAIL=
BOOTSTRAP_DEVELOPER_PASSWORD=
BOOTSTRAP_ADMIN_EMAIL=
BOOTSTRAP_ADMIN_PASSWORD=
# Provider readiness, not the runtime payment-mode switch
MIDTRANS_ENABLED=false
MIDTRANS_ENV=sandbox
MIDTRANS_SERVER_KEY=
NEXT_PUBLIC_MIDTRANS_CLIENT_KEY=
EMAIL_PROVIDER=dev_outbox
RESEND_API_KEY=
EMAIL_FROM=
PRIVATE_UPLOAD_DIR=./.private-uploads
CRON_SECRET=
```

Ignore `.env`, `.env.*` except `.env.example`, `.private-uploads/`, secrets and generated build output. Server-only secrets must never be prefixed `NEXT_PUBLIC_`. Only the Midtrans client key is intentionally public. Validate required env on server; manual mode must boot without Midtrans keys. Production must reject development-only payment/email mocks; if email is not configured, block opening real registration or display operational failure without pretending email was sent.

## 4. Struktur aplikasi dan diagram ringkas

```mermaid
flowchart TD
  U[User Website] --> WEB[Next.js frontend]
  A[Admin Dashboard] --> WEB
  D[Developer Settings] --> WEB
  WEB --> API[Express.js REST API]
  API --> DB[(PostgreSQL)]
  API --> FS[Private proof storage]
  API --> MAIL[Email outbox and provider]
  API -->|Only when active| MT[Midtrans Snap]
  MT -->|Verified notification| API
```

```text
frontend/{src/app,src/components,src/features,src/lib/api,public/assets,tests}
backend/{src/modules,src/infrastructure,src/middleware,src/jobs,prisma,tests}
packages/contracts/src/
docs/UML_Activity_Diagram_HIPMI_Novara.pdf
{IMPLEMENTATION_PLAN,IMPLEMENTATION_STATUS,HANDOFF,API_DOCUMENTATION,TESTING_REPORT,DEPLOYMENT_GUIDE}.md
docs/LOCAL_DATABASE.md
package.json
package-lock.json
```

Route groups may be adapted; ensure URL structure and security boundaries stay intact. Use shared service layer for route handlers and server actions; do not duplicate business rules. Sensitive pages should not be cached publicly.

## 5. Design system — Option B (Urban Professional / Electric Blue & Lime)

Preserve the direction already selected by the client from the interactive prototype: oversized typography, electric-blue hero, lime accents, high contrast, asymmetrical sports composition, padel racket/court artwork, off-white editorial layout, dark competition card, and clean functional admin dashboard. Do not replace it with a generic SaaS gradient dashboard or static template. Motion is a priority requirement, not a nice-to-have.

### 5.1 Tokens and visual hierarchy

| Token | Value |
|---|---|
| Primary | `#233BC5` |
| Deep Blue | `#152889` |
| Accent Lime | `#D0F544` |
| Background | `#F5F6F2` |
| Ink | `#101828` |
| Muted | `#647084` |
| Border | `#DFE3E8` |
| Heading | Archivo Black or compatible bold display font |
| Body | DM Sans, fallback system sans-serif |
| Radius | 4–12px for sporty geometry; avoid excessive pill shapes |

Use locally hosted or properly licensed fonts/assets. Use a provisional text mark for HIPMI Padel Open until official assets are provided. Do not pass off provisional logos, event images, venue, or benefit as confirmed facts. Show estimated/demo price as such until final settings are confirmed.

### 5.2 Landing page sections

1. Header: brand, About, Categories, How to Join, FAQ, prominent Register CTA; accessible mobile nav. No public payment mode selector or developer controls.
2. Hero: electric blue canvas, huge headline such as `PLAY HARD. CONNECT MORE.`, lime CTA, padel court/racket composition, event date with tentative label when needed.
3. Athletic ticker/strip: lime, subtle movement, pause control for continuous motion (or static alternative).
4. About: event description and community/networking focus; no invented details.
5. Category cards: Mini Tournament and Fun Match, pricing, units, benefits only if configured, quota availability; distinct white/dark treatments and number motifs.
6. How to Join: registration → payment → QR ticket → check-in. Copy adapts to active payment mode (manual includes verification).
7. FAQ: payment, QR, guest list, cancellation policy only once supplied; support contact if configured.
8. Final CTA and footer: organizer attribution, privacy information, contact, developed by Novara.

Forms retain same visual language with readable text, clear validation, progress indicator and review step. Admin uses responsive sidebar, compact tables, filters, summary metrics and accessible dialogs. Scanner layout prioritizes camera area, status, and one-tap next scan.

### 5.3 Motion specification (mandatory)

Use Motion for React and reusable primitives (`MotionProvider`, `Reveal`, `StaggerGroup`, `AnimatedButton`, `PageEnter`, `AnimatedStatus`, `AnimatedNumber`). Avoid using a giant client component for the entire site; keep static/server-rendered content where possible. Motion should not delay actual navigation, payment, or QR scanning.

| Context | Required interaction | Target timing |
|---|---|---|
| First landing page entry | Hero eyebrow, headline lines, description and CTA reveal in sequence; artwork enters from slight offset/scale | 450–700 ms, stagger 70–100 ms |
| Scroll | Section reveal once as section enters viewport; card stagger; scroll progress indicator if useful | 350–550 ms, 60–90 ms stagger |
| Hero artwork | Subtle parallax (max ~20–40 px) using scroll motion values; no scroll hijacking | Smooth, reduced on mobile |
| Navigation | Header elevation on scroll, active section feedback; mobile menu slide/fade | 180–250 ms |
| Page transitions | Entrance fade and 8–12px translate; animate exit only where supported without blocking Next.js navigation; use route `loading.tsx` and skeleton | 180–300 ms |
| Buttons | Hover subtle elevation/arrow movement, tap scale ~0.97–0.99, loading spinner with disabled state | 120–180 ms |
| Cards | Hover lift up to 4px; active selection border/check animation | 160–250 ms |
| Form steps | Progress bar transition; step content slide/fade; preserve form values; accessible validation announcement | 200–300 ms |
| Inputs | Focus border/ring; inline validation fades, no disruptive shake | 120–180 ms |
| Checkout/status | Skeleton pending; state change animation; no fake progress timer | 180–250 ms |
| E-ticket | Reveal ticket and QR with subtle scale/fade after verified payment | 250–400 ms |
| Admin | Dialog enter/exit, toast, filter transitions, animated counters where values actually change | 150–300 ms |
| Scanner | Brief success/error indicator with text; suppress repeated scan events | 120–200 ms |

Implementation rules:
- Global `<MotionConfig reducedMotion="user">`; use `useReducedMotion`/CSS media query for parallax, looping, smooth scrolling and route transitions. Provide static equivalent. No flashing, motion-only feedback, forced scroll, or cursor-following effects that obscure controls.
- Prefer transform/opacity; avoid animating layout-heavy properties and enormous blur effects. No blanket `will-change`, excessive re-render per scroll tick, or animation of every text element.
- Preserve SSR content and keyboard accessibility; when JS fails or reduced motion is enabled, content must remain visible and navigable. Manage focus after route changes/dialogs; ensure screen reader announcements and 44px tap targets.
- No delays that prevent quick interaction. Do not animate QR pattern itself or scanner camera stream.
- Check desktop 1440px, tablet 768px, mobile 390px and 360px; no overflow. Target smooth interactions on mid-range phones, LCP ≤2.5s and CLS ≤0.1 under a documented test profile where feasible; report actual results, not assumed scores.

## 6. Workflow registrasi dan pembayaran

```mermaid
flowchart TD
  START([Mulai]) --> F[User memilih kategori dan isi formulir]
  F --> V{Data valid dan kuota tersedia?}
  V -->|Tidak| F
  V -->|Ya| R[Server membuat registrasi dan snapshot harga serta metode aktif]
  R --> M{Metode untuk registrasi ini}
  M -->|MANUAL| B[User transfer ke rekening resmi dan upload bukti]
  B --> C[Admin cocokkan bukti dengan mutasi rekening]
  C -->|Reject| B
  C -->|Approve| P[Server konfirmasi pembayaran atomik]
  M -->|MIDTRANS| S[Server buat Snap token dan user checkout]
  S --> N[Server terima notifikasi dan verifikasi status]
  N -->|Pending| N
  N -->|Gagal/expired| E[Retry jika masih memenuhi aturan]
  E --> S
  N -->|Lunas| P
  P --> T[Terbitkan satu tiket dan enqueue email]
  T --> Q[User terima QR]
  Q --> SC[Admin scan pada hari H]
  SC --> Z{Valid dan belum dipakai?}
  Z -->|Ya| AT[Catat check-in dan benefit sesuai aturan]
  Z -->|Tidak| ERR[Tolak/cek status tanpa duplikasi]
  AT --> END([Selesai])
```

Guest list berjalan melalui menu terpisah: admin mencari tamu undangan → verifikasi identitas → catat check-in satu kali → benefit sesuai aturan. Peserta tanpa QR bukan otomatis tamu undangan.

### 6.1 Aturan registrasi bersama

- Harga, status buka/tutup, deadline, kuota, kategori dan metode pembayaran dibaca di server. Jangan percaya nominal dari client. Simpan snapshot harga integer rupiah dan mode pada registrasi/payment attempt.
- Validasi email, nama, tipe delegasi, nama tim dan anggota. Jumlah anggota tim menjadi setting yang dapat dikonfirmasi; jangan mengasumsikan angka final. Gunakan data minimum yang diperlukan.
- Buat public reference acak dan status-access token berentropi tinggi; simpan hash token. Token status dapat ditukar menjadi cookie sesi terbatas, kemudian redirect ke URL bersih untuk mengurangi kebocoran. Jangan gunakan ID urut atau email sebagai autentikasi status/tiket.
- Reservasi kuota dengan transaksi database/locking dan expiry. Pending manual yang sudah mengirim bukti tetap memiliki reservasi selama waktu verifikasi sesuai kebijakan. Lepaskan reservasi yang kadaluarsa secara terkontrol; apabila pembayaran terlambat atau kuota sudah terisi, tandai `NEEDS_REVIEW`, jangan terbitkan tiket otomatis atau menambah kuota tanpa keputusan penyelenggara. Jangan membuat kebijakan refund final sendiri.
- Pendaftaran pending tetap dapat dilanjutkan melalui tautan status; cegah submit ganda dengan idempotency key atau unique constraint yang sesuai.
- Setelah paid, data inti (nominal, kategori, anggota, metode) tidak boleh berubah tanpa alur koreksi terotorisasi dan audit.

### 6.2 Plan B — Manual payment (default dan harus selesai lebih dahulu)

1. User melihat nominal final untuk registrasinya, instruksi rekening resmi panitia, deadline, dan tombol upload bukti. Jika rekening belum dikonfigurasi, jangan tampilkan rekening palsu atau buka pembayaran production.
2. Upload PNG/JPEG/PDF, maksimal 5 MB (asumsi default yang dapat diubah). Validasi ukuran, ekstensi, MIME dan magic bytes di server; nama file acak, simpan privat, tanpa eksekusi/render HTML. Hanya admin berwenang bisa membuka bukti via endpoint terautentikasi. Preview aman; download PDF bila perlu. Simpan versi upload untuk audit.
3. Status `PENDING_VERIFICATION`; admin melihat antrean, nominal, nama pengirim bila diperlukan, timestamp, bukti dan riwayat. Admin harus mencocokkan dengan mutasi rekening resmi; upload saja bukan bukti uang benar-benar masuk.
4. Admin `Approve` atau `Reject` dengan alasan wajib saat penolakan. Opsional referensi bank yang unik untuk mencegah satu transfer dipakai dua kali; jika referensi tidak tersedia, dokumentasikan pemeriksaan manual. Cegah race dua admin approve/approve-reject pada saat bersamaan.
5. Reject: notifikasi alasan aman, user dapat memperbaiki dan upload ulang jika deadline memungkinkan. Approved: gunakan fungsi `confirmPayment()` yang sama dengan Midtrans; buat QR dan email outbox tepat satu kali.
6. Admin tidak boleh approve pembayaran Midtrans dari endpoint manual. Kasus pembayaran konflik masuk antrean rekonsiliasi, bukan override diam-diam.

### 6.3 Plan A — Midtrans (disiapkan, nonaktif sampai merchant siap)

- Implement interface `PaymentProvider` dan adapter `ManualPaymentProvider` + `MidtransPaymentProvider`. Manual tidak bergantung pada Midtrans. Jangan menghalangi pengembangan karena verifikasi merchant belum selesai.
- Gunakan Midtrans Snap merchant checkout dari backend; bukan BI-SNAP API yang berbeda. Sandbox hanya untuk pengujian dengan akun/credential resmi yang sudah tersedia; jika belum ada, gunakan mock adapter eksplisit pada test/local. Production hanya setelah merchant sah aktif, pemilik rekening berwenang menyetujui, dan HTTPS callback publik tersedia.
- Generate `order_id` unik per attempt, simpan amount/currency/attempt ID, dapatkan token dari backend. Browser callback tidak boleh menandai PAID.
- Webhook: verifikasi `signature_key` sesuai dokumentasi Snap (SHA-512 atas order_id + status_code + gross_amount + Server Key; gunakan perbandingan aman), lalu rekonsiliasi dengan GET Status API Midtrans saat perlu. Verifikasi order, nominal, currency bila tersedia, dan status fraud untuk capture. Settlement atau capture yang diterima sesuai aturan resmi dapat menjadi PAID. Pending tetap pending; deny/cancel/expire ditangani tanpa tiket; refund atau chargeback masuk rekonsiliasi dan aturan invalidasi tiket yang disepakati. Jangan menurunkan status lunas karena notifikasi pending yang datang terlambat.
- Idempotent dan transactional: webhook duplicate, out-of-order, browser retry dan timeout tidak boleh membuat dua tiket, dua email logis atau kuota ganda. Simpan provider transaction ID unik; log tanpa token/kredensial atau PII yang tidak perlu.
- URL callback hanya diset saat deployment dengan domain/HTTPS final. Tidak perlu domain atau production key saat development. Jangan membuka database ke internet.

## 7. Pengaturan metode pembayaran khusus developer (wajib)

**Lokasi UI:** `Admin → Settings → Payment Method` (`/admin/settings/payment`). Ini adalah halaman developer-only di dalam dashboard admin, bukan fitur untuk peserta dan bukan pilihan admin operasional.

### 7.1 Hak akses dan password tambahan

| Aksi | USER | ADMIN/PANITIA | DEVELOPER |
|---|---|---|---|
| Registrasi/pembayaran | Ya | Tidak sebagai admin | Tidak sebagai developer |
| Pantau peserta dan pembayaran | Tidak | Ya sesuai role | Ya |
| Approve/reject manual | Tidak | Ya | Ya bila role operasional diberikan |
| Scan/check-in/guest list | Tidak | Ya | Ya bila diberi akses |
| Lihat menu developer payment settings | Tidak | Tidak | Ya |
| Ganti metode pembayaran aktif | Tidak | Tidak | Ya + re-auth password khusus |
| Atur kredensial Midtrans | Tidak | Tidak | Hanya melalui secret deployment oleh pengelola berwenang |

Implement role server-side `DEVELOPER` dan `ADMIN` (tambahan `SCANNER` bila memang diperlukan). Gunakan akun developer individual; jangan membuat role berdasarkan email dari client. Login admin biasa tidak cukup untuk mengubah mode.

Pengelola meminta password tambahan awal tertentu untuk akses konfigurasi. **Nilai aktual diberikan terpisah oleh pengelola melalui env privat atau password manager**, tidak ditulis di dokumen/spec repository, source code, fixture, seed hardcoded, atau frontend. Gunakan `DEVELOPER_SETTINGS_PASSWORD` sebagai bootstrap lokal, hash dengan salt dan algoritma yang aman lalu simpan hash di server/DB (bukan plaintext). Jangan mencetak nilainya. Hapus secret bootstrap setelah provisioning jika rancangan mendukung. Password pilihan pengelola bersifat sementara untuk development/demo; sebelum production wajib diganti dengan passphrase acak kuat. Jangan izinkan production menggunakan password sementara yang diketahui umum dalam proyek.

- Route settings dan API harus memvalidasi sesi DEVELOPER di server setiap request; menyembunyikan tombol bukan pengamanan.
- Tampilkan dialog re-auth password khusus (bukan prompt browser). Server validasi hash, rate limit per akun dan IP, catat kegagalan tanpa password; grant pendek (mis. 5 menit, scoped ke perubahan payment mode, sekali pakai saat menyimpan). CSRF/origin checks untuk perubahan state.
- Password salah, session expired, role admin biasa, direct API call, replay, dan brute force harus ditolak. Jangan sediakan endpoint yang dapat mengubah role sendiri. Provision developer via CLI/seed terkontrol, tanpa public signup admin.

### 7.2 UI pengaturan

Tampilkan current mode, status kesiapan merchant, dua radio card MANUAL/MIDTRANS, deskripsi konsekuensi, jumlah pending per mode, tombol Save Changes, dan konfirmasi password developer sebelum commit. `MIDTRANS` disabled jika belum siap (config server valid + readiness test + persetujuan pengelola). Tidak perlu tampilkan server key. Tampilkan waktu dan pelaku perubahan terakhir. Rekening manual diedit pada pengaturan yang dilindungi developer/otoritas yang disepakati, bukan oleh scanner.

Default mode = `MANUAL`. Simpan di singleton `PaymentSettings`/event settings dalam database, bukan localStorage, query string, public env, atau switch client. `INITIAL_PAYMENT_MODE` hanya digunakan saat pertama provisioning. Perubahan harus atomic, audit old/new mode, actor, timestamp, reason. Gunakan optimistic version untuk mencegah overwrite concurrent. Baca mode baru untuk pendaftaran baru setelah commit, tanpa restart.

### 7.3 Perubahan mode saat registrasi berlangsung

- Setiap registrasi menyimpan snapshot mode. Existing manual tetap dapat diverifikasi ketika mode global berubah menjadi Midtrans, dan webhook Midtrans tetap diproses meskipun mode global kembali manual.
- Jangan mengalihkan tagihan pending diam-diam. Default retry mengikuti metode awal jika masih tersedia. Jika provider gagal/ditutup, developer dapat membatalkan/menandai attempt lama dan melakukan rekonsiliasi resmi sebelum membuat attempt baru; tidak boleh ada dua attempt payable aktif atau pembayaran ganda yang diabaikan.
- Saat merchant belum siap, aktifkan MANUAL saja; UI public hanya menampilkan metode untuk registrasinya. Admin tetap punya filter semua mode historis. Aktivasi Midtrans tidak menonaktifkan pemantauan pembayaran manual lama.
- Kegagalan Midtrans tidak otomatis mengubah global mode atau menganggap pembayaran sukses. Developer membuat keputusan eksplisit setelah memeriksa kondisi.

## 8. QR, email, check-in dan laporan

- Generate token random minimal 128-bit dari CSPRNG. QR berisi opaque token atau URL berisi token tiket, tanpa nama/email/nominal. Simpan hash token untuk lookup; jika perlu cetak ulang QR, simpan token secara terenkripsi dengan key server terpisah atau gunakan strategi reissue yang mencabut token lama secara atomik. Jangan log token mentah. QR pembayaran dan QR kehadiran berbeda.
- Satu tiket valid per registrasi lunas (unique constraint). E-ticket menampilkan nama tim/individu, kategori, event, QR, reference, instruksi check-in, dan informasi benefit yang sudah disetujui. Sediakan unduh PNG/PDF atau print-friendly page. QR hanya muncul setelah paid.
- Pengiriman email menggunakan durable outbox setelah transaksi DB commit, retry dengan backoff, unique key per issuance/email type, status queued/sent/failed, resend admin dengan audit dan rate limit. Jangan melakukan network call email di dalam transaksi DB. Pada local gunakan dev outbox/mock sink, tidak kirim ke peserta asli. Pada production gunakan verified sender, SPF/DKIM/DMARC sesuai provider; apabila domain ditunda, jangan menganggap email production sudah siap.
- Deadline QR H-3 technical meeting: event settings simpan tanggal technical meeting dan deadline; tampilkan peringatan admin untuk tiket belum terkirim; kirim otomatis segera setelah paid, jangan menunggu H-3. Kebijakan late payment perlu dikonfirmasi.
- Scanner admin via HTTPS (localhost diizinkan browser untuk dev), izin kamera hanya saat diperlukan, hentikan stream saat pindah halaman. Fallback input kode tiket bagi panitia; verifikasi ke backend, bukan client. Scan ulang harus mengembalikan `ALREADY_CHECKED_IN` beserta waktu tanpa menulis attendance baru. Invalid/unpaid/revoked ditolak. Transaction + unique constraint mencegah dua HP check-in bersamaan.
- Satu QR turnamen berarti check-in level tim untuk MVP. Jangan mengklaim kehadiran setiap anggota jika aturan belum ada. Mekanisme anggota datang terpisah dan benefit per anggota harus dikonfirmasi. Jika diperlukan nanti buat member-attendance terpisah, bukan mengubah QR per orang diam-diam.
- Benefit redemption dicatat terpisah dari attendance agar penyerahan dapat diaudit dan tidak berulang. Default satu catatan per registration/benefit, jumlah sesuai kebijakan kategori. Guest list menggunakan check-in manual terautentikasi dan unique constraint.
- Dashboard menampilkan total registrasi per kategori, paid revenue terverifikasi (bukan semua tagihan), pending verifikasi, sisa kuota, tiket issued/failed, kehadiran dan benefit. Filter/search/pagination, export CSV UTF-8, cegah formula injection (`=`, `+`, `-`, `@` dll) dan batasi PII sesuai kebutuhan.

## 9. Model database dan ERD target

Gunakan UUID/CUID sebagai primary key, timestamps UTC (timestamptz), display Asia/Jakarta, integer IDR (tanpa floating point), foreign keys, index, status enum. Gunakan migrasi SQL tambahan untuk constraint/partial index yang tidak dapat diekspresikan ORM. Model akhir harus konsisten dengan Prisma schema dan diuji di PostgreSQL lokal.

| Model | Field/aturan minimum |
|---|---|
| AdminUser | id, email unique, passwordHash, role, isActive, timestamps |
| Event | id, slug, title, status, eventDate, venue nullable, registrationOpen/Close, technicalMeetingAt nullable, timezone, published info |
| Category | id, eventId, type TOURNAMENT/FUN_MATCH, priceIdr, quota, teamSize nullable, active, unique(eventId,type) |
| PaymentSettings | eventId unique, activeMode, readinessFlag, manualBankConfig, version, updatedBy, updatedAt; no raw API keys |
| DeveloperCredential | scoped admin/developer id atau singleton sesuai rancangan, passwordHash, rotatedAt; not public |
| Registration | id, publicRef unique, eventId, categoryId, modeSnapshot, priceSnapshot, contactName, email, delegationType, institution, teamName nullable, status, reservationExpiresAt, tokenHash, timestamps |
| TeamMember | id, registrationId, name, optional approved fields |
| PaymentAttempt | id, registrationId, provider, amountIdr, currency, status, providerOrderId unique nullable, providerTransactionId unique nullable, expiry, confirmedAt, review metadata |
| PaymentProof | id, paymentAttemptId, privateStorageKey, mime, size, uploadedAt, review decision/reason, reviewedBy, reviewedAt, optional unique verified bank reference |
| Ticket | id, registrationId unique, tokenHash unique, encrypted token or reissue metadata, status, issuedAt, revokedAt nullable |
| Attendance | id, ticketId unique, checkedInAt, checkedInBy |
| Guest | id, eventId, name, delegation/info minimal, unique invitation reference |
| GuestAttendance | id, guestId unique, checkedInBy, checkedInAt |
| BenefitRedemption | id, registrationId, benefitKey, quantity, redeemedBy, redeemedAt; unique registrationId+benefitKey |
| EmailOutbox | id, registrationId, kind, unique idempotencyKey, status, attempts, nextAttemptAt, sentAt, sanitized lastError |
| WebhookEvent | id, provider, dedupeKey unique, processedAt, sanitized status metadata |
| AuditLog | id, actorId nullable, eventType, entityType/id, redacted old/new values, reason, createdAt |

Payment statuses: `PENDING_PAYMENT`, `PENDING_VERIFICATION`, `PAID`, `REJECTED`, `FAILED`, `EXPIRED`, `CANCELLED`, `NEEDS_REVIEW`, `REFUNDED` as appropriate. Registration status separate: `PENDING`, `CONFIRMED`, `EXPIRED`, `CANCELLED`, `NEEDS_REVIEW`. Ticket status separate: `ISSUED`, `REVOKED`; attendance and email separate records. Do not collapse payment/attendance/email into one mutable status. State machine and allowed transitions must be enforced server-side.

```mermaid
erDiagram
  EVENT ||--o{ CATEGORY : has
  EVENT ||--|| PAYMENT_SETTINGS : configures
  CATEGORY ||--o{ REGISTRATION : receives
  REGISTRATION ||--o{ TEAM_MEMBER : includes
  REGISTRATION ||--o{ PAYMENT_ATTEMPT : pays
  PAYMENT_ATTEMPT ||--o{ PAYMENT_PROOF : evidence
  REGISTRATION ||--o| TICKET : receives
  TICKET ||--o| ATTENDANCE : checks_in
  REGISTRATION ||--o{ BENEFIT_REDEMPTION : receives
  REGISTRATION ||--o{ EMAIL_OUTBOX : notifies
  EVENT ||--o{ GUEST : invites
  GUEST ||--o| GUEST_ATTENDANCE : checks_in
  ADMIN_USER ||--o{ AUDIT_LOG : records
```

## 10. API contract (baseline)

Use Zod input validation, typed responses, proper HTTP status, no raw DB errors. `401` unauthenticated, `403` forbidden, `409` conflicts, `422` invalid inputs, `429` rate limit. Server actions acceptable if equivalent auth, validation and tests exist.

| Method / route | Access | Purpose |
|---|---|---|
| GET `/api/event` | Public | Published event, categories and availability only |
| POST `/api/registrations` | Public, rate limited | Create registration + reservation + snapshot |
| GET `/api/registrations/:ref` | Scoped token/session | Own registration status, no other records |
| POST `/api/registrations/:ref/payment-proof` | Scoped token/session | Upload manual proof |
| POST `/api/registrations/:ref/checkout` | Scoped token/session | Create/reuse Snap attempt if applicable |
| POST `/api/webhooks/midtrans` | Verified provider signature | Reconcile gateway notifications |
| GET `/api/registrations/:ref/ticket` | Scoped token/session | Own paid ticket |
| GET `/api/admin/participants` | Admin | Filtered paginated registrations |
| GET `/api/admin/payments` | Admin | Payment queue and history |
| GET `/api/admin/proofs/:id` | Authorized admin | Private evidence download |
| POST `/api/admin/payments/:id/approve` | Authorized admin | Manual verification only |
| POST `/api/admin/payments/:id/reject` | Authorized admin | Reject with reason |
| POST `/api/admin/tickets/:id/resend` | Authorized admin | Retry/resend email |
| POST `/api/admin/check-in` | Authorized scanner/admin | Atomic ticket validation and attendance |
| POST `/api/admin/benefits/redeem` | Authorized admin | Benefit redemption |
| GET/POST `/api/admin/guests` | Authorized admin | Guest list |
| POST `/api/admin/guests/:id/check-in` | Authorized admin | Guest check-in |
| GET `/api/admin/reports/export` | Authorized admin | CSV export |
| GET `/api/admin/settings/payment` | Developer | Read safe settings |
| POST `/api/admin/settings/payment/reauth` | Developer | Verify second password, issue scoped grant |
| PATCH `/api/admin/settings/payment` | Developer + valid grant | Atomic mode change, audit |
| GET `/api/health` | Public minimal | App health, no secret/internal info |

Server-only job trigger for email retry and reservation expiry via authenticated internal scheduler or dedicated worker; never expose unprotected cron endpoint. On small VPS prefer one lightweight bounded worker/job runner rather than multiple heavyweight services. Avoid fire-and-forget background promises in request handlers; persist jobs first. Implement graceful retry and recovery on restarts.

## 11. Security, privacy and operational requirements

- RBAC and authorization on every server endpoint and query, not just layout middleware. Secure HttpOnly cookies, SameSite, HTTPS Secure in production, CSRF/origin protections, sensible session expiry, logout, rate limiting. Avoid storing auth tokens in localStorage.
- Use parameterized ORM queries, sanitize output, restrict file upload access, avoid exposing PII in logs/URLs, no public admin default credentials. Add security headers, CSP configured for required Midtrans domains only when active, Referrer-Policy no-referrer on token pages, and no-store for private data.
- Create least-privilege runtime DB role separate from migration/admin role. Production env contains runtime DATABASE_URL only; migration credentials supplied to authorized release job. DB port remains unexposed.
- Restrict EasyPanel admin port externally via provider firewall/host rules compatible with Docker Swarm; SSH tunnel for management. Do not change rules blindly or lock out existing SSH. Verify access from outside and do not assume UFW alone blocks published Docker ports.
- Store proof files on persistent private volume; include separate backup policy for files (DB backup alone does not include proof uploads). Backups and Google Drive folder accessible only to authorized project staff. Define retention/deletion with organizer; do not retain evidence indefinitely by default. Test restore on separate database, never overwrite production during test.
- Merchant account, bank reconciliation, refunds, privacy policy, consent text, and real transactions must be handled/approved by the authorized event organizer. No bypass of merchant verification. No actual payment in automated tests.

## 12. Deployment plan — existing EasyPanel VPS (later, not this task)

> **Superseded 2026-12-06 (owner decision):** no Dockerfile, Docker Compose, container registry or GitHub Actions image builds. Services build with the EasyPanel built-in Railpack builder from the repository root using npm workspaces (`DEPLOYMENT_GUIDE.md`). Items below that mention Dockerfiles, prebuilt images or standalone multi-stage builds no longer apply; the remaining security, database, storage and migration rules still apply.

1. Private GitHub repo; commit app, migrations, separate production frontend/backend Dockerfiles, native local database guide, root documentation and `.env.example`, not secrets. Build/test locally/CI. Because VPS RAM is 2 GB, prefer prebuilt image via CI/container registry (linux/amd64) to avoid resource-heavy builds on VPS. No extra infrastructure purchase is required if current capacity meets tests.
2. Next.js standalone output, multi-stage Docker build on Node 24, non-root runtime, install only production dependencies/assets, listen on `0.0.0.0:3000`. Ensure Prisma generated runtime and required files are included. Provide health check and graceful shutdown.
3. EasyPanel existing `hipmi-padel` project → add `web` App service (do not recreate postgres). Use internal network with existing `hipmi-padel_postgres:5432`. Use runtime role provisioned at deployment, DB `novara_hipmi`; production URL stored only in EasyPanel secret env. Never paste actual credentials in spec or README.
4. Add persistent mount for private files (e.g. `/app/storage/private`), ensure non-root runtime can write. Do not store uploads in Next.js `public/` or container ephemeral layer.
5. Apply reviewed migrations using Prisma v7 `prisma migrate deploy` in a one-off controlled release step with migration role; backup first, no reset, no dev seeds. Verify migration result. Separate app boot from schema-changing commands. Define rollback plan including forward fix/restore if necessary.
6. Configure app domain/HTTPS after domain chosen; temporary EasyPanel URL only if safe and appropriate for demo. Real QR camera, public Midtrans webhook, and secure cookies require tested HTTPS. Configure email sender and callback URL once authorized. Keep manual mode until all Midtrans prerequisites are met.
7. Check health, memory/swap, disk, server timezone/backup scheduler timezone, DB exposure, firewall, backup retention and restore. Existing RAM usage around 48% before app in dashboard screenshot; not a load test. Keep connection pool small (start around 5, tune via load tests) and verify under expected concurrency. Avoid claiming 2 GB enough for production without measuring.
8. Production launch gated on organizer-approved pricing, quota, venue, schedule, bank/merchant, privacy terms, admin accounts, credential rotation, email delivery, backup restore, check-in rules and end-to-end tests. Confirm fallback check-in procedure for internet outage.

## 13. Development milestones and deliverables

| Phase | Deliverable / exit gate |
|---|---|
| 1 — Foundation | Next.js runs on 3001; local Postgres; migration, seed, auth/RBAC; README setup reproducible |
| 2 — Visual UI | Option B landing, mobile navigation, components and motion primitives; screenshots and accessibility check |
| 3 — Registration | Category/form/review/status, DB persistence, atomic quota/reservation; invalid input and duplicate tests |
| 4 — Manual Payment | Instructions, private upload, admin review/approve/reject, resubmission, audit; no Midtrans required |
| 5 — Ticketing | Unique QR, outbox/retry, status page, resend; local email sink, no real mail |
| 6 — Admin & Attendance | Overview, participants, payment filters, guest list, scanner, benefit and CSV; repeat scan tests |
| 7 — Developer Settings & Midtrans adapter | Developer role, extra password, mode changes, mode snapshot, readiness guard, mocked integration/sandbox only if authorized |
| 8 — QA & Handover | Unit/integration/e2e, responsive screenshots, reduced motion, security checks, Dockerfile, deployment docs |

Phases 1–6 must not depend on merchant verification. Implement developer settings schema/role early, and full UI + adapter when appropriate. Do not wait for domain to begin.

### 13.1 Acceptance tests (must run or mark explicitly untested)

- [ ] Fresh local clone setup works, DB local only, no port 3000 conflict, migrations reproducible.
- [ ] Register turnamen and fun match; correct price from DB, server validation, unique reference, quotas enforced even on concurrent final-slot requests.
- [ ] Manual mode is default; participant cannot change mode or see developer switch. Payment proof private, wrong/oversized file rejected; unauthorized access denied.
- [ ] Admin reject with reason, user reupload, admin approve; duplicate approval cannot create duplicate ticket or logical email.
- [ ] Ticket issued only after verified payment, QR decodes, correct per-team/per-person rule, status page cannot access other registration.
- [ ] Admin scan success, duplicate scan rejected, invalid/unpaid ticket rejected, guest without QR verified only via guest list, benefit duplicate prevented; concurrent scan test.
- [ ] Admin ordinary role cannot view/change developer settings even via direct API. Developer wrong password rejected/rate limited, correct password grants scoped short reauth, audit records change, no plaintext secret in repo/bundle/logs.
- [ ] Midtrans disabled/unready cannot be activated; manual remains usable. With mock/test readiness, switch mode and verify new registrations use new method; existing manual pending still verifiable and existing gateway notifications still handled. No gateway transaction during manual checkout.
- [ ] Webhook invalid signature, mismatched amount, duplicate/out-of-order, pending and expired states tested using fake/sandbox events; browser callback cannot mark paid. Refund/late payment routed to review as required.
- [ ] Email failure does not undo payment; outbox retries, resend auditable, no real email in local. CSV data and formula injection checked.
- [ ] Motion exists on first entry, scroll, route entry, CTA tap/hover, registration steps, loading and result states; no hidden content with reduced motion, keyboard navigation works; mobile 360/390 and tablet/desktop screenshots recorded.
- [ ] `npm run lint`, typecheck, unit/integration/e2e and production build pass. Document actual commands/output and any skipped tests. No fabricated success.
- [ ] Deployment guide uses existing VPS/DB and not exposed port; no automatic deployment. Backup restore/security/real provider tests remain launch gates until confirmed.

## 14. Open decisions — confirm with Bidang 6 before publication

1. Official event name, logo, poster, date, venue, schedule, support contact, privacy text.
2. Final prices, quotas, number of team members, additional registration fields, registration/payment deadlines, technical meeting date and H-3 cutoff.
3. Benefit type/quantity, team members arriving separately, guest list and refund/cancellation policy.
4. Official bank details and authorized staff, merchant verification result, email sender/domain and paid-service permissions.
5. VPS credential rotation, Google token revocation if needed, backup success and restore, firewall, swap, storage for proofs and capacity testing.

Until confirmed, use obvious placeholders or demo seed values, never present them as official. Use draft/published event state to prevent accidental real registration.

## 15. Official implementation references

- Midtrans Snap integration: https://docs.midtrans.com/docs/snap-snap-integration-guide
- Midtrans webhook verification: https://docs.midtrans.com/docs/https-notification-webhooks
- Midtrans notification handling: https://docs.midtrans.com/reference/best-practices-to-handle-notification
- Motion scroll: https://motion.dev/docs/react-use-scroll
- Motion accessibility: https://motion.dev/docs/react-accessibility
- Prisma v7 deployment: https://docs.prisma.io/docs/orm/v7/prisma-client/deployment/deploy-database-changes-with-prisma-migrate
- Prisma CLI migration: https://docs.prisma.io/docs/cli/migrate
- Next.js: https://nextjs.org/docs
- PostgreSQL official Docker image: https://hub.docker.com/_/postgres
- EasyPanel: https://easypanel.io/docs

## 16. Codex — start execution

Start by inspecting the project directory and the references. Then implement Phase 1 with local database only, followed by the remaining milestones. Do not stop at explaining commands or returning a proposal: create the necessary files, run checks where environment allows, and maintain root `IMPLEMENTATION_STATUS.md` plus `HANDOFF.md` after every meaningful subtask. Make a clear distinction between implemented, tested, blocked, and not started. If Node/Docker or provider credentials are unavailable, explain the exact blocker and continue independent work. Never use production VPS credentials or the requested temporary developer password as a hardcoded value.
