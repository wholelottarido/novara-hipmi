# Asset library lokal (tidak ikut Git)

Folder `photos/` berisi 228 foto padel terverifikasi (WebP 1600 px, ±35 MB) hasil kurasi
2026-12-06. File gambar **di-gitignore** agar repo dan image Docker tidak membengkak dan foto
stok tidak terdistribusi ulang sebagai paket stok (dilarang lisensi Pexels/Pixabay).
`PHOTO_LIBRARY.json` (ikut Git) mencatat sumber, URL halaman, fotografer, lisensi,
tanggal unduh, catatan kehati-hatian, dan daftar foto yang ditolak beserta alasannya.

Isi: Pexels 126, Unsplash 68 (hanya Unsplash License; Unsplash+ dikecualikan),
Wikimedia Commons 20 (hanya CC0/Public Domain), Pixabay 14.

Ditolak: foto anak di bawah umur, pose tidak sesuai, dan foto yang tidak jelas padel.
CC BY / CC BY-SA dari Commons sengaja tidak diunduh (wajib atribusi/share-alike).

## Unduh ulang

```powershell
node asset-library/download.mjs
```

Skrip mengunduh JPEG asli (lebar 2000 px) ke `asset-library/photos-original/` berdasarkan
`PHOTO_LIBRARY.json`. Untuk dipakai di situs, salin/konversi ke
`frontend/public/assets/photos/` dan tambahkan entrinya ke `PHOTO_MANIFEST.json`.

Video padel (Pexels/Pixabay) belum diunduh; kandidat tercatat di `ASSET_SOURCES.md`.
