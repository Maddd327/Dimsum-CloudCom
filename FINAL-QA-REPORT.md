# Audit final Dimsum Busipit

Tanggal: 13 Oktober 2026. Branch: `voucher-preview`, berdasarkan commit `62c8915`.

**Status: READY FOR RELEASE REVIEW.** Verifikasi akhir lulus **824/824 kasus/check**, tanpa kegagalan atau skip. Lima masalah produk terkonfirmasi sudah diperbaiki dan diuji ulang. Tidak ada masalah critical/high terkonfirmasi yang masih belum terselesaikan dalam cakupan pengujian ini. Website tetap dalam pengembangan lokal; status ini merupakan kandidat untuk review rilis, bukan jaminan semua lingkungan/perangkat bebas bug.

## 1. Analisis proyek dan ruang lingkup

Website memakai HTML, CSS dan JavaScript biasa, tanpa framework frontend atau router SPA. Ada 39 entri produk dan sembilan halaman: beranda, katalog, keranjang, pembayaran QRIS, kontak, riwayat voucher/pesanan, admin voucher, serta dua halaman preview desain.

- `js/data.js`: katalog, harga, isi pack dan variasi produk.
- `js/app.js`: pencarian, navigasi mobile, pilihan rasa Risoles, keranjang, reseller, form checkout, QRIS, upload bukti dan tautan WhatsApp.
- `js/vouchers.js`, `js/voucher-admin.js`, `js/voucher-ui.js`: voucher pelanggan, popup ringkas, bantuan admin, rancangan, generate, daftar voucher, undian, riwayat dan preview desain.
- `backend/`: perhitungan server, transaksi voucher, PostgreSQL dan autentikasi admin.
- `migrations/`: schema versi 2, indeks unik kepemilikan, percobaan undian, checkout dan batch generate, serta batas kuota.
- `netlify/functions/`: API voucher, upload/baca bukti dan pembersihan terjadwal. Penyimpanan bukti menggunakan Netlify Blobs; voucher menggunakan PostgreSQL/Neon.
- Build menghasilkan `dist`. Pengujian memakai Node test runner, Playwright, axe-core, Lighthouse dan pemeriksaan aset. Tidak ada TypeScript atau konfigurasi lint tersendiri.

Pelanggan tetap tanpa login. Identitas voucher berasal dari cookie browser yang ditandatangani server. Admin memakai email/password dengan hash scrypt dan sesi HttpOnly. QRIS tetap statis: tombol **Sudah Bayar** merupakan konfirmasi pelanggan. WhatsApp tetap click-to-chat; tidak ada Fonnte atau integrasi payment gateway baru.

## 2. Hasil pengujian akhir

Berikut hasil pada kode setelah perbaikan. Bukti semua putaran disimpan di `.data/audit/final-20261013/`.

| Suite/gate kasus | Selesai | Lulus | Gagal | Skip |
| --- | ---: | ---: | ---: | ---: |
| Playwright: delapan profil browser | 564 | 564 | 0 | 0 |
| Node: 83 backtest + 11 keamanan + 1 persistence + 5 backend | 100 | 100 | 0 | 0 |
| PostgreSQL native: 83 backtest + 11 keamanan + 2 konkurensi | 96 | 96 | 0 | 0 |
| Upload desktop/mobile dan backend | 47 | 47 | 0 | 0 |
| UI storefront: tujuh profil + perubahan data | 8 | 8 | 0 | 0 |
| Smoke console/network: sembilan halaman | 9 | 9 | 0 | 0 |
| **Total verifikasi akhir** | **824** | **824** | **0** | **0** |

Tidak ada testcase dalam suite akhir yang blocked atau flaky; Playwright memakai **0 retry**. Perangkat fisik, Edge dan pengujian revisi ini pada layanan hosting nyata tidak tersedia/dijalankan, dan tidak dihitung sebagai tes lulus. Batasnya dijelaskan di bagian 11. Angka 824 adalah eksekusi kasus/check, bukan 824 skenario bisnis unik. Build, pemeriksaan syntax/aset, scan rahasia, query baca saja dan dua pengukuran Lighthouse dilaporkan terpisah.

