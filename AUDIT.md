# Audit kualitas Dimsum Busipit

Tanggal: 11 Oktober 2026. Lingkungan: Node.js, Linux Arch, server dan penyimpanan uji lokal yang terisolasi.

## 1. Analisis proyek

Website memakai HTML, CSS, dan JavaScript biasa, tanpa framework frontend atau router SPA. Lima halaman utama: beranda (`index.html`), katalog, kontak, keranjang, dan pembayaran QRIS. Navigasi antar halaman memakai tautan HTML.

- `js/data.js`: 39 produk, harga, bahan, isi per pack, enam Best Seller, dan enam rasa Risoles. Bola Ikan tetap tidak tersedia; Risoles memakai ilustrasi sementara.
- `js/app.js`: pencarian, dialog rasa, keranjang/mini cart, sinkronisasi antar tab, validasi checkout, snapshot pembayaran, upload dan pesan WhatsApp.
- `js/icons.js`: ikon SVG lokal; CSS terpisah untuk gaya utama dan responsif.
- Keranjang memakai `localStorage`. Salinan pesanan QRIS dan data pelanggan memakai `sessionStorage`, dengan validasi harga/ketersediaan dan masa berlaku 24 jam.
- `server.js`: server statis/API bukti lokal. Netlify Functions memakai `@netlify/blobs` 11.1.4 dan `@netlify/functions` 6.0.2; bukti berlaku 30 hari dan dibersihkan terjadwal.
- Tidak ada login, registrasi, database pelanggan, dashboard CRUD, atau verifikasi pembayaran otomatis. Pemeriksaan pembayaran/stok tetap dilakukan penjual melalui WhatsApp.
- Build menyiapkan `dist`. Playwright, axe-core, Lighthouse, dan Sharp ditambahkan sebagai dependency pengembangan/build; tidak dibundel sebagai library frontend pelanggan.

Identitas desain, katalog, harga, isi, pin Best Seller, format pack, QR asli, dan alur bisnis dipertahankan. QRIS membayar total produk dahulu; ongkir delivery dikonfirmasi terpisah. COD langsung menyiapkan pesan WhatsApp. Bukti pembayaran tetap opsional, dengan pilihan file sampai 10 MiB dan kompresi browser agar request berada di bawah batas server 4 MiB.

## 2. Masalah terkonfirmasi

| Masalah | Dampak | Bukti sebelum perbaikan |
| --- | --- | --- |
| Traversal path terenkode pada server lokal | Tinggi: file di luar direktori publik dapat terbaca | Request canary `/assets/%2e%2e%2fprivate-canary.txt` mengembalikan 200 |
| Body upload Netlify dibaca seluruhnya sebelum batas ukuran diperiksa | Tinggi: request besar memakai memori secara berlebihan | Stream contoh 10 MiB terbaca seluruhnya sebelum respons 413 |
| Kegagalan penyimpanan bukti melempar exception | Sedang: respons upload/buka bukti tidak terkendali | Mock penyimpanan gagal menyebabkan function reject |
| Penyimpanan keranjang diblokir atau penuh menyebabkan exception | Tinggi untuk checkout: penambahan tidak dapat diselesaikan dengan jelas | Klik Tambah saat `setItem` gagal menghasilkan error |
| Nomor telepon berisi huruf diterima | Sedang: data pemesanan salah | Form dengan nomor `abc` tetap melanjutkan QRIS |
| Klik COD berulang membuka beberapa draft WA | Sedang: pelanggan mendapat jendela berulang | Dua submit cepat menghasilkan dua panggilan WA |
| Menu mobile tertutup masih dapat difokuskan, Escape tidak mengembalikan fokus | Sedang: navigasi keyboard membingungkan | Tes fokus/menu gagal pada desktop dengan viewport HP dan Android emulasi |
| Radio checkout tersembunyi melampaui lebar form | Sedang: overflow horizontal 5 px | Matriks awal Chromium gagal pada semua lebar karena margin radio bawaan |
| Kontras warna aksen terhadap putih/krem kurang | Sedang: keterbacaan/aksesibilitas | Rasio awal sekitar 3,94 dan 3,59; axe mendeteksi pelanggaran |
| Tombol hapus pencarian 40 px; input pencarian menu 13,6 px pada HP | Rendah: kenyamanan sentuhan dan input | Pemeriksaan ukuran/computed style browser |
| Loop ResizeObserver pada beberapa breakpoint WebKit | Sedang: warning/error browser saat jumlah kartu berubah | Regresi pada 768 dan 1199 px gagal dengan ResizeObserver loop |
| Heading katalog melewati H2 | Sedang: struktur pembaca layar | Lighthouse katalog mendeteksi `heading-order` |
| Ikon dan katalog belum mempunyai ruang sebelum JS siap | Sedang: pergeseran layout saat resource lambat | Ikon ditunda: teks notice bergeser 20 px, breadcrumb 14 px, footer terlihat lalu terdorong; CLS sekitar 0,10 |
| Foto asli berat dan font bergantung pada Google Fonts | Performa: banyak transfer untuk pengunjung mobile | 38 foto sumber berjumlah 35,73 MB; Lighthouse awal beranda 10,18 MB dan katalog 13,65 MB |

