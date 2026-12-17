# Audit akhir sistem voucher — Dimsum Busipit

Audit dilakukan pada proyek yang sudah ada, memakai data terisolasi. Pengujian logika, browser dan perangkat emulasi diselesaikan pada 12 Oktober 2026 UTC; pengukuran performa terakhir dicatat di bawah. Dokumen konfigurasi: [VOUCHER-SYSTEM.md](VOUCHER-SYSTEM.md).

## 1. Analisis proyek

Storefront HTML/CSS/JavaScript, katalog 39 produk, lima halaman pelanggan, server Node lokal dan Netlify Functions. Foto bukti memakai penyimpanan yang sudah ada; voucher memakai PostgreSQL. Tidak ada login pelanggan. Panel admin asli membutuhkan autentikasi server. Dua halaman preview tetap terpisah dan hanya memuat contoh.

Tambahan runtime: `pg`. PGlite digunakan untuk development/pengujian. Logic frontend dan server menggunakan katalog yang sama melalui ekspor build. Skema ditambahkan lewat migrasi, bukan penggantian database. Tidak ada TypeScript atau konfigurasi lint khusus; pemeriksaan sintaks/aset adalah gate yang tersedia.

## 2. Fitur yang diselesaikan

- Lima manfaat voucher, syarat produk/pack/nilai/wilayah, masa distribusi dan durasi setelah klaim.
- Identitas browser bertanda tangan; klaim/pemakaian dan kuota tersimpan server.
- Admin login, rancangan persisten, simulasi katalog asli, edit/hapus, generate massal, kuota dan penghentian klaim.
- Penerbitan kode berulang memiliki ID berbeda; penerbitan yang menerima klaim tidak boleh ambigu.
- Maksimal dua voucher produk + satu ongkir; batas pack dan nominal untuk seluruh penggunaan voucher pada order.
- Integrasi reseller Rp3.000/Rp2.000 tanpa pengurangan ganda pada pack yang sama.
- Hadiah acak server, kuota per periode, satu kesempatan per kampanye/periode dan retry tanpa undian kedua.
- Reservasi QRIS lima menit, COD, konfirmasi atomik, retry, riwayat, dan buka ulang pesan WhatsApp yang sama.
- Upload bukti opsional tetap maksimal file pilihan 10 MB; QRIS statis dan admin WhatsApp resmi tetap digunakan.

## 3. Masalah ditemukan, penyebab dan perbaikan

| Temuan yang direproduksi | Penyebab | Perbaikan dan verifikasi |
|---|---|---|
| Voucher seri Siomay tidak dialokasikan ke produk lain setelah Ayam dimenangkan voucher khusus | Scoring SKU menghabiskan batas global terlalu awal | Scoring terpisah, alokasi global; backtest dua voucher dan batas pack |
| Voucher lain terblokir pada SKU yang sama sekali belum mendapat potongan setelah voucher luas kehabisan batas pada SKU lain | Pemilihan pemenang menganggap budget masih tersedia | SKU yang belum ditanggung dapat memilih voucher lain dengan budget sisa; SKU yang sudah ditanggung tetap tidak boleh ditumpuk; tes pack/cash cap |
| Pilihan ongkir hilang saat mengisi wilayah | Respons quote lama memakai wilayah kosong | Snapshot konteks dan penanda request terbaru; tetap pilih voucher saat wilayah belum diisi; perjalanan COD ongkir diuji |
| Tombol Pakai bisa kehilangan klik saat wallet sedang diperbarui | Respons refresh mengganti elemen saat interaksi berlangsung | Status loading dan kontrol dinonaktifkan sampai daftar siap; tes respons wallet ditunda, nominal Rp168.000 tetap diterapkan |
| Retry setelah koneksi konfirmasi putus terhalang | Cooldown klik lama masih aktif setelah kegagalan | Reset cooldown ketika gagal; tes offline dan respons konfirmasi yang sengaja hilang |
| WebKit melaporkan error request voucher saat berpindah halaman | Fetch dibatalkan browser sebelum handler pagehide | Abort pada beforeunload/pagehide, pulihkan saat pageshow; eksperimen 12 siklus navigasi menghasilkan 10 error sebelum handler tambahan dan 0 setelahnya; regresi lintas halaman tetap mengumpulkan pageerror |
| Bar voucher menyebabkan konten beranda bergeser | Elemen ditambahkan setelah layout awal | Bar ada di HTML awal; promo dinamis ditempatkan setelah hero; diukur kembali dengan Lighthouse |
| Header HP terdesak oleh tombol wallet | Tombol ditambahkan di luar area aksi navigasi | Wallet dipindah ke aksi menu; tombol utama juga tersedia di bar beranda/checkout; screenshot dan pemeriksaan responsive |
| Menu mobile tertutup masih terdeteksi terlihat oleh engine tertentu | Hanya opacity/pointer-events/inert, tanpa visibility | visibility hidden untuk menu inert; kontrol terlihat tetap diuji tanpa force-click |
| Login admin yang benar ikut menghabiskan batas gagal | Semua percobaan menambah penghitung tanpa reset | Login benar mereset penghitung; 10 login benar berhasil, 8 gagal berikutnya tetap membatasi percobaan |
| Logout hanya menghapus cookie | Token yang disalin tetap dapat dipakai sampai habis waktu | Sesi dicatat dan dicabut server; pemakaian cookie lama setelah logout ditolak |
| Generate ulang rancangan lewat request lain berpotensi gagal/duplikat | Key batch berbeda pada aksi serentak | ID sumber rancangan pada penerbitan; dua generate merujuk hasil yang sama; edit rancangan yang sudah diterbitkan ditolak |
| Kuota penerbitan lama bisa dibuka sehingga kode menjadi ambigu setelah reissue | Pembukaan kuota tidak memeriksa penerbitan lain | Penjagaan konflik saat kuota/status berubah; tes keamanan |
| Simulasi besar terpotong ke 99 pack walau ada beberapa produk | Pembuatan baris demo hanya satu produk | Demo mengikuti kapasitas produk/varian, batas 99 per baris dan batas order; biaya ditandai batas atas; tes 99/150 pack dan kondisi di bawah reseller |
| Belanja berikutnya dengan isi yang sama membuka order lama | Key idempotensi client terus dipakai sesudah selesai | Klik ulang cepat memakai order sama; pembelian selanjutnya setelah selesai memakai referensi baru; tes COD identik dan fallback randomUUID |
| Snapshot QRIS lama masih tertinggal setelah COD selesai | Pembersihan lama hilang saat menghubungkan konfirmasi server | Hapus snapshot pending setelah COD terkonfirmasi; riwayat order tetap disimpan server |

Fixture tes lama diperbarui agar menunggu konfirmasi server, menjalankan backend/database terisolasi dan memulai keadaan kosong secara eksplisit. Perbandingan nominal menormalkan spasi format mata uang tanpa mengubah nilainya. Selector dialog dibuat spesifik. Screenshot dokumen yang melebihi batas engine ditangkap sebagai viewport; ini tidak menghapus pengujian layout/interaksi. Hasil gagal dari putaran awal tetap tersimpan di `.data/audit/history`.

