# Website Dimsum Busipit

Website HTML, CSS, dan JavaScript untuk katalog, keranjang localStorage, checkout WhatsApp, dan upload bukti pembayaran opsional.

Untuk penugasan lokal, lihat [panduan Dimsum Busipit Lab](lab/README.md). Lab mencakup Docker Compose, Nginx, dua replika aplikasi, panel operasional, worker, dan uji beban. Panduan Netlify di bawah tetap berlaku untuk storefront.

## Menjalankan website

Untuk mencoba upload bukti pembayaran:

1. Jika memakai VS Code Live Server di port 5500, jalankan `PORT=5501 npm start` di terminal lain (Node.js 22.19 atau lebih baru). Jika Live Server tidak dipakai, jalankan `npm start` dan buka `http://localhost:5500`.
2. Buka halaman website dan pastikan server upload tetap berjalan saat mencoba checkout.
3. Pilih produk, buka keranjang, isi data, lalu pilih QRIS. Tekan Bayar dengan QRIS untuk membuka halaman pembayaran; pilih foto bukti jika ada, lalu tekan Sudah Bayar. Untuk COD, form langsung menyiapkan pesan WhatsApp.

Untuk melihat website saja, `index.html` juga bisa dijalankan melalui Live Server atau:

```bash
python3 -m http.server 5500
```

Lalu buka `http://localhost:5500`.

Live Server port 5500 dapat mengunggah melalui server lokal port 5501 jika keduanya berjalan. Server Python hanya menyajikan file statis; untuk menguji upload, gunakan salah satu cara di atas. Jika server upload tidak berjalan, checkout tetap membuka WhatsApp dengan petunjuk mengirim foto di chat.

## File penting

- `index.html` — halaman utama, produk pilihan, halal, FAQ, dan Cara Pesan.
- `katalog.html` — katalog semua produk.
- `cart.html` — keranjang, data pelanggan, dan pilihan QRIS/COD.
- `pembayaran.html` — QRIS, nominal total produk, ringkasan pesanan, bukti opsional, dan konfirmasi WhatsApp.
- `contact.html` — kontak dan Google Maps.
- `js/data.js` — data produk, WhatsApp, alamat, dan Instagram.
- `KATALOG-PRODUK.md` — daftar 39 produk yang disepakati beserta harga dan pasangan foto.
- `js/app.js` — pencarian, keranjang, localStorage, dan checkout.
- `server.js` — server website dan endpoint upload bukti pembayaran.
- `netlify/functions/` — upload, pembukaan tautan bukti, dan pembersihan bukti lama pada website Netlify.
- `netlify.toml`, `build.js`, dan `package.json` — konfigurasi build dan fungsi Netlify.
- `css/style.css` dan `css/responsive.css` — desain dan responsivitas.

## Catatan bisnis

- Semua pesanan dan chat diarahkan ke admin resmi Dimsum Busipit: **089672973782** (tautan WhatsApp memakai format internasional `6289672973782`).
- Ambil sendiri tersedia di lokasi Dimsum Busipit di Gresik.
- Ongkir tidak dihitung otomatis dan dikonfirmasi melalui WhatsApp.
- Aturan reseller asli: total minimal **5 pack**, boleh campur produk/rasa, mendapat **potongan Rp3.000 per pack**, kecuali **Udang Keju, Bola Keju, Keichak, Tahu Bom, Lumpia Samosa, Pangsit Tenggiri, Pangsit Udang** mendapat **Rp2.000 per pack**. Harga katalog dan rincian produk tetap harga normal; potongan ditampilkan sekali pada ringkasan total, dengan hitungan terpisah untuk masing-masing tarif. Di bawah 5 pack tidak ada potongan. Berlaku pada mini cart, keranjang, QRIS, dan rincian WhatsApp untuk QRIS/COD. Konfigurasi minimum, potongan umum dan tujuh pengecualian ada di `DIMSUM_DATA.reseller` dalam `js/data.js`.
- Pesanan baru diproses setelah dikonfirmasi penjual.
- Bagian Cara Pesan dan FAQ mengikuti alur QRIS/COD: pilih produk, isi data, bayar QRIS di halaman pembayaran atau pilih COD, lalu kirim pesanan ke WhatsApp.
- Metode pembayaran hanya QRIS dan COD. QRIS memakai gambar asli `assets/Pembayaran/QRIS.jpeg`, tanpa mengubah kode. Nominal pembayaran adalah total produk; ongkir delivery menyusul melalui WhatsApp sesuai konfirmasi pemilik. Untuk ambil sendiri, tidak ada ongkir.
- Bukti pembayaran ditawarkan pada halaman QRIS dan tetap opsional. Jika upload berhasil, tautan foto ditambahkan ke pesan WhatsApp. Jika gagal, pelanggan dapat mengirim foto langsung di chat. Tombol Sudah Bayar menyampaikan pernyataan pelanggan; penjual tetap memeriksa pembayaran secara manual.
- Di server lokal, foto upload disimpan di `.data/payment-proofs` (atau `PROOF_STORAGE_DIR`). Di Netlify, foto disimpan di Netlify Blobs sehingga tetap tersedia setelah deploy berikutnya. Bukti kedaluwarsa setelah 30 hari dan dibersihkan setiap hari.
- Tautan bukti dapat dibuka oleh siapa pun yang memilikinya; kirimkan hanya dalam chat pesanan.
- Saat mencoba dari `localhost`, tautan uji ikut masuk ke pesan WhatsApp tetapi hanya bisa dibuka dari komputer yang menjalankan server. Untuk penerima di perangkat lain, foto tetap perlu dilampirkan langsung di chat.