Tidak ada kredensial/secrets yang dicetak atau ditambahkan ke aset publik selama audit. Data uji menggunakan nama, telepon, dan alamat contoh.

## 3. Perbaikan dan verifikasi

- Server lokal menolak segmen path tersembunyi/traversal yang telah didekode, backslash, dan path tidak sah; canary sekarang 404, encoding rusak 400.
- Upload Netlify membaca stream sampai batas, langsung membatalkan pembacaan jika melebihi 4 MiB, dan menangani kegagalan pembacaan. Gagal storage upload/view mengembalikan 503 dengan pesan umum, tanpa detail internal.
- `saveCart` menangani storage error dan menghindari notifikasi sukses palsu. Cart yang masih dapat dibaca tidak dibuang hanya karena penulisan hasil sanitasi gagal.
- Telepon memerlukan 8–15 digit, dengan awalan `+` serta spasi/tanda hubung/kurung yang diperbolehkan. Ini validasi format, bukan pemeriksaan kepemilikan nomor. Input wajib berupa spasi tetap ditolak.
- COD memiliki pengaman klik cepat 1,2 detik. Pengaman QRIS/upload yang sudah ada dipertahankan.
- Menu tertutup menjadi `inert` pada mobile; status disinkronkan saat resize, Escape mengembalikan fokus ke tombol menu.
- Margin/padding radio tersembunyi dinolkan, target klik label tetap utuh. Tombol hapus pencarian menjadi 44 px; input menu mobile 16 px.
- Aksen pink disesuaikan menjadi `#c13c55`: putih sekitar 5,19:1 dan permukaan krem sekitar 4,73:1. Identitas pink/cokelat/kuning tetap dipertahankan.
- Render ulang featured grid dijadwalkan lewat `requestAnimationFrame`, sehingga mutasi tidak terjadi di dalam siklus ResizeObserver yang sama.
- Katalog mempunyai H2 yang tersedia bagi pembaca layar tanpa mengubah tampilan kartu. Tes hierarchy ditambahkan di kelima halaman.
- Ruang ikon notice, breadcrumb, dan tautan keranjang ditetapkan sebelum SVG masuk. Grid katalog menandai pemuatan dengan `aria-busy` dan menyediakan ruang awal; tanda dilepas setelah produk terisi.
- Foto katalog memakai WebP 96/400/800 px dengan `srcset`/`sizes`; thumbnail menu/mini cart memakai 96 px. Sumber foto tidak ditimpa. Sertifikat menjadi WebP lossless dengan piksel identik, dibuktikan dari decode piksel; link sertifikat/unduhan QRIS tetap asli.
- Nunito yang sama dihosting lokal dengan preload dan `font-display: swap`; lisensi disimpan bersama aset.

Setiap perbaikan diuji pada skenario yang sebelumnya gagal, dilanjutkan regresi terkait. Foto seluruh 39 entri termasuk placeholder terbaca; sumber, tautan, ID, harga dan jumlah isi diperiksa. Perubahan gambar tidak mengubah isi QR.

