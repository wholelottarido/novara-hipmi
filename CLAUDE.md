# HIPMI Padel × Novara — Instruksi Claude Code

@AGENTS.md

Gunakan aturan bersama pada AGENTS.md. File ini hanya menambahkan mekanisme kontinuitas lintas agen, bukan spesifikasi produk baru.

## Sebelum memulai atau melanjutkan

1. Baca PROJECT_SPEC.md, DESIGN.md, IMPLEMENTATION_PLAN.md, IMPLEMENTATION_STATUS.md dan HANDOFF.md (jika tersedia). Baca dokumen UML di docs/ dan manifest aset bila relevan dengan tugas.
2. Periksa `git status --short`, `git diff --stat`, `git diff --cached --stat`, dan `git log -5 --oneline` apabila Git sudah diinisialisasi. Periksa perubahan yang belum di-commit, termasuk file untracked yang relevan. Jangan mencetak isi file rahasia.
3. Cocokkan catatan dengan source code, migrations, konfigurasi dan hasil pengujian aktual. Catatan bukan bukti otomatis bahwa pekerjaan berhasil.
4. Lanjutkan tugas belum selesai yang berprioritas tertinggi dari rencana yang disetujui pengguna. Jangan mengulang scaffold, instalasi atau fitur yang sudah berfungsi. Jika belum ada rencana yang disetujui, susun rencana dan minta persetujuan sebelum implementasi besar.
5. Jika instruksi lama bertentangan dengan keputusan terbaru pengguna, ikuti keputusan terbaru yang disetujui dan selaraskan dokumen terkait. Jangan memperluas scope tanpa dasar.

## Ketentuan proyek yang harus dipertahankan

- Monorepo: frontend/ (Next.js), backend/ (Express.js + TypeScript). Backend memiliki business logic, Prisma dan akses PostgreSQL.
- Development lokal: frontend port 3001, backend port 4000, PostgreSQL 18 port 5433 (loopback). Port 3000 digunakan untuk SSH tunnel EasyPanel.
- Infrastruktur production Jagoan Hosting Nebula, Ubuntu 24.04, EasyPanel, project hipmi-padel dan PostgreSQL sudah tersedia. Jangan akses, ubah, deploy, atau menjalankan migration production tanpa izin terpisah.
- Deployment memakai builder bawaan EasyPanel (Railpack) dari root repository GitHub. Jangan menambah Dockerfile, Docker Compose, image GitHub Container Registry, atau GitHub Actions untuk build image (keputusan owner 2026-12-06). Frontend review klien memakai `NEXT_PUBLIC_PREVIEW_MODE=true` (service `frontend-preview`); konfigurasi lengkap di `DEPLOYMENT_GUIDE.md`.
- Manual Payment default selama verifikasi merchant Midtrans. Penggantian provider hanya oleh DEVELOPER dengan verifikasi tambahan di backend; simpan provider per transaksi dan jangan ubah transaksi berjalan.
- Pertahankan desain Option B Electric Blue & Lime, motion saat scroll, transisi halaman, microinteraction, responsive design dan reduced motion. Gunakan aset lokal beserta lisensinya.
- Jangan hardcode atau mencatat password, token, connection string asli, API key atau data peserta dalam dokumentasi/Git. Gunakan environment variables privat. Jangan menjalankan transaksi sungguhan untuk pengujian lokal.
- Folder docs/ hanya untuk UML. Dokumentasi lain di root.

## Database tunnel — local Windows development

Status: AKTIF sejak 2026-12-06 (setup owner DB_TUNNEL_SETUP.md §1–3 selesai; helper terverifikasi `started` → `existing` + Prisma). Agent menjalankan helper lewat tool PowerShell. Dari Git Bash, execution policy `RemoteSigned` sistem memblokir script ini: jangan memakai `-ExecutionPolicy Bypass` atau mengubah policy; laporkan ke owner. Bila ssh-agent belum memuat key (setelah reboot), helper gagal dengan `SSH exited (255)`: minta owner menjalankan `Start-Service ssh-agent` + `ssh-add` key `novara_db_tunnel`; jangan membuka tunnel dengan akun lain.

1. Sebelum setiap tugas yang bergantung pada database, baca AGENT_ACCESS.md dan DB_TUNNEL_SETUP.md lalu jalankan dari root repo: `powershell -NoProfile -File .\scripts\ensure-db-tunnel.ps1`. Owner mengizinkan helper ini dijalankan tanpa persetujuan berulang.
2. Hasil yang diharapkan `TUNNEL_LISTENING ... (started|existing)`. Port terbuka bukan bukti koneksi DB: verifikasi target `127.0.0.1:15432 / novara_hipmi_dev` lewat `npx --no-install prisma migrate status` (dari `backend/`) atau query read-only (`SELECT current_database(), current_user`).
3. Bila koneksi terputus saat bekerja, jalankan helper sekali lagi dan uji ulang konektivitas. Jangan mengulang mutasi/transaksi yang hasilnya belum diketahui; periksa dulu state DB secara read-only.
4. Bila helper gagal (auth, host key, IP gateway berubah, port dipakai listener lain) atau DB tetap tidak terjangkau: berhenti dan laporkan. Jangan mematikan proses lain.
5. Jangan mengubah SSH config, host key, firewall, Docker, ACL production, credential, execution policy, atau izin agent secara otomatis. Jangan memakai root, jangan mengakses production, jangan menampilkan secret. Hak migration/data tetap mengikuti AGENT_ACCESS.md beserta keputusan owner yang tercatat.

## Protokol handover dua arah

- Pada awal setiap tugas, catat fase, tugas aktif dan status IN_PROGRESS di IMPLEMENTATION_STATUS.md dan HANDOFF.md. Buat file bila belum ada. Simpan rencana yang telah disetujui pada IMPLEMENTATION_PLAN.md.
- Perbarui catatan setelah setiap subtask yang bermakna, perubahan schema/API, keputusan teknis penting, dan hasil pengujian; jangan menunggu satu fase selesai atau limit habis.
- Catat file yang diubah, perilaku yang sudah terimplementasi, perintah dan hasil pengujian aktual, blocker, pekerjaan parsial, dan satu tindakan berikutnya yang spesifik.
- Sebelum mengakhiri sesi normal, periksa diff, jalankan pengujian relevan jika tersedia, perbarui HANDOFF.md, dan tulis status jujur (DONE / IN_PROGRESS / BLOCKED / NOT_STARTED). Jangan mengklaim tes lulus bila tidak dijalankan.
- Jangan revert, reset, clean, stash, overwrite, atau commit/push perubahan pengguna tanpa persetujuan. Checkpoint Git boleh dibuat bila pengguna mengizinkan, setelah memeriksa staged diff dan memastikan tidak ada secret. Jangan gunakan Git untuk menggantikan catatan handoff.
- Jangan menjalankan Codex dan Claude Code bersamaan pada working tree yang sama. Gunakan satu agen aktif untuk mencegah konflik.
- Jika sesi sebelumnya terputus mendadak, rekonstruksi keadaan dari source code dan Git; jangan mengasumsikan HANDOFF.md terbaru atau tes sebelumnya lulus. Periksa ulang dan lanjutkan bagian belum selesai.
- Gunakan Bahasa Indonesia untuk penjelasan dan catatan proyek; identifier kode tetap sesuai konvensi yang sudah ada.