## Alur pembayaran QRIS

Tampilan QRIS berfokus pada area kode dengan bingkai persegi maksimal 380 piksel. CSS menggunakan bagian x=269, y=578, ukuran 600×600 dari poster asli 1134×1600; seluruh pola QR dan margin putih tetap terlihat. Tautan buka gambar dan Simpan QRIS menggunakan poster lengkap. Tombol Ubah data atau pesanan memakai bingkai; tombol Sudah Bayar memakai ikon, judul, dan keterangan terpisah. Setelah upload, struktur tombol dikembalikan dari markup awal agar tampilannya konsisten.

Data pelanggan dan salinan pesanan disimpan dalam `sessionStorage` pada tab yang sama saat form QRIS dikirim. Halaman pembayaran tetap memuat nominal dan pesanan tersebut saat dibuka ulang; perubahan keranjang setelahnya tidak mengubah nominal atau isi pesan dari pembayaran yang sedang dilakukan. Tautan Ubah data atau pesanan mengembalikan pelanggan ke keranjang dengan data terisi. Nominal selalu dihitung dari harga dan jumlah pack; data yang hilang, tidak valid, kedaluwarsa setelah 24 jam, atau sudah berubah harga/ketersediaannya diarahkan untuk mengisi pesanan kembali. Data pelanggan tidak dimasukkan ke URL halaman pembayaran.

Pesanan dan QRIS tidak diverifikasi sebagai pembayaran berhasil secara otomatis. Penjual memeriksa transaksi dan stok melalui WhatsApp. COD melewati halaman QRIS dan tidak menawarkan upload bukti.

## Netlify

Project ini menggunakan `npm run build` untuk menyalin website ke `dist`. Konfigurasi `netlify.toml` mengatur `dist` sebagai publish directory dan mengaktifkan Netlify Functions untuk upload serta tautan bukti. Domain yang dibeli di Hostinger cukup tetap diarahkan ke website Netlify; upload memakai domain website yang sedang dibuka.

Upload pada Netlify membutuhkan paket npm di `package.json` dan Node.js 22.19 atau lebih baru. Pelanggan bisa memilih foto maksimal 10 MB; browser memperkecil foto besar agar hasil upload di bawah batas server 4 MB. Jika endpoint upload tidak tersedia, checkout tetap menyiapkan pesanan WhatsApp dan pelanggan diminta mengirim foto secara manual.

Foto dibaca ke memori segera setelah dipilih, sebelum metadata ukuran file dari galeri diakses. Upload dan percobaan ulang memakai salinan tersebut untuk menghindari masalah file dari pemilih foto Chrome Android. Format dan batas 10 MB diperiksa dari isi salinan. Foto belum dikirim ke server sampai pelanggan menekan Sudah Bayar di halaman QRIS. Jika sambungan ke `/api/payment-proofs` gagal, upload mencoba XMLHttpRequest dan alamat `/upload-photo` pada fungsi Netlify yang sama.

Versi website di GitHub Pages tidak menjalankan Netlify Functions, sehingga di sana bukti pembayaran hanya bisa dikirim manual melalui WhatsApp.

## Menguji upload dan checkout

Jalankan `npm run test:upload`. Uji ini membangun website, membuka browser Chromium/Chrome/Brave yang tersedia, dan menjalankan server sementara dengan penyimpanan bukti yang terpisah. Tidak ada pesan WhatsApp yang dikirim. Hasil dan gambar tampilan tersimpan di `.data/upload-test-results`.

