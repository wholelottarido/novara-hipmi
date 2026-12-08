# PostgreSQL 18 Lokal via Laragon

Jalur development aktif menggunakan PostgreSQL 18 native di Laragon, bukan Docker.

## Status terpasang (2026-12-06, Claude Code atas permintaan owner)

- Binary: PostgreSQL **18.7** resmi EDB (`postgresql-18.7-3-windows-x64-binaries.zip`, SHA-256 cocok dengan file `.sha256` resmi) di `C:\laragon\bin\postgresql\postgresql-18.7` (tanpa pgAdmin/StackBuilder).
- Cluster data: `C:\laragon\data\postgresql-18`, `listen_addresses = '127.0.0.1'`, `port = 5433`, semua `pg_hba` memakai `scram-sha-256`, encoding UTF8, locale C.
- Log server: `C:\laragon\data\postgresql-18.log`.
- Rahasia lokal (di luar repo, jangan di-commit/bagikan): `C:\laragon\data\postgresql-18-secrets\` berisi `postgres-superuser.pw`, `hipmi_dev.pw`, dan `admin-local.pw` (password akun admin lokal `admin@hipmi-padel.local`).
- Role `hipmi_dev` (LOGIN, CREATEDB untuk shadow database Prisma lokal; bukan superuser). Database `hipmi_padel_dev` dan `hipmi_padel_test` dimiliki `hipmi_dev`; CONNECT dicabut dari PUBLIC.
- `backend/.env` dibuat dari `.env.example` dengan URL lokal, `SESSION_SECRET` dan `TICKET_ENCRYPTION_KEY` acak (diabaikan Git).

### Start/stop setelah reboot

Cluster ini tidak otomatis dikelola menu Laragon (Laragon default memakai port 5432). Jalankan manual:

```powershell
& "C:\laragon\bin\postgresql\postgresql-18.7\bin\pg_ctl.exe" -D "C:\laragon\data\postgresql-18" -l "C:\laragon\data\postgresql-18.log" start
& "C:\laragon\bin\postgresql\postgresql-18.7\bin\pg_ctl.exe" -D "C:\laragon\data\postgresql-18" stop
& "C:\laragon\bin\postgresql\postgresql-18.7\bin\pg_isready.exe" -h 127.0.0.1 -p 5433
```

Jika memakai tombol PostgreSQL di Laragon, pastikan Laragon diarahkan ke data dir dan port 5433 di atas; jangan membuat cluster kedua.

### Akun admin lokal

`npm run admin:create -w backend` dengan env `ADMIN_EMAIL`, `ADMIN_ROLE` (`ADMIN`/`DEVELOPER`/`SCANNER`) dan `ADMIN_PASSWORD` (min. 4 karakter, keputusan owner 2026-12-06). Akun yang sudah ada hanya diubah bila `ADMIN_RESET_PASSWORD=1` (semua sesi aktif ikut dicabut).

- `ADMIN_DEVELOPER_PASSWORD` (khusus `ADMIN_ROLE=DEVELOPER`, wajib berbeda dari `ADMIN_PASSWORD`) disimpan sebagai hash di `DeveloperCredential`: login dengan password ini membuka sesi DEVELOPER (menu Metode pembayaran); password biasa membuka sesi ADMIN.
- Batas minimum password CLI 4 karakter (keputusan owner 2026-12-06: tidak ada akun admin lain yang akan ditambahkan). CLI tetap hanya menulis ke database lokal (localhost:5433); provisioning akun production butuh keputusan terpisah.
- Akun lokal Laragon per 2026-12-06: `admin@hipmi-padel.local` (ADMIN) dan `admin@dev.com` (DEVELOPER dengan password biasa + password developer). Akun ini **tidak ada** di VPS dev. Untuk memakainya, arahkan `DATABASE_URL` aktif ke Laragon. Nilai password tidak dicatat di repository.

## Database development VPS via SSH tunnel (aktif sejak 2026-12-06)

Owner menyediakan database development di PostgreSQL 18.7 EasyPanel (VPS) dan mengaksesnya dari laptop lewat SSH tunnel.

| Item | Nilai |
|---|---|
| Database development VPS | `novara_hipmi_dev` (user `novara_dev`) |
| Akses dari laptop | SSH tunnel ke `127.0.0.1:15432` (tunnel dibuka owner; jangan expose port PostgreSQL) |
| Database production | `novara_hipmi` — **tidak boleh dipakai** untuk development/test; diblokir otomatis |
| Database test | tetap lokal Laragon `hipmi_padel_test` (127.0.0.1:5433), disposable |
| Status | 2 migration ter-apply (`init`, `admin_session_role`), 22 tabel, seed demo DRAFT terpasang |

`backend/.env` (privat, tidak di Git): `DATABASE_URL` → VPS dev lewat tunnel, `TEST_DATABASE_URL` → Laragon test.
Catatan: file saat ini memuat **dua** baris `DATABASE_URL` (Laragon lama dan VPS); dotenv memakai baris terakhir (VPS).
Sebaiknya beri tanda `#` pada baris lama agar tidak membingungkan.

### Allowlist target database (`backend/src/infrastructure/database-target.ts`)

Dipakai oleh `prisma.config.ts` (semua perintah Prisma CLI), seed, `admin:create`, `smoke:auth`, server dev, dan integration test.

