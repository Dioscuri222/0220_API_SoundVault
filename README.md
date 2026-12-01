# SoundVault API (`0220_API_SoundVault`)

Backend REST API untuk aplikasi **SoundVault** (Bursa Personal Audio & IEM) menggunakan Node.js, Express, PostgreSQL (`pg`), dan autentikasi JWT.

- **Repositori Mobile Android:** [0220_SoundVault](https://github.com/Dioscuri222/0220_SoundVault)
- **Navigasi:** [Progress Mingguan (Weekly Progress)](#progress-mingguan-weekly-progress)

---

## Progress Mingguan (Weekly Progress)

### Minggu 12 (1 Desember 2026)
- **Pemisahan Repositori & Konfigurasi `.gitignore`** ( `5c7b324` ): Memisahkan `soundvault-api` dari repositori monorepo ke repositori mandiri `0220_API_SoundVault` dengan riwayat commit utuh serta menambahkan `.gitignore` untuk mengabaikan `node_modules/`, `.env`, dan `.DS_Store`.
- **Modul API Penawaran & Negosiasi Harga (`/api/offers`)** ( `ca08ead`, `fb85921`, `a47af67`, `361023a` ): Mengimplementasikan `offerController.js` (pengajuan `NEGO` & `DIRECT_BUY`, daftar penawaran `outgoing`/`incoming` dengan JOIN dan filter, respon penjual dengan transaksi atomik `BEGIN/COMMIT/ROLLBACK` + `FOR UPDATE`, pembatalan pembeli, dan penyelesaian transaksi), `offerRoutes.js` dengan `verifyToken`, serta pendaftaran rute `/api/offers` di `server.js`.

### Minggu 11 (23 November 2026)
- **Controller Listing Audio & Pencarian Multi-Filter** ( `9a03332`, `5a6f7dd`, `895352b`, `0dfe6bc`, `8c74461` ): Membuat `listingController.js` beserta konstanta validasi kategori, kondisi, dan status, query SQL `JOIN` (`audio_brands` dan `users`), implementasi pencarian multi-filter pada `getAllListings`, detail produk pada `getListingById`, serta `createListing`, `updateListing`, dan `deleteListing` dengan validasi dan kontrol kepemilikan (*ownership control*).
- **Rute API Listing, Data Awal & Perapihan Struktur** ( `7f14c21`, `d17effd`, `5246521`, `b2cbaf4` ): Menambahkan `listingRoutes.js` dengan proteksi verifikasi token, mendaftarkan rute listing pada `server.js`, menambahkan data awal *listing item* pada `src/schema.sql`, serta merapikan controller dan routes ke dalam folder `src/`.

### Minggu 10 (17 November 2026)
- **Inisialisasi Proyek & Koneksi Database** ( `c812873`, `e6521ad` ): Instalasi `soundvault-api` beserta dependensi esensial (`express`, `pg`, `jsonwebtoken`, `bcryptjs`, `dotenv`, `cors`) dan konfigurasi pool koneksi PostgreSQL dengan `dotenv` pada `src/config/db.js`.
- **Middleware & Sistem Autentikasi JWT** ( `7f0b7d4`, `bb9769f`, `ad4e4d3`, `b9eefbd`, `8463342`, `f11e008` ): Implementasi middleware `verifyToken` dan `requireAdmin`, helper `generateTokens` untuk access & refresh token, serta handler registrasi, login, refresh token, dan logout pada `src/controllers/authController.js`.
- **CRUD Merek Audio, Routing & Seed Database** ( `b1937c2`, `af79aae`, `c467b24` ): Implementasi logika CRUD merek audio dengan validasi dan penanganan kesalahan (`brandController.js`), konfigurasi rute `authRoutes.js` & `brandRoutes.js` di `server.js`, serta skema SQL dan skrip `seed.js` untuk data awal pengguna dan merek audio.