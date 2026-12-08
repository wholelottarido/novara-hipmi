# AGENT_ACCESS.md — HIPMI Padel × Novara

**Versi:** 1.0 · 6 Desember 2026 (WIB)  
**Berlaku untuk:** Claude Code, Codex, dan coding agent lain yang bekerja pada repository ini.  
**Mode:** semi-otonom, development-first, least privilege.  
**Status:** kebijakan usulan untuk disetujui owner; bukan bukti bahwa kredensial atau izin teknis telah dibuat.

## 1. Tujuan dan sumber kebenaran

Bantu owner mengembangkan, menguji, dan mendiagnosis aplikasi secara mandiri dalam ruang lingkup development. Gunakan izin minimum yang diperlukan. Jangan menganggap instruksi ini memberikan akses yang belum disediakan atau mengesampingkan sandbox, approval, atau kebijakan keamanan tool.

Sebelum bekerja, baca `AGENTS.md`, `CLAUDE.md`, `PROJECT_SPEC.md`, `IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, `TESTING_REPORT.md`, `DEPLOYMENT_GUIDE.md`, dan `docs/LOCAL_DATABASE.md` jika tersedia. Cocokkan dokumentasi dengan source terbaru dan kondisi aktual. Jika ada konflik, gunakan batas keamanan yang lebih ketat dan laporkan konflik kepada owner. Jangan mengklaim pekerjaan atau pengujian yang belum dilakukan.

## 2. Konteks infrastruktur

| Komponen | Nilai / kondisi terakhir yang diketahui |
|---|---|
| Repository | `wholelottarido/novara-hipmi`, branch `main` |
| Stack | npm workspaces: `frontend` (Next.js), `backend` (Express), `packages/contracts`; Prisma 7 + PostgreSQL |
| VPS | Ubuntu, 2 core, RAM fisik sekitar 1.9 GiB, swap 2 GiB |
| Panel | EasyPanel, project `hipmi-padel`; Railpack 0.17.1 |
| Frontend | `frontend-preview`, port internal 3000; HTTP 200 dan replica 1/1 terverifikasi owner |
| Backend | Development lokal, port 4000; belum dideploy ke VPS |
| PostgreSQL | 18.7, service `hipmi-padel_postgres`, internal port 5432 |
| Database dev | `novara_hipmi_dev`; owner saat ini `novara_dev` |
| Database production | `novara_hipmi` — tidak boleh diakses oleh agent |
| Koneksi dev dari laptop | SSH tunnel, `127.0.0.1:15432` |
| Migration | `20261206060112_init`, `20261206124752_admin_session_role`; tabel terlihat di DBeaver, status final perlu diverifikasi |

IP internal PostgreSQL dapat berubah ketika container dibuat ulang. Jangan hardcode IP gateway lama ke source repository. Jangan mengubah atau mematikan frontend preview untuk pekerjaan backend. Pertahankan Client Review Mode dan jangan sambungkan preview ke database.

Riwayat deployment: binary Mise musl 2026.1.3 pernah dipulihkan di `/tmp/railpack/mise/` dengan cadangan owner pada host; perbaikan bersifat sementara. Build frontend sebelumnya juga mengalami masalah native dependencies Linux. Gunakan konfigurasi build terakhir yang benar-benar sukses, bukan asumsi dari log kegagalan lama. Jangan melakukan self-update Mise atau mengulang patch tanpa izin.

## 3. Matriks izin

| Tindakan | Izin |
|---|---|
| Baca/edit source project, unit test, lint, typecheck, build lokal | ALLOW |
| Buat file migration, review SQL migration, generate Prisma Client | ALLOW |
| Baca schema/status migration dan query dev terhadap data dummy | ALLOW |
| INSERT/UPDATE data dummy dev sesuai task, terukur dan terfilter | ALLOW jika role DML sudah diberikan |
| Seed dev yang aman dan idempotent | ALLOW setelah target diverifikasi, guard benar, dan isi seed direview; persetujuan jika membuat akun/kredensial baru |
| Apply migration dev yang sudah direview, perubahan schema, perubahan guard DB | APPROVAL sebelum eksekusi ke DB; guard tidak boleh dilemahkan |
| DELETE data dev, bulk update, test yang mengubah data bersama | APPROVAL; gunakan database test terpisah bila memungkinkan |
| Read-only diagnosis VPS (uptime, free, disk, load) | ALLOW melalui akun non-root yang sudah disetujui |
| Status/log service Docker/EasyPanel | ALLOW hanya via mekanisme baca terbatas yang disediakan owner, dengan redaksi secret; jika tidak tersedia, minta owner menjalankan |
| Buat service backend, deploy/redeploy, restart/scale, pasang paket, edit konfigurasi VPS | APPROVAL; owner menjalankan jika akses agent tidak cukup |
| Git commit/push | Commit setelah review sesuai task; push perlu approval. Tidak force push atau mengubah protected branch |
| DB production, data peserta sungguhan, credential merchant/live payment | DENY tahap ini |
| DROP DATABASE, DROP SCHEMA CASCADE, migrate reset, TRUNCATE, hapus volume, docker system prune, reset Git destruktif | DENY tahap ini |
| Root SSH, sudo bebas, akses Docker socket/group, baca secret di luar scope, bypass sandbox | DENY |
| Kirim password, token, private key, isi .env atau data pribadi ke chat/log/repo | DENY |

Approval hanya berlaku untuk tindakan dan target yang disebutkan. Tidak adanya penolakan bukan persetujuan. Bila tindakan ditolak atau tool tidak memiliki izin, berhenti dan berikan alternatif aman; jangan mencoba jalur lain untuk mengakali pembatasan.

## 4. Database development

### 4.1 Akses koneksi

Gunakan tunnel yang dibuka owner pada laptop. Jangan membuka port PostgreSQL ke internet. Jalankan dari environment lokal yang memang memiliki akses ke tunnel; `127.0.0.1` di cloud agent atau container lain belum tentu laptop owner.

Template konfigurasi privat `backend/.env` (jangan tempel nilai asli ke file ini):

```dotenv
DATABASE_URL="postgresql://ROLE_DEV:PASSWORD_URL_ENCODED@127.0.0.1:15432/novara_hipmi_dev?schema=public"
```

- Utamakan role khusus agent/runtime dengan privilege minimum, terpisah dari role pemilik database `novara_dev`. Untuk migrasi gunakan role pemilik/migrator yang dikendalikan owner setelah persetujuan. Jangan gunakan role `ridho` untuk agent.
- Jika agent memakai proses aplikasi lokal yang memiliki `DATABASE_URL` pemilik DB, agent secara teknis dapat menggunakan hak tersebut. Jangan menganggap larangan di Markdown sebagai pembatasan teknis. Untuk isolasi kuat, jangan berikan role pemilik atau secret tersebut ke sesi agent; gunakan role terpisah dan jalankan migration sebagai owner.
- Role agent tidak boleh SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, atau anggota role production/migrator.
- Database test terpisah wajib untuk tes yang melakukan cleanup/destruktif. `TEST_DATABASE_URL` harus menunjuk database test yang secara eksplisit disiapkan owner, bukan `novara_hipmi_dev` atau production. Jangan mengarang bahwa database test VPS sudah tersedia.
- Jangan mencetak connection string lengkap, membaca/menampilkan seluruh .env, hash password, token sesi, credential developer, bukti bayar, atau data pribadi. Gunakan data sintetis.

### 4.2 Preflight wajib sebelum operasi DB

1. Pastikan konfigurasi yang benar-benar digunakan proses mengarah ke `127.0.0.1:15432`, database tepat `novara_hipmi_dev` dan role dev yang disetujui. Jangan hanya mengandalkan nama file .env; cek override environment tanpa mencetak secret.
2. Verifikasi identitas melalui koneksi yang sama dengan operasi yang akan dijalankan:

```sql
SELECT current_database(), current_user;
```

3. Hentikan apabila database tidak cocok, tunnel tidak tersedia, user tidak sesuai, atau data tampak seperti production. Jangan fallback ke target lain.
4. Untuk operasi tulis: gunakan WHERE/ID yang jelas, transaction jika sesuai, cek jumlah baris dan gunakan data dummy. Untuk diagnosis cukup schema, metadata, agregat, dan hasil teredaksi.

### 4.3 Prisma

Dari folder `backend`, setelah preflight:

```powershell
npx --no-install prisma migrate status
npx --no-install prisma validate
npx --no-install prisma generate
```

Untuk migration yang sudah ada, review `migration.sql`, dampak, dan rencana backup/rollback terlebih dahulu. Setelah owner menyetujui target dan perubahan, jalankan dengan role migrator yang tepat:

```powershell
npx --no-install prisma migrate deploy
npx --no-install prisma migrate status
```

Untuk membuat migration baru, utamakan database lokal/disposable dan shadow database khusus yang disiapkan owner; review SQL sebelum apply ke VPS dev. Jangan memberikan CREATEDB ke role agent hanya untuk memenuhi kebutuhan shadow DB. Jangan gunakan `prisma migrate reset` atau `db push --accept-data-loss`.

Guard lama pada `db:seed`, `admin:create`, dan integration test terkait loopback port 5433 harus ditinjau. Tambahkan allowlist eksplisit untuk development tunnel port 15432 + nama DB/role yang sah. Jangan sekadar menghapus guard. Pertahankan aturan test terpisah. Gunakan password admin/developer yang kuat, berbeda, unik, dan dimasukkan privat. Jangan menyalin credential demo/lemah ke VPS.

## 5. VPS dan SSH

Agent sebaiknya berjalan di workstation owner (Claude Code/Codex CLI atau environment lokal setara), bukan langsung sebagai root di VPS. Gunakan akun SSH non-root terpisah untuk diagnosis, dengan key khusus yang dapat dicabut dan tanpa akses ke secret/service yang tidak diperlukan.

Contoh alias lokal pada konfigurasi SSH workstation (owner menyesuaikan host/key secara privat):

```sshconfig
Host novara-vps-agent
    HostName <VPS_HOST>
    User novara_agent
    IdentityFile ~/.ssh/novara_agent_ed25519
    IdentitiesOnly yes
    ForwardAgent no