Uji mencakup desktop dan simulasi Android dengan layar 390×844: JPG/PNG/WebP, foto tepat 10 MB dan di atas batas, pembacaan file galeri, kompresi cadangan, pergantian foto, halaman QRIS, COD langsung ke WhatsApp, konfirmasi tanpa bukti, koneksi terputus, respons server tidak valid, serta total dan tombol keranjang. Uji juga memeriksa fokus tombol setelah perubahan keranjang, penolakan kolom wajib yang hanya berisi spasi, ambil sendiri tanpa alamat, dan penguncian checkout selama upload meskipun keranjang diperbarui. Simulasi browser tidak menggantikan pengujian pemilih foto pada HP Android fisik.

Untuk menguji kode frontend lokal yang terbaru dengan API Netlify online, gunakan `npm run test:upload -- --live=https://dimsumbusipit.shop`. Mode ini membutuhkan halaman checkout, pembayaran, dan aset QRIS versi terbaru yang sudah dipublikasikan. Mode ini mengganti respons JavaScript hanya dalam browser uji dan mengunggah gambar contoh ke API online; website yang dipublikasikan tidak diubah. Gambar contoh tidak berisi pembayaran nyata dan mengikuti masa kedaluwarsa bukti yang sama. Untuk menjalankan skenario tertentu saja, tambahkan misalnya `--filter="exact 10 MB"`.

## Aset

Katalog berisi 39 produk, termasuk Triangelkocoi dan Risoles yang dikonfirmasi pemilik. Bola Rambutan, Mozzarella, dan Siomay Udang berharga Rp37.000. Bola Ikan dan Triangelkocoi Rp37.000; Sosis Solo Rp15.000; Risoles Rp25.000 untuk semua rasa. Sebanyak 38 produk memakai foto sumber dari `assets/produk2026`: 12 PNG hasil expand yang disetujui dan 26 JPEG sumber. Foto baru Siomay Nori, Pangsit Tenggiri, Pangsit Udang, Lumpia Samosa, dan Tahu Bom sudah diterapkan. Foto final hasil expand berada langsung dalam produk2026; folder sementara beserta halaman preview dan catatan edit telah dihapus sesuai instruksi pemilik. Sumber foto asli tetap tersedia. Jumlah isi serta bahan hanya menggunakan data yang diberikan; ID produk lama tetap dipakai untuk keranjang tersimpan. Berkas tersembunyi seperti ZIP unduhan sementara tidak disalin ke build.

Bagian halal memakai aksen ungu, kartu identitas sertifikat, tombol untuk membuka sertifikat, serta bingkai dengan dekorasi lingkaran dan pola titik. Dekorasi berada di luar gambar sertifikat. Daftar menu memakai latar cokelat, aksen kuning, statistik yang mengikuti katalog, ilustrasi dimsum pada layar lebar, serta foto kecil dan isi per pack pada tiap menu. Foto menu disembunyikan pada layar di bawah 360 piksel untuk memberi ruang pada nama dan harga. Pencarian dan tombol tambah tetap memakai data produk terkini.

Bagian halal tetap menampilkan pratinjau sertifikat awal melalui WebP lossless `assets/optimized/sertifikat-halal-busipit-qr.webp` (piksel identik dengan PNG sumber). QR tambahan di footer semua halaman, berasal dari `sertifikat halal/qrserti.png`, disalin tanpa perubahan ke `assets/optimized/qrserti.png`, dan bisa dibuka dalam ukuran penuh. Berkas sertifikat asli yang memuat nomor disimpan lokal di `.data/private-certificates` dan tidak disertakan dalam build.

Beranda menampilkan Best Seller terlebih dahulu, lalu produk lain yang diacak setiap halaman dibuka tanpa duplikat. Jumlah kartu dibulatkan agar baris terakhir penuh sesuai kolom layar: 10 kartu pada 2 kolom, 9 pada 3 kolom (3×3), 12 pada 4 kolom, dan 10 pada 5 kolom. Jumlahnya mengikuti perubahan ukuran layar tanpa mengacak ulang pilihan yang sedang dilihat. Sumbernya hanya produk di `js/data.js`; jika produk tersedia lebih sedikit, seluruh produk yang ada ditampilkan. Label Best Seller juga muncul di katalog, dengan produk pin di urutan pertama. Untuk mengganti produk pin, ubah penanda `pinned` pada data produk.