## 4. Hasil responsif dan visual

| Kategori | Lebar diuji |
| --- | --- |
| HP | 320, 360, 375, 390, 412, 430 px |
| Tablet/iPad | 600, 768, 820, 1024 px |
| Laptop/desktop | 1280, 1366, 1440, 1920 px |
| Sekitar breakpoint | 359, 575, 576, 767, 991, 992, 1199, 1200 px |
| Landscape/ruang keyboard terbatas | 844×390, 740×320, 390×300 |

Matriks mencakup lima halaman pada Chromium, Firefox, dan WebKit; dialog rasa diperiksa di setiap lebar. Pemeriksaan mencakup overflow dokumen/elemen, form, daftar/menu, dialog, foto, serta ukuran target tombol utama. Pengujian landscape menuntaskan pemilihan rasa dan memfokuskan input checkout. Pengujian UI lama juga memeriksa baris kartu penuh, ikon/badge, mini cart, data katalog sementara dan sinkronisasi antar tab.

Screenshot tersimpan untuk kelima halaman pada 320/390/768/1440 px di `.data/audit/after/screenshots`. Screenshot dialog tersedia pada enam lebar HP. Katalog 320 px, konfirmasi pembayaran 320 px, sertifikat 768 px dan daftar menu 1440 px diperiksa secara visual: kartu/tombol sejajar, teks tetap dalam batas dan identitas desain terjaga.

Screenshot merupakan artefak inspeksi dan regresi geometri; belum ada baseline pixel-diff yang disetujui pemilik. Tes sentuhan/viewport bukan pengujian keyboard OS, notch, galeri atau layar HP fisik. Safe-area CSS yang sudah ada tetap dipertahankan; perilaku perangkat nyata masih perlu divalidasi.

## 5. Browser dan keterbatasan lingkungan

| Browser/profil | Hasil dan batas |
| --- | --- |
| Chromium 156.0.8078.4 | Pengujian desktop, matriks layar dan sentuhan |
| Firefox 157.0 | Pengujian desktop, matriks layar, aksesibilitas dan fungsional |
| WebKit 27.2 | Pengujian desktop, matriks layar dan profil iPhone 13 |
| Google Chrome 154.0.8037.97 | Binary Chrome asli pada Linux, viewport HP dan sentuhan emulasi |
| Android Chrome | Emulasi Pixel 7 menggunakan Chromium; bukan HP Android fisik |
| iOS Safari | Emulasi iPhone 13 menggunakan WebKit; bukan Safari iOS fisik |
| Microsoft Edge | Tidak terpasang; belum diuji sebagai browser Edge |
| Safari macOS/iOS asli | Tidak tersedia pada lingkungan Linux |

WebKit berhasil dijalankan setelah library kompatibilitas dipasang dalam cache pribadi di luar proyek; library sistem tidak diganti. Hasil WebKit membantu menemukan perbedaan engine, tetapi tidak membuktikan seluruh perilaku Safari pada perangkat Apple.

## 6. Pengujian otomatis dan gate akhir

| Pemeriksaan | Hasil akhir |
| --- | --- |
| Playwright E2E | **159 lulus, 0 gagal, 0 skip, 0 flaky**; enam profil, retries 0 |
| Matriks responsif | 75 tes termasuk 22 lebar × tiga engine dan sembilan skenario landscape/ruang keyboard |
| Fungsional/aksesibilitas/resize/resource lambat | 72 tes pada enam profil |
| Sentuhan dan offline | 12 tes pada enam profil |
| Regresi upload lama | **47 lulus, 0 gagal**; termasuk desktop/emulasi HP, format foto dan batas 10 MiB |
| Regresi UI lama | **7 profil lulus**, plus perubahan data katalog dan sinkronisasi antar tab |
| Backend/integrasi | **5 lulus, 0 gagal** |
| Sintaks/tautan/aset/data | **22 file JS, 5 halaman, 39 produk lulus** |
| npm audit | **0 kerentanan yang dilaporkan** pada dependency terpasang |
| Console/network halaman normal | Chromium/Firefox/WebKit: **0 console error, 0 gagal request lokal** setelah resource selesai |
| Build produksi lokal | **Lulus**, menghasilkan folder dist |