```

Perintah diagnosis yang boleh dilakukan melalui akun tersebut:

```bash
ssh novara-vps-agent 'uptime; free -h; df -h /; swapon --show'
```

Jika SSH belum dikonfigurasi, host key belum diverifikasi, atau akses jaringan sandbox tidak tersedia, laporkan blocker. Jangan mematikan host-key verification atau meminta root password/private key di chat. Untuk akses ke Docker status/log gunakan wrapper baca terbatas yang diaudit owner, atau minta owner menjalankan `docker service ls`, `docker ps` dan log service tertentu. Jangan menambahkan agent ke grup `docker`: akses socket Docker pada host pada praktiknya dapat memberi kendali setara root.

Tidak boleh mengubah SSH, firewall, DNS, swap, EasyPanel, Docker Swarm, PostgreSQL service, mount, permission sistem, atau menjalankan deploy tanpa persetujuan spesifik. Jangan menggunakan `sudo` atau `docker exec` untuk melampaui hak yang diberikan. Satu build pada satu waktu, mengingat kapasitas VPS. Periksa resource dan service sebelum dan sesudah tindakan yang disetujui.

## 6. Checklist provisioning — untuk owner, bukan agent

Markdown ini adalah kebijakan; **izin nyata harus disiapkan secara terpisah**. Rekomendasi implementasi awal:

- [ ] Pertahankan tunnel yang sudah berhasil dari laptop ke PostgreSQL. Bind ke `127.0.0.1` saja, jangan publish port 5432. Host/IP tujuan diambil ulang jika container berganti.
- [ ] Buat role login khusus agent/runtime dev dengan password unik, hanya grant DB/schema/tabel yang diperlukan. Mulai read-only bila belum perlu menulis; tambah DML untuk tabel development sesuai fitur. Jangan grant ownership, DDL, atau akses production. Owner mengeksekusi migration dengan `novara_dev` setelah review.
- [ ] Periksa ACL production dan role inheritance sebagai administrator. PostgreSQL memberi CONNECT kepada PUBLIC secara default; hanya REVOKE dari role agent tidak cukup jika PUBLIC masih memiliki CONNECT. Contoh query pemeriksaan metadata (tidak membaca isi database production):

```sql
SELECT has_database_privilege('novara_dev', 'novara_hipmi', 'CONNECT') AS dev_can_connect_prod;
-- Ulangi untuk nama role agent setelah role dibuat.
```

- [ ] Jika hasil TRUE, owner review role aplikasi dan rencana pencabutan `CONNECT` dari PUBLIC pada database production, lalu grant hanya ke role yang berhak. Perubahan ini memerlukan persetujuan owner dan dapat mempengaruhi layanan; jangan jalankan otomatis. Untuk isolasi lebih ketat, gunakan instance PostgreSQL development terpisah atau kebijakan autentikasi DB yang secara eksplisit membatasi role agent. Verifikasi ACL efektif, bukan hanya nama database.
- [ ] Jika diperlukan akses shell VPS, buat user `novara_agent` non-root dengan SSH public key khusus; tanpa sudo dan tanpa grup docker. Pastikan direktori/secret layanan tidak dapat dibaca user tersebut. SSH key privat tetap di workstation owner, idealnya terlindungi passphrase. Hanya public key yang disalin ke VPS. Jika memerlukan tunnel khusus agent, batasi tujuan forwarding dengan aturan OpenSSH yang direview owner (mis. `PermitOpen`); aturan forwarding bukan pembatasan shell jika shell tetap diberikan.
- [ ] Siapkan alias SSH lokal dan verifikasi host key lewat jalur tepercaya. Uji diagnosis tanpa sudo. Jangan ubah konfigurasi global SSH/firewall semata-mata agar agent bisa masuk.
- [ ] Simpan secret di file/env lokal yang diabaikan Git atau secret store yang sesuai. Periksa dengan `git check-ignore backend/.env`. Jangan memberi agent akses file secret production. Pisahkan sesi/environment pemilik dan agent jika ingin membatasi akses nyata.
- [ ] Siapkan database test terpisah dan kredensial disposable sebelum integration test yang melakukan cleanup.
- [ ] Uji secara administratif bahwa role agent tidak memiliki CONNECT ke production (ACL efektif), tidak memiliki privilege admin dan tidak memiliki akses Docker socket. Jangan menjalankan query isi production untuk membuktikannya.
- [ ] Atur permission/approval CLI agent agar tindakan remote dan perubahan DB yang berisiko tetap meminta persetujuan; jangan aktifkan mode bypass approvals atau sandbox tanpa batas.

Belum ada bukti bahwa role agent, akun SSH tersebut, pembatasan ACL production, atau database test VPS sudah dibuat. Sampai tersedia, agent hanya memakai akses yang telah diverifikasi dan diizinkan secara eksplisit. Jika owner memilih sementara menggunakan role dev pemilik yang sudah ada, perlakukan semua operasi tulis sebagai berisiko dan gunakan persetujuan per tindakan; batas ini bersifat prosedural, bukan ACL.

## 7. Alur kerja setiap sesi

1. Baca dokumen proyek, `git status --short`, dan periksa perubahan yang belum di-commit. Jangan timpa pekerjaan owner/agent lain.
2. Tentukan task, target, akses yang diperlukan, dan risiko. Lakukan tindakan ALLOW yang relevan tanpa meminta persetujuan berulang.
3. Jika perlu tindakan APPROVAL, tampilkan tujuan, perintah/SQL yang direncanakan (tanpa secret), target, dampak, backup/rollback, lalu tunggu persetujuan eksplisit.
4. Implementasi perubahan minimal, jalankan tes yang tepat, jangan memakai data asli. Jika ada error, diagnosis akar masalah sebelum percobaan ulang.
5. Catat hasil aktual (PASS/FAIL/NOT_RUN), perubahan file, status migration, keputusan dan blocker pada `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, `TESTING_REPORT.md`, serta dokumen setup terkait. Jangan menyimpan credential atau detail sensitif dalam log.