Daftar menu, jumlah produk, dan harga mulai mengikuti seluruh `DIMSUM_DATA.products` dari `js/data.js`. Menambah, menghapus, atau mengubah produk di sumber data akan diterapkan setelah halaman dimuat ulang. Daftar menu mendukung pencarian nama/komposisi dan penambahan langsung ke keranjang.

Keranjang pop-up tampil di beranda, katalog, dan kontak saat berisi produk. Panel terbuka setelah produk ditambahkan; pelanggan dapat mengubah jumlah, menghapus produk, atau melanjutkan ke checkout. Saat kosong, seluruh widget hilang. Halaman checkout memakai keranjang lengkap. Isi keranjang dan penanda produk yang dipilih disinkronkan lewat penyimpanan browser, termasuk antar tab.

Ikon antarmuka SVG tersimpan di `js/icons.js` agar ukuran, ketebalan garis, dan posisi konsisten. Peta memakai koordinat dari tautan Maps toko: `-7.173804, 112.615928`, dengan penanda lokasi merah.

Kartu produk beranda dan katalog memakai grid responsif: 2 kolom di bawah 576 px, 3 kolom mulai 576 px, 4 kolom mulai 768 px, dan 5 kolom mulai 1200 px. Harga di bawah nama, tombol Tambah tetap setinggi minimal 44 px, dan bahan tampil langsung dengan teks kecil di kartu. Jumlah isi dan bahan mengikuti data produk; data yang belum diisi tidak ditampilkan. Bar keranjang bawah memakai tinggi minimum 56 px dan tetap menampilkan jumlah serta total pesanan.

Jalankan `npm run test:ui` untuk menguji 7 ukuran layar: 1440, 1024, 768, 600, 390, 320 piksel dan posisi mendatar 844×390. Uji mencakup jumlah kartu per baris, tinggi kartu HP, ukuran tombol, bahan yang langsung terlihat, ukuran bar keranjang, popup kosong/terisi, kuantitas, penghapusan, fokus dan Escape, pencarian, urutan Best Seller, posisi tengah ikon, teks terpotong, serta penambahan/penghapusan/perubahan harga pada data sementara. Uji halaman pembayaran juga memeriksa nominal, QRIS tanpa distorsi, data saat buka ulang/kembali, QRIS tanpa bukti, COD langsung ke WA, serta pilihan rasa Risoles dan ambil sendiri. Tangkapan layar dan laporan disimpan di `.data/ui-test-results`. Uji berjalan lokal; perangkat HP disimulasikan lewat browser.
# DimsumBusipitv3

Harga produk yang belum dikonfirmasi disimpan sebagai `null` di `js/data.js`. Produk dengan harga kosong atau nol tetap muncul di katalog, harga `--`, dan tombol Belum tersedia dinonaktifkan.  Daftar menu juga menonaktifkan tombol tambah; logika keranjang menolak produk tanpa harga positif, termasuk klik buatan dan produk dalam keranjang tersimpan. Harga mulai hanya menggunakan produk dengan harga positif. Untuk mengaktifkan produk, isi harga yang benar dan muat ulang halaman.

## Pilihan rasa produk

Risoles memakai ilustrasi standar sementara dan enam rasa di `productDetails.risoles.variants` dalam `js/data.js`: Ragout Creamy, Ayam Spicy Lava, Cokelat Keju Lumer, Stroberi Keju Lumer, Mayo Sosis Lumer, dan Mentai Smoked Beef Lumer. Harga seluruh pilihan mengikuti harga produk, Rp25.000. Tombol Pilih rasa membuka dialog; pelanggan harus memilih satu rasa sebelum menambah ke keranjang. Menambah rasa yang sama menaikkan jumlahnya; rasa berbeda disimpan terpisah dan muncul di pesan WhatsApp.

Format keranjang lama `{id, qty}` tetap didukung. Produk berpilihan menyimpan `{id, qty, variant}`; rasa yang sudah dihapus atau tidak valid disaring saat keranjang dibaca. Kuantitas dan penghapusan hanya berlaku pada baris rasa yang dipilih. Produk dengan daftar `variants` kosong ditampilkan beserta harga, namun belum dapat dipesan sampai pilihan diisi.

## Bahan dan ketersediaan produk