E2E lengkap terakhir dimulai 2026-10-11T13:07:47.555Z; durasi 139.9 detik. Tidak ada retry atau tes yang dinonaktifkan. Pemeriksaan console/network terpisah menunggu request selesai sebelum berpindah halaman; pembatalan request akibat navigasi cepat pada percobaan awal bukan error server.

Setup dapat dijalankan ulang melalui perintah dalam README. Server/proof uji dibuat pada direktori sementara, functions menggunakan mock Blobs untuk kegagalan/expiration/cleanup, dan skenario upload HTTP nyata menggunakan server lokal. Tidak ada pengiriman pesan WA atau transaksi pembayaran nyata; URL dan isi draft WA yang diverifikasi.

Cakupan utama: navigasi/direct URL/refresh, pencarian dan keadaan kosong, urutan pin, varian Risoles, kuantitas/hapus/kosongkan, keyboard/fokus/dialog, storage rusak atau diblokir, data pelanggan/XSS, snapshot harga kedaluwarsa/berubah, QRIS/COD, retry upload, download QRIS, format file, 10 MiB tepat/lebih, putus koneksi, offline, respons 500/503/rusak dan fallback manual.

Tidak ada alur autentikasi/registrasi/database CRUD untuk dijalankan. Proyek tidak menggunakan TypeScript atau konfigurasi linter khusus: gate setara adalah `node --check`, validasi ID/tautan/aset/data dan pengujian browser; ini bukan klaim hasil ESLint atau type-check TypeScript.

Kegagalan awal disimpan dan ditindaklanjuti, bukan di-skip. Beberapa koreksi hanya menyangkut fixture: pencarian mozzarella memang menghasilkan dua produk karena Keju Lumer memuat bahan mozzarella; pemeriksaan rasio gambar memakai decode bitmap asli karena `naturalWidth` dipengaruhi density `srcset`. Satu eksekusi UI bertabrakan dengan build bersamaan pada `dist`; setelah perintah dijalankan bergantian, seluruh profil lulus. Tes resource lambat menunggu font lewat `fonts.load`, karena `fonts.ready` menunggu DOMContentLoaded di Firefox/WebKit ketika script sengaja ditahan. Tidak ada assertion kegagalan aplikasi yang dihapus untuk meloloskan hasil.

## 7. Performa

| Metrik mobile lokal | Beranda sebelum → sesudah | Katalog sebelum → sesudah |
| --- | --- | --- |
| Lighthouse Performance | 98 → **98** | 95 → **97** |
| Transfer total selama audit | 10.18 MB → **1.44 MB** | 13.65 MB → **0.90 MB** |
| Pengurangan transfer | **85.9%** | **93.4%** |
| LCP | 2.289 detik → 2.441 detik | 2.378 detik → 2.553 detik |
| CLS | 0.000887 → **0.000288** | 0.099986 → **0** |
| TBT | 8.5 → 9 ms | 0.5 → 11.5 ms |
| Accessibility / Best Practices / SEO sesudah | **100 / 100 / 100** | **100 / 100 / 100** |

Pengurangan transfer dan perbaikan CLS terukur. LCP pada run terakhir sedikit lebih lambat: tidak ada klaim peningkatan LCP. LCP katalog sekitar 2,55 detik masih perlu dipantau pada hosting/jaringan nyata. Nilai TBT tetap rendah; tidak boleh dianggap pengukuran INP.

Untuk 38 foto katalog: sumber 35.729.370 byte; seluruh varian 400 px 1.137.368 byte, turun 96,8%; varian 800 px 3.365.512 byte, turun 90,6%. Thumbnail 96 px berjumlah 116.304 byte. Perbandingan ini adalah seluruh aset katalog, berbeda dari payload navigasi Lighthouse. Sertifikat lossless turun dari 1.444.696 menjadi 900.196 byte dengan piksel identik.

Pengukuran menggunakan Lighthouse mobile lokal dengan throttling simulasi. Nilai LCP/TBT bervariasi antar run, dan pilihan tambahan beranda memang acak. Ukuran transfer turun terukur; jangan menyimpulkan peningkatan LCP tanpa data. INP pengguna nyata, CPU Android nyata dan jaringan seluler produksi belum diukur. Tidak ada klaim metrik lapangan/Core Web Vitals produksi.