### Putaran awal dan retest

- Baseline: 100 tes Node dan 75 tes Chromium lulus. Lima tes baru menghasilkan 3 lulus/2 gagal; tes foto gagal dimuat juga gagal. Inilah alasan suite lama yang lulus belum cukup.
- Matrix pertama: 113 lulus/4 gagal, 1 testcase terinterupsi dan 389 belum dimulai ketika proses dihentikan untuk memperbaiki overflow/selector. JSON Playwright menandai total 390 skipped termasuk testcase terinterupsi tersebut.
- Matrix kedua: 174 lulus/1 gagal, 1 terinterupsi dan 331 belum dimulai. Worker masih memakai selector lama yang sudah dikompilasi sebelum file tes diedit. Proses dimulai ulang setelah koreksi; total skipped pada JSON putaran ini 332.
- Retest terfokus: 5, 6, 28 dan 14 testcase lulus pada empat pemanggilan terpisah. Regresi lengkap baru kemudian menghasilkan 564/564 lulus.
- Skrip UI lama sempat berhenti menunggu iframe Maps. Probe console pertama juga berhenti saat selector memilih tombol voucher di navigasi mobile yang tersembunyi. Keduanya merupakan masalah alat pengukuran; target navigasi/UI dan selector terlihat diperbaiki, kemudian perintah diulang dan lulus.

Kegagalan awal, screenshot dan trace tetap disimpan di `baseline/`, `round-1/` dan `round-2/`. Testcase yang belum dijalankan pada putaran terhenti tidak dihitung sebagai lulus. Tidak ada assertion produk dihapus atau testcase dinonaktifkan. Seluruh suite final dijalankan lagi setelah perbaikan.

## 3. Masalah terkonfirmasi dan perbaikan

| ID | Masalah dan dampak | Akar masalah | Perbaikan dan verifikasi |
| --- | --- | --- | --- |
| FQ-01 | Pilihan voucher dari tab lain dengan JSON `null`, objek atau string dapat merusak wallet/checkout. Prioritas tinggi. | Handler `storage` menerima hasil JSON tanpa memastikan array. | Normalisasi tipe, UUID, duplikat dan batas tiga pilihan pada pembacaan awal maupun sinkronisasi. Tes dua tab memakai empat bentuk input rusak, lalu memakai voucher dan melanjutkan QRIS. |
| FQ-02 | Timer sudah menunjukkan kedaluwarsa tetapi tombol Pakai dan jumlah voucher aktif masih tampil. Prioritas sedang. | Timer hanya mengganti teks, tanpa memperbarui status UI. | Status diperbarui memakai waktu server yang disinkronkan dengan clock monotonic browser; pilihan kedaluwarsa dilepas. Reservasi QRIS tetap dilindungi sampai tenggat hold. Tes memajukan clock dan memeriksa hilangnya tombol tanpa polling API di beranda. |
| FQ-03 | Foto produk yang gagal dimuat menampilkan gambar rusak. Prioritas sedang. | Tidak ada fallback untuk kegagalan jaringan gambar. | Gunakan ilustrasi placeholder yang sudah tersedia, bersihkan srcset, beri alt yang sesuai dan cegah loop fallback. Tes memutus request foto, memeriksa gambar pengganti terbaca dan tombol Tambah tetap bekerja. |
| FQ-04 | Kode/nama panjang pada ringkasan admin melampaui kartu di layar 320 px. Prioritas sedang. | Minimum lebar bawaan item flex dan teks tidak dapat membungkus. | `min-width: 0` dan `overflow-wrap: anywhere` pada isi ringkasan. Tes memakai kode 30 karakter dan nama 100 karakter tanpa spasi. |
| FQ-05 | Referensi UUID panjang pada riwayat admin terpotong di layar kecil. Prioritas sedang. | Teks riwayat tidak mempunyai aturan pembungkusan. | Pembungkusan ditambahkan pada riwayat, nama rancangan dan judul voucher. Tes menggunakan pesanan QA terkonfirmasi, kemudian memeriksa panel admin pada semua ukuran wajib. |