## 4. Pengujian logika, keamanan dan persistensi

- **76 tes Node lulus**: 64 backtest BT-01–BT-64, 11 tes keamanan/perhitungan tambahan, 1 tes restart/persistensi.
- **64 backtest lulus ulang pada PostgreSQL 16.15 asli**, memakai database QA tersendiri.
- **11 tes keamanan tambahan lulus pada PostgreSQL asli**.
- **2 tes konkurensi dengan dua pool PostgreSQL independen lulus**: 30 klaim serentak untuk jatah terakhir menghasilkan satu pemenang; 30 konfirmasi serentak menghasilkan satu pencatatan/pesan.
- **5 tes backend upload/storage/traversal lulus**.
- **47 skenario upload lulus**, termasuk file tepat 10 MB, batas lebih dari 10 MB, format foto, kompresi, retry, kegagalan opsional, QRIS/COD dan validasi form.
- **8 kelompok tes UI storefront lama lulus**, termasuk tujuh profil perangkat dan pembaruan katalog; tidak ada exception browser yang tidak ditangani.
- Bundle function esbuild berhasil, sekitar **63,7 KB**, dengan `pg` sebagai paket runtime. Handler bundle diuji dengan `NETLIFY=true` dan PostgreSQL asli: login, cookie, generate, klaim, harga server Rp168.000, konfirmasi ulang dan riwayat lulus. Modul PGlite/WASM lokal tidak dibundel ke function tersebut.

Hasil per BT memuat fixture awal, clock, jumlah record, kode aksi, nilai expected/actual dari assertion nyata, status, dan error bila gagal. Lihat `.data/audit/vouchers/backtests.json` dan `backtests-postgresql.json`. Logic bisnis tidak dimock; waktu dan undian dikendalikan supaya replay dapat diulang. WhatsApp dan layanan eksternal ditahan agar tidak mengirim pesan/pembayaran nyata.

## 5. Hasil responsive dan browser

**303 tes E2E lulus, 0 gagal, 0 skipped, 0 flaky** pada putaran akhir. Tidak ada retries otomatis yang menyembunyikan hasil.

| Konfigurasi | Lulus | Gagal |
|---|---:|---:|
| Chromium desktop | 63 | 0 |
| Firefox desktop | 63 | 0 |
| WebKit desktop | 63 | 0 |
| Android Chrome, emulasi Pixel 7 | 38 | 0 |
| iOS Safari, emulasi iPhone 13 | 38 | 0 |
| Google Chrome terpasang | 38 | 0 |

Suite penuh mencakup tes lama storefront/reseller/mobile, responsive, preview yang terpisah, dan sembilan alur voucher asli. Tes aktif mengumpulkan uncaught browser errors; error jaringan yang diuji ditangani aplikasi. Putaran sebelumnya yang gagal/diinterupsi untuk memperbaiki masalah tetap tercatat pada arsip, bukan dianggap lulus.

Ukuran yang diperiksa: **320, 360, 375, 390, 412, 430, 600, 768, 820, 1024, 1280, 1366, 1440 dan 1920 px**. Lebar antara breakpoint juga diuji: 359, 520, 575, 576, 767, 900, 991, 992, 1100, 1199 dan 1200 px pada suite terkait. Landscape/tinggi viewport pendek: 844×390, 740×320 dan 390×300.

Pemeriksaan mencakup overflow, posisi elemen, touch target, data form, navigasi, modal, produk/varian, keranjang, reseller, voucher, QRIS, upload, COD, storage/refresh, tab kedua, respons API hilang dan riwayat. Popup maksimal 360 px/440 px; tiga kartu ringkas muat pada viewport 390 px. Syarat tampil terpisah. Screenshot penting diperiksa secara visual, termasuk wallet 390 px dan QRIS dengan total Rp168.000.

Browser yang tersedia: Chromium, Firefox, WebKit, Google Chrome terpasang; Android Chrome dan iOS Safari memakai emulasi Pixel 7/iPhone 13. **Tidak ada HP fisik, Safari aplikasi macOS/iOS, atau Microsoft Edge terpisah yang diuji.** Keyboard OS/notch nyata dan kondisi perangkat kelas menengah belum diverifikasi di perangkat fisik. Pemeriksaan axe WCAG A/AA pada storefront, wallet dan form admin lulus pada suite terkait; ini bukan sertifikasi aksesibilitas lengkap.

## 6. Performa

Hasil akhir Lighthouse mobile lokal, dijalankan sendiri setelah tes browser selesai:

| Halaman | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT | Payload |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Beranda | 94 | 100 | 100 | 100 | 2,93 detik | 0,00145 | 8,5 ms | 1,54 MB |
| Katalog | 91 | 100 | 100 | 100 | 3,41 detik | 0 | 4 ms | 0,96 MB |

Pada pengukuran awal integrasi voucher, CLS beranda **0,12073** dan Lighthouse menunjuk perpindahan hero. Setelah bar dirender dalam HTML awal, CLS akhir **0,00145**. Angka LCP masih menunjukkan ruang untuk optimasi; hasil ini bukan jaminan performa pada semua HP/jaringan.

Pengukuran yang sempat berjalan bersamaan dengan E2E mengalami perebutan CPU dan tidak digunakan sebagai angka akhir. Kolom `before` pada `performance-summary.json` berasal dari audit proyek sebelumnya, sebelum beberapa perubahan/optimasi lain; tidak diperlakukan sebagai benchmark terkontrol untuk fitur voucher saja.

Lighthouse menggunakan server lokal dan throttling mobile simulasi. Ini bukan pengukuran INP/Core Web Vitals dari pelanggan nyata. Pengukuran akhir dijalankan setelah browser test selesai supaya perebutan CPU tidak mencemari hasil. Tidak ada klaim bahwa biaya atau waktu function production sudah diukur.

Timer wallet/QRIS memakai clock server yang diteruskan dengan `performance.now()`, bukan polling API per detik. Quote wilayah didebounce. Katalog server dibundel dari data yang sama saat build; migrasi yang sudah diterapkan tidak mengulang DDL pada setiap koneksi baru.

## 7. Gate akhir dan bukti

- `npm run build`: berhasil.
- `npm run check`: berhasil, 42 file JavaScript, 8 halaman HTML dan 39 produk.
- `git diff --check`: berhasil.
- `npm audit`: tidak menemukan vulnerability pada dependency yang terpasang; tidak menggantikan audit seluruh kode.
- `npm run test:vouchers`: 76/76 lulus.
- `npm run test:backend`: 5/5 lulus.
- `npm run test:upload`: 47/47 lulus.
- `npm run test:ui`: 8 kelompok hasil lulus.
- Suite E2E enam konfigurasi: 303/303 lulus.
- PostgreSQL asli: 64 backtest + 11 keamanan + 2 konkurensi lulus.
- Function bundle dan smoke test PostgreSQL: berhasil.
- Lint khusus/TypeScript: tidak dijalankan karena proyek tidak mempunyai konfigurasi tersebut. Pemeriksaan sintaks/aset dijalankan.

Artefak lokal:

- `.data/audit/playwright-results.json`, `playwright-report/` dan `history/`.
- `.data/audit/after/screenshots/` untuk visual.
- `.data/audit/vouchers/` untuk backtest, log keamanan/PostgreSQL/konkurensi/bundle.
- `.data/upload-test-results/report.json`, `.data/ui-test-results/report.json`.
- `.data/audit/performance-summary.json` dan Lighthouse JSON.

Fixture pengujian memakai database terisolasi. Pada 13 Oktober, migrasi aditif juga dijalankan pada database utama Neon yang baru dibuat, sebelum berisi data pelanggan; fixture QA tidak dimasukkan ke database utama. Pada tahap pengujian ini belum ada commit/push/deploy; persiapan Git berikutnya dicatat di bagian 12.

## 8. Batas dan hal yang belum diverifikasi

1. Database Neon online, migrasi versi 2, koneksi dari backend lokal dan function Netlify preview telah diverifikasi. Login asli lokal maupun preview berhasil menurut pengujian pemilik. Alur penerbitan/klaim/checkout dengan fixture pada hosting preview masih perlu diuji; rincian pembaruan pada bagian 15.
2. TLS/pooling ke Neon telah diuji dari Node lokal, termasuk database uji terisolasi. Function Netlify preview sudah merespons API valid. LCP mobile lokal tercatat 2,93/3,41 detik pada audit sebelumnya, sehingga masih perlu pengukuran lingkungan hosting. WebKit emulasi hosting memiliki kendala page crash yang dibahas pada bagian 15; ini tidak terjadi pada tes fixture lokal.
3. Harga, kuota, klaim dan pemakaian server dilindungi; identitas tetap per browser, bukan satu manusia. Cookie yang dihapus/browser lain menjadi pemilik baru.
4. QRIS statis tidak memastikan uang masuk. Admin memverifikasi pembayaran dan ongkir; pembayaran setelah waktu reservasi habis memerlukan penanganan manual.
5. Nama wilayah dicocokkan sebagai teks, tidak membuktikan alamat/kota. Voucher gratis ongkir tanpa batas mengikuti keputusan admin.
6. Beberapa kampanye memberi kesempatan per kampanye/periode. Gunakan satu kampanye untuk satu kesempatan total mingguan. Kemenangan tidak dijamin.
7. Penyimpanan memakai kunci transaksi bersama dan membaca kumpulan record. Telah diuji race 30 request, **belum diuji throughput tinggi atau sejarah jutaan record**. Tidak ada klaim beban skala besar.
8. Kebijakan retensi/backup order dan data kontak pada database online belum disetel. Pemilik memilih Neon Free; pemakaian kuota bulanan oleh pelanggan nyata belum diukur.
9. Perubahan katalog lintas deployment ketika checkout lama masih aktif belum diuji sebagai migrasi harga. Snapshot tidak valid ditolak dan pelanggan dapat memeriksa ulang pesanan.
10. Pengujian perangkat fisik dan pengukuran INP lapangan belum tersedia. Fonnte dan QRIS dinamis tidak diterapkan sesuai instruksi.

## 9. Kesiapan akhir

**Implementasi, koneksi Neon dan login admin preview sudah tersedia. Belum dinyatakan siap diaktifkan pada production.** Database telah dimigrasikan; langkah sebelum aktivasi yang masih wajib adalah verifikasi alur penerbitan/klaim/checkout pada hosting preview, kemudian deploy production setelah izin pemilik. Hasil uji tambahan dan kegagalan awal yang ditemukan dicatat pada bagian pembaruan di bawah.

Website publik tidak diubah/deploy dalam sesi ini. Desain ringkas pelanggan dan alur QRIS/COD dipertahankan; pelanggan tetap tanpa login. Batas lingkungan dan skala pada bagian 8 tetap berlaku meskipun tes lokal lulus.

Panduan pengaturan rahasia/database dan langkah migrasi terdapat di [VOUCHER-SYSTEM.md](VOUCHER-SYSTEM.md). Tidak perlu mengirim password/koneksi rahasia melalui chat. Pelanggan tetap tidak membutuhkan akun/login.

## 10. Perbaikan popup dan koneksi — 13 Oktober 2026 WIB

- Terulang: kegagalan request tampil sebagai `Failed to fetch`; pesan native browser masuk langsung ke popup. Dua tes baru gagal sebelum perbaikan dengan pesan tersebut.
- Tips permanen batas penumpukan dan instruksi pada empty state dihapus. Batas penumpukan server tetap berlaku; popup kosong kini hanya menyebut belum ada voucher aktif.
- Kesalahan jaringan dinormalisasi menjadi pesan singkat pelanggan. Kesalahan kode/syarat dari server tetap ditampilkan. Inisialisasi yang gagal dapat dicoba ulang pada aksi berikutnya tanpa refresh; retry memakai satu promise bersama, tidak memakai polling.
- **33/33 tes voucher lulus**, tanpa retry otomatis, pada Chromium desktop, Android Chrome emulasi dan iOS Safari/WebKit emulasi. Cakupan termasuk klaim, harga, QRIS, COD, admin, undian, dua tab, konfirmasi dengan respons hilang, aksesibilitas, popup lintas ukuran, jaringan terputus dan pemulihan. Matriks 303 tes pada bagian sebelumnya merupakan audit sebelum perubahan ini; tidak dijalankan ulang seluruhnya.
- `npm run check` dan `git diff --check` lulus; build production dijalankan oleh server fixture E2E.
- Website lokal 5500 mengembalikan API 404 dan backend 5501 sebelumnya tidak berjalan. Setelah menjalankan backend, bootstrap dan wallet HTTP 200. Pemeriksaan browser pada integrasi Live Server 5500 → backend 5501 lulus pada lebar 320, 390 dan 1440; tidak ada overflow popup atau exception JavaScript. Screenshot: `.data/audit/vouchers/popup-cleanup/`.
- Ketersediaan Netlify Database diperiksa melalui dokumentasi resmi: hanya paket berbasis kredit. Akun pada screenshot pemilik memakai Free Legacy. Pada tahap pemeriksaan popup ini database online belum disediakan; tahap Neon berikutnya tercatat di bagian 11. Paket Netlify tidak diganti dan tidak ada deploy.

## 11. Koneksi Neon dan pengujian online — 13 Oktober 2026

### Konfigurasi dan isolasi data

- Empat variabel privat lokal diperiksa formatnya tanpa mencetak nilainya. `.env` diabaikan Git, berizin `600`, dan permintaan HTTP ke file tersebut menghasilkan 404 pada port 5500 maupun 5501.
- Koneksi TLS PostgreSQL Neon berhasil; migrasi database utama sampai versi 2 berhasil. Backend lokal 5501 sudah memuat koneksi online. Variabel Netlify sudah diisi menurut pemilik, tetapi runtime Netlify belum diverifikasi.
- Seluruh fixture logic/security/browser memakai database QA sementara terpisah dari database utama `neondb`. Database QA buatan sesi ini dihapus setelah tes dan jumlah yang tersisa diperiksa ulang. Sesi admin dari login pemilik pada database utama tetap dipertahankan.