## 8. Prioritas pekerjaan berikutnya

- Sinkronisasi dokumentasi dari Laragon 5433 ke opsi PostgreSQL VPS dev via tunnel 15432.
- Verifikasi status migration dan guard seed/admin/test dengan target dev baru.
- Siapkan seed draft aman, admin/developer dev dengan password kuat, dan uji login, session, role authorization, logout, audit.
- Lanjutkan F10-T01 (step-up authentication), migration constraint yang sudah direview, F05, lalu fitur bisnis sesuai plan.
- Deployment backend ke EasyPanel, role production, routing API, penyimpanan persisten, pembayaran live, dan launch adalah tahap tersendiri yang perlu persetujuan. Jangan mengaktifkan atau mengakses production pada sesi development.

## 9. Prompt pembuka (copy-paste)

> Baca AGENT_ACCESS.md dan dokumen proyek HIPMI Padel × Novara sebelum bekerja. Ikuti mode semi-otonom dan akses minimum. Database development yang diizinkan adalah novara_hipmi_dev melalui tunnel lokal 127.0.0.1:15432; verifikasi identitas database dan role sebelum operasi. Gunakan kredensial yang sudah disediakan secara privat, jangan menampilkan secret, dan jangan mengakses novara_hipmi. Untuk VPS, hanya lakukan diagnosis melalui akun non-root atau mekanisme baca terbatas yang sudah disetujui owner. Jangan gunakan root, sudo bebas, Docker socket atau bypass approval. Lanjutkan task development yang relevan secara mandiri. Minta persetujuan spesifik sebelum migration yang diterapkan, perubahan infrastruktur, deployment, atau tindakan destruktif; tindakan DENY tetap dilarang. Laporkan bukti hasil pengujian dan perbarui dokumentasi/handoff. Jika akses belum tersedia, jelaskan blocker dan instruksi aman untuk owner; jangan mengarang keberhasilan.

## Referensi teknis

- PostgreSQL 18 — Privileges: https://www.postgresql.org/docs/18/ddl-priv.html
- PostgreSQL 18 — GRANT: https://www.postgresql.org/docs/18/sql-grant.html
- OpenSSH — sshd_config (PermitOpen / AllowTcpForwarding): https://man.openbsd.org/sshd_config
- Docker — Linux post-installation (docker group gives root-level privileges): https://docs.docker.com/engine/install/linux-postinstall/

Konteks proyek berasal dari IMPLEMENTATION_STATUS.md dan hasil pemeriksaan/deployment yang dilaporkan owner. File ini tidak menyimpan password, token, IP publik VPS, private key, atau connection string asli.