Harga, aturan diskon, nomor admin, desain, fitur dan schema produksi tidak diubah. Perbaikan CSS menangani ukuran minimum dan pembungkusan teks; tidak menambahkan `overflow-x: hidden` untuk menyembunyikan masalah.

### Masalah pada alat pengujian

- Skrip UI lama menunggu seluruh halaman berstatus complete, termasuk iframe Google Maps eksternal. Pengujian sekarang menunggu pathname tujuan dan UI aplikasi siap, sehingga tidak tertahan oleh iframe. Seluruh assertion tampilan/fungsi tetap dipertahankan.
- Selector detail pada tes baru terlalu luas dan dapat memilih kartu beranda di belakang dialog pada Firefox. Selector dibatasi ke wallet yang terbuka. Tidak memakai force click atau menghapus assertion.
- Fixture upload sekarang selalu memakai database dan secret QA sendiri, termasuk ketika shell mewariskan `DATABASE_URL`. Ini mencegah koneksi pengujian ke database asli.

## 4. Responsif dan kualitas visual

Regresi memeriksa lima halaman utama, dialog rasa, keranjang, reseller, QRIS, popup/detail voucher, riwayat, login dan lima panel admin. Lebar wajib: **320, 360, 375, 390, 393, 412, 430, 600, 768, 820, 1024, 1280, 1366, 1440, 1920 px**.

| Lebar | Kategori | Lima halaman utama: Chromium/Firefox/WebKit | Panel admin dan tampilan voucher pada matrix terkait |
| ---: | --- | --- | --- |
| 320 | HP sangat kecil | Lulus | Lulus |
| 360 | HP kecil | Lulus | Lulus |
| 375 | Smartphone | Lulus | Lulus |
| 390 | iPhone modern | Lulus | Lulus |
| 393 | Android | Lulus | Lulus |
| 412 | Android besar | Lulus | Lulus |
| 430 | iPhone besar | Lulus | Lulus |
| 600 | Tablet kecil | Lulus | Lulus |
| 768 | Tablet | Lulus | Lulus |
| 820 | iPad | Lulus | Lulus |
| 1024 | Tablet landscape | Lulus | Lulus |
| 1280 | Laptop kecil | Lulus | Lulus |
| 1366 | Laptop | Lulus | Lulus |
| 1440 | Desktop | Lulus | Lulus |
| 1920 | Full HD | Lulus | Lulus |

Batas/intermediate tambahan: 359, 575, 576, 639, 640, 641, 699, 700, 701, 767, 819, 821, 991, 992, 1023, 1025, 1199 dan 1200 px. Landscape/tinggi keyboard: 844×390, 740×320 dan 390×300. Tinggi keyboard merupakan simulasi viewport menyusut, bukan keyboard fisik.

Pemeriksaan meliputi batas viewport, scrollWidth elemen, grid/flex, gambar persegi, target sentuh utama, input dan modal yang dapat ditutup. Rail navigasi admin yang sengaja dapat digeser horizontal tetap dipertahankan. Teks kode panjang dalam kartu ringkas memakai ellipsis; kode dan syarat lengkap tersedia di detail.

Screenshot diperiksa langsung untuk popup tiga voucher pada 390 px, keranjang/foto pada 320 px, form admin 393 px, bantuan admin desktop, pembayaran tablet dan riwayat pelanggan, termasuk screenshot Firefox/WebKit/iPhone/iPad. Desain popup yang disetujui dipertahankan: tombol Pakai di samping informasi dan detail terpisah. Pengukuran Chromium pada 320/390 px menghasilkan tinggi kartu normal **74,78 px**, popup **410,48 px**, tiga kartu seluruhnya terlihat dan tombol Pakai **49×44 px**. Tinggi mendekati ukuran yang disetujui; syarat tambahan dapat menambah tinggi agar tetap terbaca. Screenshot hasil audit ada di `final/screenshots/<browser>/`; screenshot preview berada di `final/preview-screenshots/`.