### Hasil dan siklus perbaikan

| Pemeriksaan | Hasil akhir | Bukti |
|---|---|---|
| Logic voucher pada Neon | 64/64 lulus | `.data/audit/vouchers/neon/backtest.log` |
| Keamanan pada Neon | 11/11 lulus | `.data/audit/vouchers/neon/security.log` |
| Race klaim dan konfirmasi pada Neon | 2/2 lulus setelah perbaikan | `.data/audit/vouchers/neon/concurrency.log` |
| Alur browser dengan Neon | 12/12 lulus; tanpa retry | `.data/audit/vouchers/neon/browser.log`, `final-browser-results.json` |
| Regresi Node pada kode setelah perbaikan pool | 76/76 lulus | suite `npm run test:vouchers` |
| Wallet aktual melalui Live Server | 320, 390, 1440 px lulus; tanpa overflow atau exception | `.data/audit/vouchers/neon/connected-wallet-*.png` |
| Login admin asli | Pemilik menguji dua password salah ditolak dan satu benar berhasil | Konfirmasi pemilik; password asli tidak diminta |

- **Kegagalan awal konkurensi:** 30 konfirmasi bersamaan menghabiskan batas tunggu pool 10 detik. Batas tunggu koneksi/antrean dinaikkan menjadi 30 detik, dengan jumlah koneksi tetap maksimal 3. Pengujian ulang nyata menghasilkan satu pemenang dari 30 klaim untuk jatah terakhir, dan satu konfirmasi/pesan yang sama dari 30 konfirmasi order. Log kegagalan awal tetap disimpan sebagai `first-concurrency.log`.
- **Kegagalan awal browser:** batas waktu lokal (45 detik per tes, 8 detik per assertion) terlalu pendek untuk banyak request berurutan laptop ke Neon Ohio. Putaran pertama mencatat 11 gagal dan 1 diinterupsi. Request yang diperiksa selesai 200 tetapi beberapa assertion mendahului respons. Trace dan laporan awal tetap disimpan di `first-browser-artifacts/`, `first-browser.log`, dan `first-browser-results.json`.
- Profil QA remote terpisah ditambahkan: hanya dapat dipakai pada database bernama `voucher_qa_*`, batas tes 240 detik dan assertion 30 detik, tanpa retry. Batas lokal tetap sama. Empat alur yang sama diuji ulang pada Chromium, Android Chrome emulasi dan iOS Safari/WebKit emulasi: QRIS dan riwayat, klaim ongkir/COD, admin generate/pause, serta dua tab dan retry respons konfirmasi hilang. Semua 12 lulus. Ini penyesuaian batas pengujian jaringan remote, bukan klaim peningkatan kecepatan aplikasi.
- Fixture browser dimulai sebelum perubahan timeout pool; perbaikan burst pool diverifikasi terpisah dengan dua tes race Neon dan 76 tes Node pada kode terbaru. Tidak ada tes gagal yang dinonaktifkan. Matriks 303 tes sebelumnya tetap hasil historis dan tidak dijalankan ulang seluruhnya pada tahap koneksi ini.
- Pemeriksaan akhir `npm run check` lulus (42 file JavaScript, 8 halaman, 39 produk), `npm run build` berhasil, dan `git diff --check` bersih. Pemeriksaan ulang database mencatat 0 database QA sementara buatan sesi ini yang tersisa.

### Langkah hosting yang masih diperlukan

Koneksi online dari komputer lokal sudah terbukti. Ini belum membuktikan koneksi dari Netlify Functions. Sebelum production diaktifkan, verifikasi deployment preview dengan koneksi database QA sendiri dan kredensial khusus preview, lalu uji alur checkout/admin di hosting. Tidak ada deploy pada tahap ini. Perangkat fisik, latensi function Netlify dan pemakaian kuota pelanggan bulanan belum diukur.

## 12. Persiapan branch Git untuk preview — 13 Oktober 2026

- Pemilik telah membuat branch Neon `voucher-preview` dan memperlihatkan kolom koneksi Deploy Previews. Password yang terlihat pada screenshot diarahkan untuk diganti; penggantian dan koneksi runtime belum diverifikasi dari sisi Netlify.
- Kode disiapkan pada branch Git lokal `voucher-preview`, terpisah dari `main`, untuk dipublikasikan sebagai Pull Request. Akses repository melalui Git terminal belum terautentikasi; langkah publish memerlukan akun GitHub pemilik.
- Pemeriksaan sebelum commit: `npm run check` lulus, 76/76 tes voucher lokal lulus tanpa skip/retry, `npm run build` berhasil. Pemindaian calon file Git terhadap nilai rahasia di `.env` tidak menemukan kecocokan; `.env` tidak dilacak.
- Belum ada push, Pull Request, merge, ataupun deployment yang dilakukan pada tahap ini.

## 13. Pemeriksaan Deploy Preview #1 — 13 Oktober 2026

- Pemilik mempublikasikan branch Git dan membuat Pull Request #1. Screenshot menunjukkan Deploy Preview #1 berhasil untuk commit `caa9d9c`; production masih menunjuk commit `6948acf` sebelumnya.
- URL yang diuji: `https://deploy-preview-1--dimsumbusipit.netlify.app`. Homepage dan `admin-voucher.html` menghasilkan HTTP 200. Bootstrap dan session API menghasilkan HTTP 503 dengan kode `SETUP` dan pesan `Sistem voucher belum dikonfigurasi.`. Bukti: `.data/audit/vouchers/netlify-preview-1/initial-connectivity.json`.
- Berdasarkan guard `secret()` pada kode server, respons ini terjadi jika `VOUCHER_SESSION_SECRET` belum tersedia sebagai string atau kurang dari 32 karakter. Guard berjalan sebelum membuka database. Karena itu hasil ini tidak membuktikan koneksi Neon salah ataupun benar.
- Perbaikan yang diperlukan berada pada konfigurasi Netlify: setel `VOUCHER_SESSION_SECRET` untuk konteks **Deploy Previews**, dengan scope **Functions**, lalu jalankan ulang deployment preview yang sama agar variabel terbaru dimuat. Pastikan tiga variabel lain juga tersedia pada konteks/scope tersebut.
- Login online dan alur voucher belum dinyatakan lulus. Tidak ada klaim, order, pembayaran, pesan WhatsApp, merge, atau perubahan production yang dilakukan saat pemeriksaan ini.

## 14. Pemeriksaan ulang setelah pengisian variabel preview — 13 Oktober 2026