## 8. Hal yang masih perlu divalidasi

- HP Android Chrome dan iPhone Safari fisik: pemilih foto galeri, switching aplikasi pembayaran/WA, keyboard OS, safe area dan download QRIS.
- Endpoint Netlify Blobs pada domain produksi setelah pemilik mempublikasikan: upload, pembukaan link dari perangkat lain dan scheduled cleanup. Audit lokal tidak membuktikan konfigurasi akun/domain/cloud terbaru.
- Edge dan Safari asli belum diuji. Maps/Instagram/WhatsApp adalah layanan eksternal; sebagian request pihak ketiga dimock dalam tes agar hasil lokal stabil. Peta tetap diperiksa lewat pengujian UI yang tersedia.
- Bukti dapat dibuka oleh pemegang link acak; sesuai alur yang sudah disepakati, tidak ada login bukti. Endpoint upload publik belum memiliki pembatasan jumlah request di aplikasi: pantau kuota/abuse pada hosting bila traffic meningkat. Tidak ditambahkan alur autentikasi atau perubahan bisnis baru.
- Foto produk masih mengikuti persetujuan sebelumnya, termasuk placeholder Risoles, label Pangsit Tenggiri yang kurang jelas, dan beberapa label sumber yang memuat informasi merek/nomor. Audit tidak mengubah isi foto atau metadata katalog tanpa instruksi baru.

## 9. Kesiapan produksi

**Lulus gate lokal; siap untuk validasi deployment oleh pemilik.** Tidak ada bug kritis/tinggi terkonfirmasi yang belum dituntaskan dalam cakupan lokal. Lima halaman dan alur pelanggan lolos regresi akhir lintas engine dan seluruh rentang viewport yang diminta.

Klaim siap produksi penuh tetap membutuhkan uji domain Netlify dan HP nyata pada poin bagian 8. Pengujian lokal tidak dapat menjamin galeri Chrome Android, switching aplikasi iOS, atau konfigurasi cloud. Pemilik dapat memakai build/hasil lokal ini sebagai kandidat rilis setelah uji tersebut.

Tidak ada deploy, commit, push, Git operation, pesan kepada pihak lain, pembayaran nyata, maupun penghapusan data produksi selama pekerjaan ini. Perubahan tersedia lokal untuk ditinjau dan dipublikasikan oleh pemilik setelah validasi lingkungan hosting/perangkat nyata.

## Artefak dan cara mengulang

- `README.md`: instalasi, perintah QA dan build; jalankan pengujian yang membangun `dist` secara bergantian.
- `.data/audit/full-e2e-results.json`: hasil regresi lengkap; `.data/audit/history`: riwayat eksekusi.
- `.data/audit/playwright-report/index.html`: laporan HTML terakhir; screenshot/trace dalam direktori audit.
- `.data/audit/before`: hasil baseline dan Lighthouse awal.
- `.data/audit/performance-summary.json`: angka perbandingan Lighthouse.
- `.data/audit/image-optimization.json` dan `certificate-optimization.json`: ukuran aset/sumber.
- `.data/ui-test-results/report.json`: tujuh profil UI dan skenario perubahan data.
- `.data/upload-test-results/report.json`: 47 skenario upload/checkout.

Artefak `.data`, cache browser dan `node_modules` tidak masuk build website.

## Pembaruan nomor admin setelah audit

Nomor admin resmi diperbarui menjadi **089672973782**; semua link dan draft pesanan memakai format WhatsApp `6289672973782`. Nomor ditampilkan pada kontak dan footer lima halaman. Pemeriksaan sintaks/aset dan build lulus; 12 regresi checkout COD/QRIS pada enam profil browser lulus. Pemeriksaan tambahan pada 320/390/1440 px memverifikasi seluruh tautan lima halaman, tujuan draft COD/QRIS, dan tidak ada clipping/error JavaScript. Bukti tersimpan di `.data/audit/admin-number-check.json`. Tidak ada pesan WA, Git operation atau deployment yang dilakukan.