Tidak ada baseline pixel-diff baru yang diperlakukan sebagai bukti otomatis desain benar. Verifikasi visual memakai screenshot sebelum/sesudah, inspeksi gambar dan assertion geometri; penilaian visual tetap memiliki batas subjektif.

## 5. Browser dan aksesibilitas

Matrix mencakup Chromium, Firefox, WebKit, emulasi Pixel 7/Android Chrome, iPhone 13/iOS Safari, iPad generasi 7/WebKit, Google Chrome terpasang dan Brave terpasang. Browser berjalan satu per satu untuk menjaga memori laptop.

| Profil | Tes lulus | Gagal/skip |
| --- | ---: | --- |
| Chromium | 93 | 0/0 |
| Firefox | 93 | 0/0 |
| WebKit | 93 | 0/0 |
| Android Chrome / Pixel 7 emulasi | 57 | 0/0 |
| iOS Safari / iPhone 13 emulasi | 57 | 0/0 |
| iPad Safari / iPad gen 7 emulasi | 57 | 0/0 |
| Google Chrome terpasang | 57 | 0/0 |
| Brave terpasang | 57 | 0/0 |

Tiga engine desktop menjalankan 36 tes responsive tambahan per engine; profil lainnya menjalankan seluruh 57 tes fungsi/UI, termasuk matrix viewport di dalam tes voucher/admin/reseller. Durasi full matrix 24,1 menit. Lingkungan Node v26.11.1, Playwright 1.64.0, Linux Arch; runtime Netlify yang sebenarnya belum dijalankan untuk revisi lokal ini.

Axe memeriksa WCAG 2 A/AA dan 2.1 AA pada halaman utama, wallet/detail, riwayat, login dan form admin. Pengujian juga menjaga urutan heading, label form, navigasi keyboard, Escape, pengembalian fokus, focus-visible dan target sentuh utama. Ini bukan sertifikasi aksesibilitas atau pengujian pembaca layar fisik.

## 6. Backtest bisnis dan alur pengguna

**83 skenario voucher** dijalankan menggunakan database PGlite terisolasi, lalu diulang pada PostgreSQL native. Cakupan meliputi:

- Kuota klaim, duplikat satu browser, kepemilikan, kedaluwarsa, stop/arsip dan penerbitan ulang kode dengan ID berbeda.
- Potongan nominal, persen, subtotal, gratis/subsidi ongkir, produk yang berlaku, minimum/maksimum pesanan dan batas pack diskon gabungan.
- Maksimal dua voucher produk ditambah satu ongkir. Satu pack memakai satu potongan; voucher menggantikan reseller hanya ketika lebih menguntungkan.
- Reseller mulai lima pack campur: potongan Rp3.000/pack dengan tujuh pengecualian Rp2.000. Harga asli di item dipertahankan, potongan ditampilkan dalam total.
- QRIS: nominal dan voucher direservasi lima menit, reload/dua tab, pembatalan, timeout dan konfirmasi idempotent. COD menggunakan perhitungan server yang sama.
- Undian: peluang terkendali pada fixture, kuota, satu percobaan per periode kampanye, refresh, reset periode dan masa aktif hadiah.
- Riwayat admin 14 hari: cutoff dan maintenance diuji dengan clock terkontrol. Kepemilikan, order dan penerbitan lama tetap tersimpan.

Tes browser memeriksa pesan WhatsApp berisi kode voucher, alokasi pack, reseller, total server dan nomor admin resmi. `window.open` diintersep: tidak ada pesan WhatsApp atau pembayaran nyata yang dikirim.

Upload diuji pada desktop/mobile dengan JPG, PNG, WebP, tanpa bukti opsional, batas 10 MiB, kompresi, file rusak, metadata galeri kosong, retry 503/fetch/XHR, response tidak valid, offline, pergantian foto dan klik berulang. Upload/baca/download lokal benar-benar dijalankan; handler Netlify Blobs diuji dengan storage mock.