- Pemilik menyatakan keempat variabel sudah diisi, lalu mengonfirmasi bahwa **Retry deploy belum dijalankan setelah penyimpanan tersebut**. Netlify Functions memakai nilai variabel pada saat deployment; nilai baru perlu deployment baru agar diterapkan.
- Pemeriksaan ulang homepage/admin HTTP 200; bootstrap, session, wallet dan admin masih HTTP 503 `SETUP`. Hasil ini terjadi sebelum retry, sehingga konfigurasi baru belum dapat dinyatakan salah atau benar. Bukti: `.data/audit/vouchers/netlify-preview-1/recheck-connectivity.json`.
- Popup diuji pada Chromium lebar 320/390 dan WebKit 390 px: muat di layar, tanpa horizontal overflow atau uncaught JavaScript errors. Pemeriksaan awal desktop memakai `networkidle` melebihi 45 detik; kegagalan disimpan. Pengujian ulang desktop 1440 px memakai DOMContentLoaded dan menunggu popup/status aktual berhasil, tanpa overflow atau exception. Keduanya tercatat di `current-ui-checks.json`; screenshot tersimpan di direktori yang sama.
- Hasil tampilan tersebut bukan hasil lulus alur voucher. API masih menghalangi login, klaim dan checkout; koneksi database dari hosting belum terverifikasi. Tidak ada fixture voucher/order, pesan WhatsApp atau pembayaran yang dibuat.
- Langkah berikutnya bagi pemilik: buka detail Deploy Preview #1, jalankan Retry deploy, tunggu sukses; setelah itu endpoint dan alur online perlu diperiksa ulang.

## 15. Preview berhasil tersambung dan indikator admin — 13 Oktober 2026

### Hasil setelah retry pukul 10:08 WIB

- Homepage dan admin HTTP 200; bootstrap, session dan wallet HTTP 200. API admin anonim menghasilkan HTTP 401 `AUTH`, sesuai aturan akses. Koneksi function Netlify ke PostgreSQL berhasil. Pemilik kemudian mengonfirmasi login admin asli pada preview berhasil. Bukti HTTP: `.data/audit/vouchers/netlify-preview-1/after-retry-connectivity.json`.
- Chromium pada hosting: popup kosong lebar 320/390/1440 tanpa overflow/error; quote 4 Ayam Rp148.000, 5 Ayam Rp170.000 dan 3 Ayam + 2 Udang Keju Rp176.000 benar. Harga palsu dari browser tidak mengubah total server. Form wajib kosong mencegah order, admin anonim hanya menampilkan login. Bukti: `healthy-browser-checks.json` pada direktori preview.
- WebKit emulasi pada hosting mengalami `page crash` saat pemeriksaan quote. Kegagalan asli dipertahankan dalam `healthy-browser-checks.json`, `webkit-after-retry-retest.json` dan `webkit-compatible-retest.json`. Pengujian isolasi dengan library kompatibilitas Arch yang sama: tanpa filter, quote pertama berhasil lalu page crash; ketika hanya script preview Netlify `/.netlify/scripts/cdp` diblokir, quote 4/5 pack berhasil tanpa crash. Ini menunjuk script tambahan preview sebagai kemungkinan pemicu, bukan bukti Safari perangkat asli bebas masalah. Bukti: `webkit-toolbar-isolation-valid.json` dan log browser terkait. Tidak ada script produk atau pengaturan Netlify yang diubah untuk menyembunyikan kegagalan.
- Hosting belum diuji dengan voucher/order QA yang diterbitkan melalui admin. Tidak ada pembayaran, pesan WhatsApp nyata, merge atau publish production.

### Badge koneksi admin

- Ditambahkan badge ringkas hijau untuk respons server normal, merah untuk permintaan lambat (4 detik), offline, kegagalan server dan sesi berakhir. Status tersedia pada login dan panel; tidak hanya mengandalkan warna. Request tetap memakai autentikasi/validasi yang sama.
- Badge memakai request admin yang sudah ada. Tidak ada interval polling. Browser yang kembali online hanya melakukan satu pemeriksaan sesi. Guard urutan request dan perubahan kondisi internet mencegah respons lama menimpa status baru.
- Putaran awal dua tes baru gagal pada enam konfigurasi. Penelusuran trace menunjukkan pemeriksaan trafik diam masih menghitung simulasi harga yang dijadwalkan ketika field kehilangan fokus; tes diperbaiki dengan menunggu respons tersebut selesai sebelum mengukur kondisi diam. Tes pemulihan lambat memakai argumen `page.unroute` yang keliru, sehingga mock keterlambatan tetap aktif; handler sekarang dilepas menggunakan referensi fungsi yang benar. Tidak ada perubahan produk atau test skip untuk menutup kegagalan. Laporan/trace awal dan kedua tetap disimpan di `.data/audit/vouchers/admin-connection/`.
- Setelah koreksi test: **18/18 lulus tanpa retry** pada Chromium, Firefox, WebKit, Android Chrome emulasi, iOS Safari emulasi dan Google Chrome. Mencakup login/generate/pause, server 503, offline/pemulihan, keterlambatan dan pemulihan, rancangan tidak berubah oleh simulasi, trafik diam, serta layout lebar 320/390/600/820/1440. Bukti: `six-browser-results.json`; screenshot tersimpan pada `.data/audit/after/screenshots/<project>/admin-server-connected.png` dan `admin-server-slow.png`.
- Regresi lengkap suite voucher live terbaru: **39/39 lulus tanpa skip/retry** pada Chromium, Android Chrome emulasi dan iOS Safari/WebKit emulasi. Meliputi QRIS, COD, admin, riwayat, undian, dua tab, retry konfirmasi, aksesibilitas dan popup lebar 320–1920. Fixture database terisolasi; tidak mengirim WhatsApp sungguhan. Bukti: `.data/audit/vouchers/admin-connection/final-regression-results.json`.
- Pemeriksaan akhir syntax/tautan/aset (`npm run check`) lulus untuk 42 file JavaScript, 8 halaman dan 39 produk. Production build dijalankan ulang oleh fixture E2E dan berhasil; `git diff --check` bersih. Badge baru belum ada pada hosting sebelum branch dipush dan Netlify membangun preview terbaru.

## 16. Penjelasan voucher, arsip dan riwayat terpisah — 13 Oktober 2026

### Perubahan dan temuan

- Admin: penjelasan field yang dapat dibuka, filter awal voucher aktif, serta aksi Arsipkan. Arsip menghentikan klaim baru dan memungkinkan kode digunakan pada penerbitan baru; klaim lama, hold QRIS, order dan audit tetap disimpan. API arsip hanya untuk admin, POST dari origin yang valid, bersifat idempotent dan menolak ID yang tidak valid.
- Pelanggan: kartu menjelaskan batas seluruh pesanan dan jumlah pack penerima potongan secara terpisah. Tombol voucher tidak cocok dinonaktifkan dan menyertakan alasannya. Perubahan jumlah/produk/wilayah memicu pemeriksaan harga server yang sama; diskon yang gugur dibersihkan dari ringkasan.
- Tanda voucher cocok menggunakan klaim browser sendiri, batas penumpukan dan selisih terhadap potongan reseller yang sudah berlaku. Tidak menambah interval polling. Popup menggunakan kartu kecil dengan ikon, chip timer dan status pilihan; riwayat berada di halaman tersendiri melalui footer.
- Putaran browser pertama: 12 lulus, 4 gagal. Penyebab: route halaman riwayat belum masuk whitelist server, kartu kode panjang melebihi tinggi 90 px, dan selector tes perubahan jumlah tidak sesuai DOM aplikasi. Whitelist, pemadatan kartu dan selector diperbaiki. Putaran kedua: 22 lulus, 1 gagal; tombol muat ulang riwayat tetap nonaktif karena `event.currentTarget` dibaca setelah await. Handler sekarang menyimpan referensi tombol sebelum await. Laporan dan trace asli dipertahankan di `.data/audit/vouchers/customer-refinements/`.