## Pembaruan aturan reseller — 12 Oktober 2026

Aturan yang dikonfirmasi pemilik: **total pembelian minimal 5 pack mendapat potongan Rp2.000 untuk setiap pack**, dari harga normal masing-masing produk. Produk dan rasa boleh dicampur. Jumlah isi dalam satu pack tidak dihitung sebagai jumlah pack. Harga normal katalog tetap; jumlah turun di bawah 5 pack mengembalikan harga normal.

Perhitungan dipusatkan pada `cartPricing` dan konfigurasi `DIMSUM_DATA.reseller`. Mini cart, baris keranjang, subtotal/potongan/total, nominal QRIS, dan draft WhatsApp QRIS/COD menggunakan harga yang sama. Snapshot checkout menyimpan harga normal dan harga setelah diskon; perubahan keranjang setelah checkout tidak mengubah nominal pesanan tersebut. Validasi menolak snapshot dengan harga/kuantitas yang tidak sesuai. Snapshot lama yang tidak cocok dengan aturan terbaru perlu checkout ulang.

Contoh yang diverifikasi: 3 pack Siomay Ayam + 2 pack Udang Keju, subtotal **Rp189.000**, potongan **Rp10.000**, total **Rp179.000**. Harga Rp37.000 menjadi Rp35.000 dan Rp39.000 menjadi Rp37.000. Delapan kelas harga saat ini diuji, termasuk Risoles dan Sosis Solo; tidak ada pemaksaan semua harga menjadi Rp35.000.

| Gate setelah perubahan | Hasil |
| --- | --- |
| Tes khusus reseller | **24 lulus**, enam profil browser |
| Regresi E2E lengkap | **183 lulus, 0 gagal, 0 skip, 0 flaky**, retries 0; 146,4 detik |
| Upload/checkout | **47 lulus, 0 gagal**, termasuk foto tepat 10 MiB, kegagalan jaringan dan fallback |
| UI | **7 profil lulus**, ditambah breakpoint, sinkronisasi tab dan perubahan data katalog; tidak ada error JavaScript tak tertangani |
| Sintaks/tautan/aset | **23 file JavaScript, 5 halaman, 39 produk lulus** |
| Build | **Lulus**, dijalankan oleh runner E2E/upload/UI secara bergantian |

Cakupan reseller: batas 4/5/6 pack, campuran produk/varian, semua kelas harga, penambahan/hapus dan perubahan antar tab, snapshot/refresh/ubah keranjang, bukti upload HTTP lokal, QRIS/COD, tujuan nomor admin, serta penolakan baris tidak tersedia dan snapshot yang diubah. Regresi responsive mencakup 22 lebar 320–1920 px dan landscape; tampilan ringkasan reseller diperiksa khusus pada 320/390/768/1440 px. Screenshot 320 px dan desktop diperiksa secara visual.

Artefak: `.data/audit/reseller-targeted-results.json`, `.data/audit/reseller-full-e2e-results.json`, screenshot `reseller-cart-*` dan `reseller-payment-*` di `.data/audit/after/screenshots/chromium`, serta laporan upload/UI terbaru. Chromium, Firefox, WebKit dan Google Chrome diuji; Android/iPhone menggunakan emulasi, bukan HP fisik. Pengujian tetap lokal, draft WhatsApp dimock tanpa mengirim pesan. Angka performa bagian 7 adalah audit 11 Oktober, bukan pengukuran ulang fitur reseller. Tidak ada Git operation atau deployment.

## Penyesuaian rincian harga, kartu diskon dan foto keranjang — 12 Oktober 2026

Arahan terbaru pemilik: **rincian produk tetap menampilkan harga normal; potongan hanya pada ringkasan total**. Baris produk pada keranjang, popup, QRIS dan draft WhatsApp kini menggunakan harga normal dan subtotal sebelum diskon. Snapshot tetap menyimpan harga efektif untuk menentukan nominal akhir; potongan tidak dihitung dua kali. Contoh 3 pack Siomay Ayam + 2 pack Udang Keju: rincian Rp111.000 + Rp78.000, subtotal Rp189.000, potongan Rp10.000, total akhir Rp179.000.