## 7. Database dan konkurensi

- Cluster PostgreSQL **18.6** disiapkan dalam cache privat, hanya listen pada loopback port 5549. Tidak memasang paket sistem atau mengubah database pengguna.
- Empat database `voucher_qa_…` terpisah dipakai untuk backtest, keamanan, dua pool independen dan benchmark. Migrasi database kosong serta pemanggilan migrasi ulang berhasil; schema versi 2.
- **30 klaim bersamaan** untuk jatah terakhir dari dua pool menghasilkan tepat satu klaim berhasil.
- **30 konfirmasi bersamaan** untuk satu order menghasilkan satu timestamp/message dan satu aktivitas konfirmasi.
- Pemeriksaan integritas pada tiga database skenario menghasilkan **0 klaim yatim, 0 reservasi yatim, 0 klaim terpakai tanpa order, dan 0 kuota di luar batas**.
- Relasi record JSON dijaga layanan/transaksi; schema tidak memakai foreign key relasional antar setiap jenis record. Integritas di atas merupakan pemeriksaan data fixture, bukan bukti semua perubahan SQL manual akan ditolak database.
- Neon yang dikonfigurasi berhasil dihubungkan melalui transaksi **BEGIN READ ONLY**, query terbatas dan ROLLBACK. Schema versi 2; data yang sudah ada tetap utuh. Database ini tidak diasumsikan disposable dan tidak direset.

Fixture browser, upload dan backtest lokal memakai data sintetis baru. Pembersihan hanya dilakukan pada fixture QA sendiri. Bukti: `database/*.log`, `database/integrity.json` dan `online-db-readonly.json`.

## 8. Performa

Lighthouse 13.5.0 dijalankan pada build lokal setelah seluruh browser matrix berhenti, menggunakan profil mobile dan simulated throttling bawaan. Kedua run selesai tanpa run warning.

| Halaman | Performance | Accessibility / Best Practices / SEO | LCP | CLS | TBT | Payload terukur |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Beranda | 93 | 100 / 100 / 100 | 2,99 s | 0,00145 | 3 ms | 1,52 MB |
| Katalog | 90 | 100 / 100 / 100 | 3,56 s | 0 | 0 ms | 0,98 MB |

LCP masih dapat ditingkatkan, terutama katalog. Lighthouse memberi peluang untuk CSS yang menghambat render, ukuran gambar sertifikat/maskot dan prioritas gambar katalog pertama. CSS bersama juga dipakai saat dialog/form dibuka, sehingga hasil “unused CSS” pada initial load bukan izin menghapus fitur/style tersebut. Sertifikat/QR asli dipertahankan untuk keterbacaan. Local server memakai no-store dan tidak mengukur caching/compression CDN Netlify.

Ini **hasil pengukuran kondisi akhir**, bukan klaim percepatan sebelum/sesudah pada audit ini. Foto WebP responsif, font lokal dan pengurangan request sudah ada pada baseline; perbaikannya terdokumentasi di audit terdahulu. Kolom `before` pada `performance-summary.json` berasal dari pengukuran historis sebelum fitur voucher dan tidak dijadikan pembanding setara untuk perubahan hari ini. Bukti kondisi sekarang: `final/home-lighthouse.json`, `final/catalog-lighthouse.json` dan `final/lighthouse.log`.

Benchmark PostgreSQL lokal dengan 500 voucher, 20 sampel warm per aksi:

| Aksi | Median | p95 |
| --- | ---: | ---: |
| Admin | 9,23 ms | 12,01 ms |
| Wallet kosong | 8,42 ms | 12,45 ms |
| Quote | 7,64 ms | 11,27 ms |

Angka ini mengukur layanan melalui loopback dan tidak mencakup internet, cold start Neon atau Netlify. Tidak dapat dipakai sebagai janji waktu respons hosting. Perbaikan timer memakai clock lokal, tanpa pengecekan API setiap detik; tes jumlah request yang sudah ada tetap dijalankan.