### Gangguan sesi laptop dan pengujian ulang

- Journal sistem menunjukkan global out-of-memory pada 13 Oktober pukul 12:08:50 WIB, Brave dihentikan dan sesi Hyprland berakhir dengan `oom-kill`. Boot OS masih 12 Oktober 16:45 WIB, sehingga gangguan ini bukan reboot OS penuh. Tidak ada perintah restart OS yang dijalankan. Pengujian browser yang berjalan saat itu dapat ikut menambah beban; log tidak menetapkan satu aplikasi sebagai satu-satunya penyebab.
- Matrix browser terputus setelah log mencatat 54 tes sukses, tanpa laporan akhir. Angka tersebut tidak dihitung sebagai hasil matrix lengkap. Log browser dan Node yang terputus disimpan di subdirektori `interrupted/`.
- Default Playwright diubah menjadi satu worker; file tes Node voucher juga dijalankan bergantian. Pengujian ulang browser dipisah per konfigurasi dan tidak dijalankan bersamaan dengan suite Node. Memori diperiksa sepanjang pengujian; pengaturan OS dan proses aplikasi pengguna tidak diubah.
- Pengujian Node setelah pemulihan: **85/85 lulus**, tanpa skip. Mencakup syarat jumlah total, batas global pack diskon, penghematan tambahan reseller, privasi hint, arsip/reissue, reservasi, expiry dan autentikasi. Bukti: `.data/audit/vouchers/customer-refinements-node.log`.
- Pemeriksaan syntax/tautan/aset lulus untuk **42 JavaScript, 9 halaman, 39 produk**; tidak ada TypeScript atau konfigurasi lint terpisah. `git diff --check` bersih.
- Matrix pengujian ulang selesai: **138/138 lulus**, tanpa retry, skip atau flaky; **23/23 per konfigurasi** pada Chromium, Firefox, WebKit, Android Chrome emulasi, iOS Safari emulasi, dan Google Chrome terpasang. Mencakup QRIS/COD, claim/draw, jaringan gagal/pemulihan, admin/login/generate/arsip/reissue, kelayakan hint, perubahan keranjang, reseller, riwayat URL langsung, refresh dan aksesibilitas. Bukti: `final-browser-summary.json`, log dan `<project>-results.json` dalam `.data/audit/vouchers/customer-refinements/`.
- Popup dan layout diperiksa pada lebar **320, 360, 375, 390, 412, 430, 520, 600, 768, 820, 900, 1024, 1280, 1366, 1440, 1920 px**, serta landscape pada suite terkait. Popup maksimum 360 px lebar/440 px tinggi dan kartu normal maksimum 90 px; kartu dengan alasan atau detail alokasi mendapat ruang tambahan agar keterangannya terbaca. Screenshot Chromium, Android dan iPhone diperiksa secara visual, termasuk kondisi voucher tidak cocok dan tanda voucher cocok.
- Suite backend bukti pembayaran **5/5 lulus**; production build akhir berhasil. Server lokal dipulihkan pada `http://127.0.0.1:5500`, homepage/admin/riwayat dan bootstrap voucher HTTP 200. Setelah setiap putaran browser, fixture QA berhenti; port 5527 sudah tidak mendengarkan. Tidak ada OOM baru yang ditemukan pada journal selama pengujian bergantian.
- Pemindaian file perubahan terhadap nilai rahasia `.env` tidak menemukan kecocokan. `.env`, data QA dan output build tetap diabaikan Git.

### Batas verifikasi

- Pengujian revisi memakai database QA lokal yang terisolasi dan WhatsApp mock. Koneksi bootstrap server lokal milik pemilik diperiksa ulang HTTP 200; tidak ada voucher/order produksi dibuat atau diarsipkan dalam tes revisi.
- Android/iPhone menggunakan emulasi browser. Belum dilakukan pengujian perangkat fisik atau aplikasi Microsoft Edge terpisah. Keterbatasan script toolbar Netlify pada WebKit preview yang dicatat pada bagian 15 tetap berlaku; hasil lokal tidak menghapus catatan kegagalan hosting tersebut.
- Perubahan UI/hint tidak menambah polling. Tidak dilakukan benchmark performa baru untuk revisi ini, sehingga tidak ada klaim angka percepatan.
- Revisi berada pada branch `voucher-preview`; publikasi ke produksi belum dilakukan. Tampilan hosting baru akan berubah setelah branch dipush dan Netlify membangun preview terbaru.

## 17. Percepatan request lokal dan bantuan admin tanpa perubahan ukuran field — 13 Oktober 2026

### Temuan dan perubahan

- Pemilik mengonfirmasi kelambatan di homepage/admin lokal port 5500 menggunakan Brave. Pengukuran langsung pada API lokal yang terhubung ke Neon: setiap aksi POST menjalankan autentikasi, rate limit dan aksi sebagai transaksi terpisah; alur frontend menambahkan pengambilan wallet/quote berulang. Ini memperbanyak perjalanan jaringan laptop–database.
- API kini menggabungkan operasi satu request dalam satu transaksi dan satu commit. Setiap operasi layanan memiliki snapshot rollback sendiri. Rate limit dari percobaan gagal tetap tersimpan, sementara perubahan voucher/order yang gagal dibatalkan. Penguncian database tetap dilakukan sebelum pembacaan state; tidak ada perubahan schema, harga resmi atau aturan kuota.
- Bootstrap membawa promo dan wallet; respons klaim membawa wallet terbaru. Pembukaan wallet checkout memakai satu quote sekaligus mengambil wallet. Pemakaian memakai satu quote tanpa preflight berulang. Tampilan klaim muncul setelah server berhasil mengklaim, tanpa menunggu quote tambahan. Quote yang sedang berjalan tetap menonaktifkan tombol yang belum dapat diverifikasi.
- Login dan sesi admin awal membawa data panel jika autentikasi valid, sehingga tidak diikuti request admin kedua. Akses anonim/forged cookie tetap tidak menerima data panel. Simulasi, checkout dan konfirmasi tetap memakai perhitungan server.
- Field admin meregang karena tambahan baris bantuan di kolom grid yang berbeda tinggi. Bantuan diganti tombol ikon **?** pada baris label, dengan area klik 44 px. Penjelasan berada dalam panel mengambang maksimal 320 px, mengikuti viewport, dan ditutup melalui klik luar/Escape. Grid disejajarkan dari atas; membuka bantuan tidak mengubah posisi/tinggi input.

### Pengukuran

