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

`npm run admin:create -w backend` dengan env `ADMIN_EMAIL`, `ADMIN_ROLE` (`ADMIN`/`DEVELOPER`/`SCANNER`) dan `ADMIN_PASSWORD` (min. 12 karakter). Akun yang sudah ada hanya diubah bila `ADMIN_RESET_PASSWORD=1` (semua sesi aktif ikut dicabut).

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