Tampilan ringkasan memakai label **Diskon reseller**, ikon tag, bingkai putus-putus, warna pink lembut, nominal tebal, serta hitungan jumlah pack × potongan per pack dan penjelasan minimum 5 pack. Font tetap memakai Nunito lokal dengan bobot/ukuran yang berbeda; tidak ada dependency atau font eksternal tambahan. Pada layar sempit, label dan nominal dapat menempati baris berbeda.

Audit 38 foto raster menemukan **32 foto tidak persegi**, termasuk Tahu Bom (800×656) dan Siomay Crab (800×665); Siomay Sosis 800×800. Bingkai persegi dengan `object-fit: contain` menyebabkan celah putih. Foto keranjang dan popup sekarang memakai `cover` dengan posisi tengah agar penuh tanpa distorsi; sebagian sisi gambar terpotong mengikuti rasio. File foto asli dan QR pembayaran tidak diubah. Daftar dimensi ada di `.data/audit/cart-photo-frame-audit.json`.

Pengujian yang diperluas juga menemukan tombol kuantitas bisa menyusut/terpotong dan isi kartu meluber pada layar kecil, khususnya Firefox/WebKit. Perbaikannya: tombol tidak menyusut, baris harga/jumlah boleh membungkus, serta judul dan tombol hapus memakai ruang yang sesuai. Pengukuran QA kini menunggu frame setelah resize sebelum membaca layout; pada Chromium, `innerWidth` bisa diperbarui sebelum CSS media query selesai diterapkan. Assertion overflow tetap aktif, termasuk pada kontrol kuantitas.

### Hasil verifikasi setelah penyesuaian tampilan

| Pemeriksaan | Hasil akhir |
| --- | --- |
| Regresi E2E lengkap | **195 lulus, 0 gagal, 0 skip, 0 flaky**, retries 0; 211,8 detik |
| Skenario reseller dalam regresi | **36 lulus**, enam profil browser, termasuk harga normal pada rincian dan potongan sekali di total |
| Upload/checkout | **47 lulus, 0 gagal**, termasuk batas 10 MiB, kegagalan jaringan dan fallback manual |
| UI tambahan | **7 profil lulus**, ditambah breakpoint, perubahan katalog dan sinkronisasi tab; 0 error JavaScript tak tertangani |
| Sintaks/tautan/aset | **23 file JavaScript, 5 halaman, 39 produk lulus** |
| Build produksi lokal | **Lulus** melalui runner E2E/upload/UI bergantian |

Lebar yang diuji: **320, 360, 375, 390, 412, 430, 600, 768, 820, 1024, 1280, 1366, 1440, 1920**, ditambah **359, 575, 576, 767, 991, 992, 1199, 1200** untuk breakpoint. Landscape/ruang keyboard: **844×390, 740×320, 390×300**. Lima halaman diuji pada Chromium/Firefox/WebKit; keranjang, diskon aktif, foto, QRIS dan popup diuji pada semua ukuran tersebut di enam profil. Pemeriksaan axe terhadap diskon aktif pada 320 px lulus untuk keranjang, QRIS dan popup. Screenshot detail foto dan diskon pada 320/820/1440 px diperiksa secara visual.

Artefak hasil akhir: `.data/audit/reseller-display-full-e2e-results.json`, `.data/audit/reseller-display-verification.json`, screenshot `reseller-photo-detail-*` dan `reseller-discount-detail-*` di `.data/audit/after/screenshots/chromium`, serta laporan upload/UI terbaru. Hasil percobaan yang gagal disimpan pada `reseller-display-initial-results.json`, `reseller-display-second-results.json` dan direktori `history`; masalah diperbaiki dan diuji ulang, tidak di-skip.

Semua pengujian tetap lokal. Android/iPhone adalah emulasi browser; HP fisik dan upload cloud Netlify pada domain produksi belum diuji ulang. Tidak ada pesan WA nyata, pembayaran nyata, commit, push atau deployment. Tidak ada masalah yang masih gagal pada cakupan regresi lokal ini.