JavaScript yang dirujuk halaman pelanggan: **94.593 byte** sumber, **26.826 byte** jika tiap file digzip pada pengukuran lokal. Admin: 66.695/21.613 byte. Ini ukuran kode, bukan hasil transfer hosting; bukti ada di `final/script-sizes.json`. Foto asli tetap tersedia di direktori hasil build tetapi tidak seluruhnya diunduh pada setiap kunjungan.

Implementasi saat ini mengambil state voucher dalam transaksi dengan lock global. Ini menjaga konsistensi dan sudah diuji pada data QA tersebut; jumlah record besar/traffic produksi tinggi belum dibenchmark. Retensi aktivitas admin tidak menghapus seluruh klaim dan order lama, sehingga pertumbuhan data perlu dipantau.

## 9. Keamanan dan kualitas kode

Sebelas tes keamanan meliputi akses admin, hash/password salah, cookie palsu, logout, brute force, CSRF, metode/content-type, JSON rusak/oversize, konflik penerbitan ulang, indeks unik dan rollback. Harga/qty dari browser tidak dipercaya untuk perhitungan akhir. Tes backend juga memeriksa traversal path, tipe bukti, stream oversize dan respons storage gagal.

`npm audit`: **0 kerentanan yang diketahui** pada lockfile yang diperiksa, 190 dependency total. `npm outdated` tidak melaporkan paket yang tertinggal. Ini tidak menjamin bebas seluruh kerentanan. Tidak ada dependency baru yang ditambahkan selama audit ini.

Pemindaian diff dan file baru tidak menemukan nilai rahasia dari `.env`. Secret tidak dimasukkan ke bundle publik atau laporan. Pemeriksaan syntax/aset mencakup 44 file JavaScript, sembilan halaman, ID HTML unik dan aset 39 produk. Build produksi lokal berhasil.

Scan 215 file `dist` juga tidak menemukan nilai rahasia konfigurasi. Smoke sembilan halaman mencatat **0 console error, 0 request gagal dan 0 respons lokal HTTP 4xx/5xx**; external Maps/font distub sebagaimana batas di bawah. Kegagalan jaringan yang sengaja disimulasikan dalam tes negatif tetap diperiksa perilaku pemulihannya.

Warning alat yang terlihat: konflik `NO_COLOR`/`FORCE_COLOR` pada runner hanya terkait format output. Pemeriksaan Neon juga menghasilkan pemberitahuan `pg` tentang perubahan interpretasi alias SSL pada versi mayor mendatang; konfigurasi SSL tidak dimatikan dan koneksi baca saja berhasil. Ini bukan kegagalan tes, tetapi perlu diperiksa jika kelak menaikkan versi mayor `pg`.

## 10. File yang diubah

- `js/vouchers.js`: normalisasi pilihan antar tab dan pembaruan status setelah timer berakhir.
- `js/app.js`: fallback foto produk gagal dimuat.
- `css/voucher-ui.css`: pembungkusan teks panjang pada admin.
- `tests/final-quality.spec.mjs`: tujuh regresi tambahan untuk masalah di atas, navigasi dan waktu QRIS.
- `tests/helpers.mjs`: geometri voucher/admin ikut diperiksa.
- `tests/responsive.spec.mjs`: tambah 393 px dan batas breakpoint.
- `tests/reseller.spec.mjs`, `tests/voucher-live.spec.mjs`, `tests/voucher-ui.spec.mjs`: tambah 393 px pada matrix terkait.
- `playwright.config.mjs`: tambah emulasi iPad WebKit.
- `scripts/test-payment-upload.mjs`: isolasi database fixture.
- `scripts/test-storefront-ui.mjs`: tunggu UI/path tujuan, tanpa bergantung pada iframe eksternal.
- Laporan ini dan catatan audit voucher diperbarui setelah hasil akhir tersedia.

Tidak ada perubahan schema, konfigurasi environment pengguna, harga, API pembayaran atau dependency aplikasi.

## 11. Batas verifikasi dan risiko tersisa