- Tiga sampel warm per aksi, setelah pemanasan bootstrap/wallet, pada server lokal dan koneksi Neon yang sama. Kode yang diperiksa adalah kode QA tidak tersedia, tanpa membuat voucher, order atau pembayaran nyata. Cookie hanya disimpan di memori pengukur dan tidak masuk laporan.
- Median cek kode: **3.000 ms sebelum → 1.712 ms sesudah**, turun sekitar **43%**. Median wallet tunggal **1.363 → 1.419 ms**; selisih kecil ini tidak menunjukkan peningkatan kecepatan request wallet itu sendiri. Percepatan popup/claim diperoleh dari berkurangnya request berurutan dan penggunaan respons yang sudah membawa wallet.
- Bukti: `.data/audit/vouchers/customer-speed/before.json`, `after.json`, dan `measure.mjs`. Angka merupakan pengukuran jaringan lokal–Neon dengan tiga sampel, bukan jaminan latensi semua pengguna atau hasil hosting Netlify. Permintaan pertama/koneksi baru dan kondisi internet tetap memengaruhi waktu.

### Verifikasi dan siklus perbaikan

- **89/89 tes Node lulus**, tanpa skip. Tes baru membuktikan satu request satu transaksi, kegagalan cek tetap menambah rate limit, partial generation dibatalkan, klaim bersamaan tidak melewati kuota, respons wallet hanya milik browser, dan data admin hanya tersedia setelah autentikasi valid.
- Putaran Chromium pertama: 24 lulus, 1 gagal. Tes loading masih memperlambat endpoint wallet lama, sedangkan wallet checkout kini memakai quote gabungan. Simulasi jaringan dipindahkan ke request quote yang sebenarnya, tanpa menghapus pemeriksaan tombol loading atau mengubah produk untuk menutup kegagalan. Bukti awal dipertahankan di `customer-speed/first-browser/`.
- Putaran Brave pertama: 24 lulus, 1 gagal. Scroll otomatis saat tombol bantuan difokuskan dapat menutup panel sesudah dibuka. Handler kini memosisikan ulang panel ketika tombol masih terlihat, dan menutupnya ketika tombol keluar viewport. Pengujian ulang Brave **25/25 lulus**. Bukti kegagalan awal tetap disimpan di `customer-speed/first-brave/`.
- Tes baru memeriksa tinggi/posisi input sebelum–sesudah bantuan dibuka, batas panel pada lebar 320/390/600/820/1024/1440, tutup dengan keyboard/klik luar, aksesibilitas, serta jumlah request pada bootstrap, claim, wallet checkout, pemakaian dan startup admin. Suite sebelumnya juga menjaga popup pelanggan, QRIS/COD, reseller, dua tab, network recovery dan lebar 320–1920.
- Matrix akhir: **175/175 lulus**, **25/25 per konfigurasi**, tanpa retry, skip atau flaky. Chromium, Firefox, WebKit, Android Chrome emulasi, iOS Safari emulasi, Google Chrome terpasang dan **Brave terpasang** diuji bergantian dengan satu worker. Brave memakai profil QA terpisah. Bukti: `.data/audit/vouchers/customer-speed/final-browser-summary.json`, log dan `<project>-results.json`; screenshot bantuan admin berada di `.data/audit/after/screenshots/<project>/admin-question-icon-390.png` dan `admin-question-icon-1440.png`.
- Suite backend bukti pembayaran **5/5 lulus**; `npm run check` lulus untuk **42 JavaScript, 9 halaman, 39 produk**; production build berhasil dan `git diff --check` bersih. Proyek tidak memakai TypeScript atau lint terpisah. Pemindaian perubahan tidak menemukan kecocokan nilai rahasia `.env`.
- Server lokal port 5500 memakai backend terbaru. Homepage, admin, riwayat, bootstrap dan sesi HTTP 200; sesi anonim dengan `includeAdmin=true` tidak menerima data panel. Fixture browser telah berhenti; journal kernel tidak mencatat OOM baru selama putaran ini.

### Batas verifikasi dan publikasi

- Tes fungsional memakai database QA terisolasi dan WhatsApp mock. Pengukuran latensi memakai koneksi Neon yang sudah dikonfigurasi, tanpa menerbitkan/memakai voucher atau membuat order nyata. Waktu claim/admin pada Neon tidak diukur sebagai benchmark; pengurangan request dibuktikan melalui tes browser.
- Android/iPhone tetap emulasi, belum perangkat fisik. Microsoft Edge tidak diuji sebagai aplikasi terpisah. Keterbatasan WebKit pada toolbar hosting preview di bagian 15 tetap tercatat; hasil lokal tidak menjadi klaim semua browser hosting lulus.
- Tidak menambah polling, library atau migrasi database. Perubahan masih pada branch `voucher-preview`, belum dipush atau dipublikasikan ke produksi. Hosting preview akan menerima revisi setelah branch dipush dan Netlify menyelesaikan build baru.

## 18. Voucher kuota habis tetap tampil dan retensi riwayat admin — 13 Oktober 2026

### Aturan dan perubahan

- Filter awal admin sebelumnya menggabungkan kuota habis dan masa klaim berakhir ke status `exhausted`, sehingga voucher yang seluruh jatahnya sudah diklaim menghilang dari daftar aktif sebelum tenggat. Sekarang daftar aktif mencakup voucher enabled yang belum melewati deadline, termasuk yang terjadwal atau kuotanya habis. Kartu menampilkan status **Kuota habis**, jumlah terpakai, dan tanggal/jam batas klaim dalam WIB.
- Voucher yang dihentikan, diarsipkan atau melewati deadline tampil dalam bagian **Voucher selesai** pada Riwayat admin selama 14 hari sejak distribusi ditutup. Perubahan kuota/arsip tidak memulai ulang waktu penutupan. Membuka kembali klaim sebelum deadline mengembalikannya ke daftar aktif; tidak mengubah kepemilikan pelanggan.
- Aktivitas admin berusia 14 hari dihapus dalam transaksi yang sama dengan maintenance. Record penerbitan, klaim, pesanan, batch idempotency dan upaya undian tetap dipertahankan. Dengan demikian pembersihan riwayat admin tidak membolehkan klaim/pemakaian ulang, menghilangkan pesanan pelanggan atau merusak reservasi QRIS.
- Function `cleanup-voucher-history` memakai jadwal `@daily` (07:00 WIB), satu pemanggilan setiap hari, agar aktivitas lama dibersihkan meskipun admin tidak dibuka. Request voucher yang sudah ada juga menjalankan cutoff. Timer perpindahan daftar/riwayat berjalan lokal menggunakan waktu server, tanpa polling tambahan. Tidak diperlukan variabel rahasia, dependency atau migrasi SQL baru.

### Gangguan lingkungan dan perbaikan pengujian