## Aturan reseller aktif yang diperinci pemilik — 12 Oktober 2026

Ketentuan harga reseller toko berlaku untuk total **minimal 5 pack**, boleh campur produk/rasa:

- **Rp3.000 per pack** untuk produk di luar daftar pengecualian.
- **Rp2.000 per pack** untuk **Udang Keju, Bola Keju, Keichak, Tahu Bom, Lumpia Samosa, Pangsit Tenggiri, Pangsit Udang**.
- Di bawah 5 pack tidak ada potongan. Jumlah isi tidak dihitung sebagai jumlah pack. Ketersediaan produk tidak diubah.

Ketujuh produk ditemukan pada katalog. Nama “Samosa” dicocokkan dengan Lumpia Samosa dan “Pangsit tengiri” dengan Pangsit Tenggiri. Konfigurasi berada pada `DIMSUM_DATA.reseller`: `minimumPacks`, `discountPerPack`, dan `discountOverrides` berdasarkan ID produk yang sudah ada.

Keranjang, popup, QRIS dan draft WhatsApp memakai perhitungan yang sama. Rincian produk tetap harga normal. Potongan diperlihatkan sekali pada ringkasan total, dengan baris terpisah untuk jumlah pack × Rp3.000 dan jumlah pack × Rp2.000. FAQ dan ketentuan pada keranjang menjelaskan tujuh pengecualian dari konfigurasi yang sama. Snapshot harga diperiksa per produk; nominal lama dengan tarif yang tidak cocok perlu checkout ulang.

Contoh yang diverifikasi: **3 pack Siomay Ayam + 2 pack Udang Keju**. Subtotal **Rp189.000**; potongan **3 × Rp3.000 + 2 × Rp2.000 = Rp13.000**; total **Rp176.000**. Seluruh produk tersedia dan enam rasa Risoles juga diuji: 43 entri pack, subtotal Rp1.503.000, potongan Rp122.000, total Rp1.381.000. Bola Ikan yang belum tersedia tetap tidak bisa dipesan dan tidak ikut menentukan minimum pack.

### Hasil verifikasi aturan terbaru

| Pemeriksaan | Hasil |
| --- | --- |
| E2E lengkap | **201 lulus, 0 gagal, 0 skip, 0 flaky**, retries 0; 209,7 detik |
| Skenario reseller | **42 lulus** pada enam profil browser; batas 4/5/6 pack, ketujuh pengecualian, semua produk tersedia/rasa, snapshot, QRIS/COD, WhatsApp dan aksesibilitas |
| Upload/checkout | **47 lulus, 0 gagal**, termasuk batas 10 MiB dan fallback saat jaringan gagal |
| UI tambahan | **7 profil lulus**, breakpoint, sinkronisasi dua tab dan perubahan katalog; 0 error JavaScript tak tertangani |
| Pemeriksaan proyek | **23 file JavaScript, 5 halaman, 39 produk lulus** |
| Build produksi lokal | **Lulus**, dijalankan bergantian melalui ketiga runner |

Regresi mencakup 22 lebar dari 320–1920 px dan ukuran landscape/ruang keyboard yang tercantum pada hasil sebelumnya. Chromium, Firefox, WebKit, emulasi Pixel 7/iPhone 13, serta Google Chrome lokal diuji. Screenshot rincian diskon terbaru pada 320 dan 1440 px diperiksa secara visual; dua kelompok potongan sejajar dan tidak terpotong.

Artefak: `.data/audit/reseller-tiers-targeted-results.json`, `.data/audit/reseller-tiers-full-e2e-results.json`, `.data/audit/reseller-tiers-verification.json`, `.data/upload-test-results/report.json`, `.data/ui-test-results/report.json`, dan screenshot di `.data/audit/after/screenshots/chromium`.

Pengujian tetap lokal dan memakai emulasi untuk Android/iPhone; HP fisik dan layanan upload Netlify produksi belum diuji ulang. Tidak ada pesan WhatsApp atau pembayaran nyata, perubahan foto asli, commit, push maupun deployment. Semua pemeriksaan pada cakupan di atas lulus; performa Lighthouse tidak diukur ulang untuk perubahan aturan harga ini.