Bahan produk dikonfirmasi pemilik melalui ingredient.txt dan disimpan di `productDetails` pada `js/data.js`. Ejaan dirapikan; Siomay Nori berisi daging ayam, daun wansui, nori, wortel. Udang Tempura memakai data lama; Mix memakai `description` tentang campuran varian acak tanpa awalan Bahan. Jumlah isi telah diperbarui sesuai TXT dan konfirmasi pemilik. TXT sumber dihapus setelah penerapan selesai.

Bola Ikan tidak diproduksi lagi dan memakai `available: false`. Produk tetap muncul dengan harga tersimpan, foto hitam putih melalui `.product-card--unavailable`, dan tombol Belum tersedia. Pemeriksaan ketersediaan berlaku pada daftar menu, penambahan produk, serta penyaringan keranjang tersimpan sehingga produk ini tidak masuk pesan checkout.

## Isi per pack

Semua Siomay isi 20 kecuali Siomay Udang isi 15. Produk lainnya isi 15, dengan pengecualian Udang Tempura isi 10, Keju Lumer isi 6, dan semua rasa Risoles isi 5. Nilai `quantity` tampil sebagai badge kotak bersudut membulat di kanan atas foto pada kartu beranda dan katalog. Ukurannya seragam 46×26 piksel, dengan label ISI kecil dan angka yang lebih besar di tengah. Best Seller berada di kiri atas; angka isi tidak diulang di bawah foto. Keranjang checkout tetap menampilkan isi per pack pada keterangan produk. Kuantitas keranjang tetap menghitung pack, harga tetap per pack.

## Foto yang memenuhi bingkai kartu

Foto pada `.product-card__media` memakai `object-fit: cover` dengan posisi tengah dan bingkai sekitar 50:41. Foto diskalakan proporsional agar sisi bingkai terisi penuh; bagian tepi latar menyesuaikan rasio, tanpa meregangkan gambar. Audit 38 foto menemukan 25 foto dengan perbedaan rasio lebih dari 1%; 12 PNG hasil expand dan satu JPEG sudah mendekati rasio bingkai. Ilustrasi sementara Risoles mengikuti bingkai yang sama.

Audit dimensi tersimpan dalam `.data/ui-test-results/photo-frame-audit.json`. Uji UI memastikan semua 39 gambar terbaca, memenuhi bingkai, badge tidak bertabrakan, serta menyimpan screenshot katalog desktop dalam empat bagian dan beberapa kartu contoh di HP.

### Logo QRIS

Kolom metode pembayaran menampilkan logo QRIS saat QRIS dipilih; pilihan COD tetap menggunakan teks. Pemilih tetap memakai elemen `select` bawaan browser agar dapat digunakan dengan sentuhan dan keyboard. Logo juga tampil di atas kode QR pada halaman pembayaran, dengan ukuran menyesuaikan layar. Kode QR pembayaran dan file unduhan memakai gambar merchant asli.

Aset vektor `assets/Pembayaran/qris-logo.svg`: logo Bank Indonesia dari [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Logo_QRIS.svg), bersumber dari materi sosialisasi Bank Indonesia.

## Audit dan pengujian otomatis

Hasil audit 11 Oktober 2026 ada di [AUDIT.md](AUDIT.md). Node.js minimal **22.19.0** berlaku untuk seluruh toolchain QA/build. Website pelanggan tetap HTML/CSS/JavaScript biasa; Playwright, axe-core, Lighthouse, dan Sharp hanya dependency pengembangan/build.

Persiapan:

```bash
npm ci
npx playwright install --with-deps chromium firefox webkit
```

Jalankan perintah berikut **bergantian sampai selesai**, karena beberapa pengujian membangun folder `dist` yang sama:

```bash
npm run check
npm run test:backend
npm run test:e2e
npm run test:upload
npm run test:ui
npm run audit:performance
npm audit
npm run build
```

- `check`: pemeriksaan sintaks JavaScript, ID HTML, tautan/aset lokal, dan data katalog. Tidak ada konfigurasi ESLint atau TypeScript dalam proyek ini.
- `test:backend`: fungsi Netlify memakai penyimpanan tiruan terisolasi; traversal server lokal diperiksa lewat HTTP nyata.
- `test:e2e`: Chromium, Firefox, WebKit, emulasi Android/iPhone, serta Google Chrome jika terpasang di lokasi yang dikenali konfigurasi. Menguji lima halaman pada 22 lebar layar, navigasi keyboard/sentuhan, pencarian, varian, keranjang, checkout, bukti, offline, validasi, dan aksesibilitas. Server/penyimpanan uji sementara terpisah dari bukti pelanggan.
- `test:upload` dan `test:ui`: regresi yang sudah ada, termasuk foto tepat 10 MB, retry, QRIS, COD, dan penyesuaian data katalog sementara.
- `audit:performance`: Lighthouse mobile lokal untuk beranda dan katalog. Port default 5531; dapat diganti melalui `AUDIT_PORT`. Browser dapat ditentukan melalui `CHROME_PATH`.