- Putaran Brave awal dihentikan ketika RAM tersedia turun di bawah 500 MB dan swap 4 GB penuh: 19 lulus, 6 gagal dengan page/target crash, 1 terputus dan 2 belum dijalankan. Laporan dan trace asli tersimpan di `.data/audit/vouchers/admin-lifecycle/first-brave/`.
- Putaran awal tiga tes Firefox: satu lulus, dua gagal. Deadline QA 10 detik terlewati sebelum klaim ketika lingkungan sedang lambat; tes sekarang memakai deadline panjang dengan clock browser terkendali. Tes stop tidak menerima dialog konfirmasi, sehingga tindakan dibatalkan secara benar; handler tes sekarang menerima konfirmasi. Putaran berikutnya mengalami tiga respons API 503 saat startup fixture. Bukti kedua putaran dipertahankan di `first-firefox/` dan `second-firefox/`. Kegagalan tersebut tidak disembunyikan atau di-skip.
- Pemeriksaan `/tmp` menemukan 57 direktori fixture lama. Sebanyak **46** diverifikasi sebagai fixture proyek ini melalui `server.js`, symlink `node_modules` ke workspace, tidak memiliki `.env` dan tidak dipakai proses aktif; hanya direktori itu yang dibersihkan. Sebelas direktori lainnya tidak disentuh karena tidak memenuhi seluruh pemeriksaan. RAM tersedia meningkat dari sekitar 1,5 GB menjadi 5,8 GB; pemakaian tmpfs turun dari 80% menjadi 17%. Tidak ada penghentian aplikasi pemilik atau perubahan pengaturan OS.
- Playwright sebelumnya menghentikan web server tanpa graceful shutdown, sehingga handler pembersihan fixture tidak sempat berjalan. Web server QA sekarang menerima SIGTERM dengan waktu pembersihan 10 detik. Setelah putaran Firefox dan Brave, direktori fixture baru berhasil dihapus; tidak terjadi penumpukan lagi.
- Fixture server sekarang mengabaikan `DATABASE_URL` yang diwarisi shell pada tes lokal. Pengujian remote hanya diperbolehkan melalui opt-in dan nama database `voucher_qa_…`. Putaran Brave final menggunakan URL dummy `/production` pada environment pemanggil, tetap berhasil menggunakan database lokal terisolasi; tidak ada koneksi produksi digunakan.
- Setelah koreksi fixture/tes dan pembersihan ruang sementara, tiga tes baru Firefox lulus. Pengujian Node mencakup cutoff tepat 14 hari, kepemilikan jangka panjang, stop/arsip/reopen, backfill timestamp lama, order terkonfirmasi, hold QRIS, replay generate dan deadline klaim yang tidak membatalkan hak pelanggan.

### Hasil akhir dan batas verifikasi

- **95/95 tes Node voucher lulus**, tanpa skip; **5/5 tes backend bukti pembayaran lulus**. Bukti: `node-final.log` dan `backend-final.log` di `.data/audit/vouchers/admin-lifecycle/`.
- **196/196 tes browser lulus**, **28/28 per konfigurasi**, tanpa retry, skip atau flaky: Brave terpasang, Chromium, Firefox, WebKit, Android Chrome emulasi, iOS Safari emulasi dan Google Chrome terpasang. Pengujian berjalan bergantian dengan satu worker. Bukti: `final-browser-summary.json`, `<project>-results.json` dan log dalam direktori yang sama.
- Regresi mencakup harga/reseller seluruh produk, klaim dan kuota, QRIS/COD/konfirmasi ulang, jaringan gagal/pemulihan, autentikasi, undian, bantuan admin, arsip/reissue, daftar aktif, perubahan otomatis pada tenggat, retensi 14 hari, aksesibilitas dan layout 320–1920 px serta landscape pada suite terkait. Clock server QA dan clock browser terkendali digunakan untuk verifikasi tenggat/14 hari; tidak mengklaim telah menunggu 14 hari nyata. Tes UI retensi mencatat nol request API tambahan saat waktu dimajukan.
- Screenshot daftar voucher kuota habis dan riwayat diperiksa. Bukti visual: `.data/audit/after/screenshots/<project>/admin-fully-claimed.png`, `admin-expired-history.png`, `admin-stopped-history.png`.
- `npm run check` lulus untuk **43 JavaScript, 9 halaman, 39 produk**; production build berhasil; `git diff --check` bersih. Proyek tidak memakai TypeScript atau konfigurasi lint terpisah. Pemindaian perubahan dan file baru tidak menemukan nilai rahasia `.env`.
- Server lokal port 5500 memakai backend terbaru: homepage/admin/riwayat, bootstrap dan sesi HTTP 200; sesi anonim tidak mengungkap data admin. Seluruh fixture E2E terbaru terhapus setelah proses selesai, jumlah direktori sementara kembali ke baseline 11 yang tidak disentuh. Journal kernel tidak mencatat OOM kill baru selama pengujian ulang.
- Scheduled function diuji melalui handler maintenance dengan database QA. Jadwal Netlify production belum dijalankan atau diverifikasi di hosting karena belum ada publikasi. Sesuai [dokumentasi Netlify](https://docs.netlify.com/build/functions/scheduled-functions/), preview tidak menjalankan jadwal otomatis; maintenance pada request tetap berlaku dan function dapat diuji operator melalui Run now.
- Tidak ada voucher/order produksi diterbitkan atau dipakai, pembayaran nyata, pengiriman WhatsApp, merge atau deploy production. Pengujian perangkat fisik Android/iPhone dan Microsoft Edge terpisah belum tersedia. Catatan toolbar Netlify/WebKit preview pada bagian 15 tetap berlaku.

## 19. Audit final website sebelum rilis — 13 Oktober 2026

Laporan terbaru ada di [FINAL-QA-REPORT.md](FINAL-QA-REPORT.md). Audit dilakukan dari commit `62c8915` pada branch `voucher-preview`, tanpa push atau deploy.

- Lima masalah terkonfirmasi diperbaiki: pilihan voucher rusak dari tab lain, status UI voucher setelah timer habis, foto produk gagal dimuat, kode/nama panjang pada ringkasan admin, dan referensi panjang pada riwayat admin.
- Verifikasi akhir: **824/824 kasus/check lulus**, 0 gagal/skip. Playwright **564/564** pada Chromium, Firefox, WebKit, Android/iPhone/iPad emulasi, Google Chrome dan Brave terpasang; tanpa retry/flaky.
- Node **100/100**; PostgreSQL native **96/96** termasuk dua pool independen; upload **47/47**; UI **8/8**; console/network sembilan halaman **9/9**. Backtest voucher tetap 83 skenario dan dijalankan pada PGlite serta PostgreSQL native terisolasi.
- Semua 15 lebar wajib 320–1920 px, breakpoint tambahan, landscape dan tinggi keyboard diuji. Popup tiga voucher dipertahankan; tinggi kartu terukur sekitar 75 px, tombol Pakai 49×44 px pada 320/390 px.
- Lighthouse mobile akhir: beranda performance **93**, katalog **90**; accessibility/best practices/SEO **100**. LCP 2,99/3,56 s; CLS 0,00145/0. Angka adalah lab lokal, bukan klaim performa hosting atau peningkatan terhadap baseline fitur yang berbeda.
- Neon diperiksa menggunakan transaksi baca saja; data asli tetap utuh. Tidak ada migrasi production atau reset data asli. Bukti lengkap, termasuk kegagalan awal dan retest, di `.data/audit/final-20261013/`.
- Status **READY FOR RELEASE REVIEW** dengan batas perangkat fisik, runtime/hosting Netlify, Blobs nyata dan cron production yang dijelaskan di laporan final. Perubahan tetap lokal.