1. Android/iPhone/iPad merupakan emulasi. Safari macOS/iOS, notch nyata, keyboard perangkat, kamera/galeri perangkat dan pembaca layar fisik belum diuji. Microsoft Edge sebagai aplikasi terpisah tidak tersedia.
2. Matrix memakai server lokal dan PGlite; logika yang sama diuji terpisah pada PostgreSQL native. Neon hanya diperiksa baca saja. Checkout hosting Netlify dengan data nyata, storage Blobs nyata dan jadwal cron produksi belum diuji pada revisi ini.
3. Font/Google Maps eksternal distub pada tes browser supaya regresi deterministik. Iframe Maps sebagai layanan eksternal dan toolbar Netlify preview bukan bukti kelulusan matrix lokal. Catatan keterbatasan WebKit/toolbar preview terdahulu di `VOUCHER-AUDIT.md` tetap berlaku.
4. Tidak ada INP/Core Web Vitals dari pengunjung nyata, uji jaringan seluler fisik atau stress besar terhadap hosting. Bukti transfer tetap diperiksa admin karena QRIS statis; membuka draft WhatsApp tidak membuktikan pesan sudah dikirim.
5. Batas pelanggan tetap identitas browser; browser lain/incognito dapat mempunyai identitas baru. Ini aturan yang sudah disepakati, bukan login pelanggan baru.
6. Data Neon yang sudah ada sengaja dipertahankan. Permintaan membersihkan data sebelum rilis harus dilakukan terpisah setelah database target dipastikan; audit ini tidak memberi izin reset produksi.
7. LCP mobile lab masih 2,99–3,56 detik. Ini peluang optimasi yang tersisa, bukan klaim semua Core Web Vitals sudah baik. Skor performa 90/93 tidak menggantikan pengukuran traffic nyata. Load/read seluruh state voucher juga perlu dipantau ketika data jauh lebih besar daripada benchmark QA.

## 12. Kesiapan rilis

**READY FOR RELEASE REVIEW** berdasarkan 824 verifikasi akhir yang lulus, build berhasil, matrix delapan profil tanpa retry/skip, backtest PostgreSQL native, inspeksi screenshot serta pemeriksaan security/dependency.

Perbaikan sudah berada di working tree lokal dan dapat ditinjau. Sebelum operator benar-benar merilis, konfigurasi production Netlify/Neon perlu dipastikan memakai environment yang benar, keputusan pembersihan data dilakukan terpisah, lalu smoke alur hosting/Blobs/cron dan perangkat nyata dilaksanakan pada lingkungan yang diizinkan. Audit ini tidak mengubah environment production.

Tidak ada push, commit baru, merge, deploy, publish, reset database produksi, pembayaran nyata atau pengiriman pesan WhatsApp selama audit. Cluster PostgreSQL QA dan fixture browser sudah dihentikan setelah selesai; bukti fixture dipertahankan dalam `.data` yang diabaikan Git. Laporan terdahulu adalah catatan historis; laporan ini mencerminkan verifikasi terbaru.

## 13. Bukti dan perintah pengulangan

Ringkasan mesin: `.data/audit/final-20261013/final/verification-summary.json` (termasuk hash sumber yang diperiksa). Hasil browser: `final/browser-results.json`, `final/browser-summary.json` dan `final/browser-report/index.html`. Bukti database: `database/native-*.log` dan `database/integrity.json`. Screenshot/trace awal tetap berada di direktori putaran terkait.

Gate lokal dapat diulang dengan:

```bash
npm run check
npm run build
npm run test:vouchers
npm run test:backend
npm run test:upload
npm run test:ui
npm run test:e2e
npm run audit:performance
git diff --check
```

Tes browser/upload memakai fixture QA terisolasi. Tes PostgreSQL native memerlukan database khusus bernama `voucher_qa_…` melalui `VOUCHER_TEST_DATABASE_URL`; test menolak nama database lain. Jangan mengganti koneksi fixture dengan database production. Pengujian setelah rilis dan perangkat fisik merupakan gate operator tersendiri yang belum dilaksanakan dalam pekerjaan ini.