Laporan JSON/HTML, trace kegagalan, dan screenshot ada di `.data/audit`; hasil lama di `.data/ui-test-results` serta `.data/upload-test-results`. Laporan E2E disalin ke `.data/audit/history` setelah setiap eksekusi. Tidak ada pesan WhatsApp/pembayaran nyata yang dikirim oleh pengujian lokal. Emulasi tidak menggantikan pengujian HP fisik maupun Netlify produksi.

Untuk menjalankan ulang bagian tertentu:

```bash
npm run test:e2e -- --project=webkit --grep accessibility
```

Pada lingkungan Arch Linux audit ini, WebKit menggunakan library kompatibilitas pribadi di luar proyek, `~/.cache/dimsum-qa/webkit-libs`. Wrapper mengenali lokasi itu jika tersedia. Pengguna pada OS yang didukung Playwright cukup menggunakan instalasi browser/dependency normal di atas; library OS tidak dibundel ke website.

## Foto dan font hasil optimasi

Sumber katalog tetap berada di `assets/produk2026`. Untuk mengganti foto, ubah sumber di `js/data.js`, lalu jalankan `npm run build`. Build otomatis membuat WebP 96/400/800 piksel dalam `assets/optimized/products`. Foto sumber tidak ditimpa; perubahan sumber membangkitkan ulang varian. `sourceImage` menyimpan pasangan sumber untuk katalog, sementara `image`, `imageSmall`, dan `imageSrcset` mengikuti hasil build. Risoles tetap memakai placeholder.

Kartu memakai `srcset`/`sizes` sesuai kolom responsif; daftar menu dan mini cart memakai thumbnail 96 piksel. Sertifikat memakai WebP lossless dengan piksel identik; tautan buka sertifikat dan unduhan QRIS tetap memakai gambar aslinya.

Font Nunito yang sama disimpan lokal di `assets/fonts/nunito-latin-variable.woff2`, memakai `font-display: swap` dan preload. Lisensi SIL Open Font License tersedia di `assets/fonts/OFL.txt`. Halaman tidak lagi bergantung pada permintaan Google Fonts untuk teks.

### Regresi harga reseller

`npm run test:e2e -- --grep reseller` memeriksa batas 4/5/6 pack, campuran tarif Rp3.000/Rp2.000, ketujuh pengecualian, seluruh produk tersedia dan enam rasa Risoles, sinkronisasi antar tab, harga normal pada rincian produk, subtotal/potongan/total, snapshot pembayaran, upload bukti, QRIS/COD, penolakan harga/kuantitas/aturan lama yang tidak cocok, serta ringkasan diskon/foto kotak pada 22 lebar 320–1920 px dan landscape. Pemeriksaan aksesibilitas mencakup diskon aktif pada keranjang, QRIS dan popup. Contoh 3 pack Siomay Ayam + 2 pack Udang Keju: rincian Rp111.000 + Rp78.000, subtotal Rp189.000, potongan 3 × Rp3.000 + 2 × Rp2.000 = Rp13.000, total Rp176.000. Snapshots menyimpan harga normal dan harga setelah potongan; nominal pembayaran tetap berdasarkan pesanan saat checkout walaupun keranjang berubah setelahnya. Snapshot lama yang tidak cocok dengan aturan/harga terbaru diarahkan untuk mengisi checkout kembali.

## Sistem voucher dan admin

Panduan konfigurasi database, akun admin, aturan klaim/reseller, timer QRIS dan batas lingkungan ada di [VOUCHER-SYSTEM.md](VOUCHER-SYSTEM.md). Laporan pengujian ada di [VOUCHER-AUDIT.md](VOUCHER-AUDIT.md).

`admin-voucher.html` adalah panel asli dengan autentikasi server. `admin-voucher-preview.html` dan `voucher-preview.html` hanya prototipe data contoh. Pelanggan tetap tanpa login.

Jalankan `npm run test:vouchers` untuk backtest, keamanan dan persistensi; `npm run test:e2e -- tests/voucher-live.spec.mjs` untuk alur browser asli. Database online/environment variables wajib disiapkan **sebelum deploy versi checkout voucher ini**. Tidak ada kredensial admin bawaan.