| Target | Tujuan | Host:port / DB | Perintah destruktif |
|---|---|---|---|
| `local-dev` | development | 127.0.0.1:5433 / `hipmi_padel_dev` | diizinkan (disposable) |
| `vps-dev-tunnel` | development | `novara_dev`@127.0.0.1:15432 / `novara_hipmi_dev` | **ditolak** |
| `local-test` | test | 127.0.0.1:5433 / `hipmi_padel_test` | diizinkan (disposable) |

- `novara_hipmi` (production) ditolak untuk semua tujuan, termasuk lewat tunnel. Satu-satunya pengecualian adalah langkah rilis
  terkontrol `prisma migrate deploy|status` dengan `HIPMI_ALLOW_PRODUCTION_DB=1` setelah izin owner terpisah.
- Host selain loopback ditolak (akses VPS hanya via tunnel).
- Perintah destruktif = `prisma migrate dev`, `migrate reset`, `db push`, `db execute`: hanya untuk database lokal disposable.
- Integration test hanya berjalan pada `local-test`.

### Perintah untuk database development VPS

```powershell
npm run db:status -w backend     # prisma migrate status (baca saja)
npm run db:deploy -w backend     # terapkan migration baru (tanpa reset)
npm run db:seed -w backend       # seed demo idempoten (DRAFT, harga/kuota 0, MANUAL)
npm run db:generate -w backend   # generate Prisma Client (offline)
npm run smoke:auth -w backend    # uji auth end-to-end terhadap backend yang berjalan (akun sementara, dibersihkan)
```

Jangan menjalankan `npm run db:migrate -w backend` (`migrate dev`) ke VPS; guard akan menolaknya. Buat migration baru di
Laragon lokal, lalu terapkan ke VPS dengan `db:deploy`.

### Kepatuhan AGENT_ACCESS.md (2026-12-06)

- Semua skrip tulis (`db:seed`, `admin:create`, `smoke:auth`) menjalankan preflight `SELECT current_database(), current_user`
  lewat koneksi yang sama dan berhenti bila tidak sama dengan allowlist.
- Password akun minimal **4 karakter** di semua target dev (keputusan owner 2026-12-06, meng-override AGENT_ACCESS).

- `smoke:auth` membuat lalu menghapus akun sementara: ke VPS dev **butuh persetujuan owner per eksekusi**; ke Laragon lokal bebas.
- Bila tunnel tertutup, backend mengembalikan `503 DATABASE_UNAVAILABLE` (bukan 500).

### Akun admin/developer development (password privat owner)

Jalankan di terminal interaktif; password diketik tersembunyi dan diminta dua kali (tidak tampil, tidak tersimpan di history):

```powershell
$env:ADMIN_EMAIL="email-admin-anda"; $env:ADMIN_ROLE="ADMIN"; npm run admin:create -w backend
$env:ADMIN_EMAIL="email-developer-anda"; $env:ADMIN_ROLE="DEVELOPER"; npm run admin:create -w backend
Remove-Item Env:ADMIN_EMAIL, Env:ADMIN_ROLE
```

Akun DEVELOPER meminta "Password akun" (membuka sesi ADMIN) lalu "Password developer" (membuka sesi DEVELOPER + menu
Metode pembayaran); keduanya wajib berbeda. Per 2026-12-06 database VPS dev belum berisi akun admin (owner yang membuatnya).

## Target yang wajib dipertahankan

- Host: `127.0.0.1`.
- Port: `5433` agar tidak bertabrakan dengan tunnel EasyPanel pada port 3000 atau instalasi PostgreSQL lain.
- Development database: `hipmi_padel_dev`.
- Disposable test database: `hipmi_padel_test`.
- Runtime role lokal: `hipmi_dev`.
- Versi server: PostgreSQL 18.x.

## Provisioning native

1. Tambahkan binary PostgreSQL 18 x64 resmi ke Laragon melalui mekanisme instalasi/Quick Add yang disetujui pemilik workstation. Jangan memakai paket PostgreSQL 14 lama dari `C:\laragon\usr\packages.conf`.
2. Konfigurasikan cluster data lokal Laragon pada port 5433 dan hanya dengarkan loopback.
3. Buat role lokal `hipmi_dev` dengan password development acak yang tidak dipakai di production.
4. Buat `hipmi_padel_dev` dan `hipmi_padel_test`, keduanya dimiliki `hipmi_dev`.
5. Salin `backend/.env.example` menjadi `backend/.env`, lalu ganti placeholder lokal. File tersebut diabaikan Git.
6. Verifikasi target sebelum migrasi:

```powershell
pg_isready -h 127.0.0.1 -p 5433
psql -h 127.0.0.1 -p 5433 -U hipmi_dev -d hipmi_padel_dev -c "select current_database(), current_user, version();"
```

Output harus menunjukkan database development, role lokal, dan PostgreSQL 18. Jangan lanjut bila hostname, port, database, atau role berbeda.

## Migration dan seed

Setelah verifikasi target:

```powershell
npm run db:generate -w backend
npm run db:migrate -w backend
npm run db:seed -w backend
```

Seed memiliki guard tambahan yang menolak target selain localhost port 5433. Jangan melemahkan guard tersebut dan jangan menggunakan connection string production.

## Test isolation

Integration test harus memakai `TEST_DATABASE_URL` dan membersihkan hanya database `hipmi_padel_test`. Jangan menjalankan reset atau destructive seed pada development database tanpa pemeriksaan target, dan jangan pernah menjalankannya pada production.
