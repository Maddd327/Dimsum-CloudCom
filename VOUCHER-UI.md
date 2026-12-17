# Preview UI voucher — arsip tahap desain

> Sistem asli sudah diimplementasikan. Lihat [VOUCHER-SYSTEM.md](VOUCHER-SYSTEM.md). Dokumen ini mencatat prototipe terpisah; admin contoh sekarang berada di `admin-voucher-preview.html`, sedangkan `admin-voucher.html` membutuhkan login server.

## Cara meninjau

Buka melalui Live Server atau `npm start`:

- `voucher-preview.html`: beranda promo, popup Voucher Saya, riwayat pelanggan, popup hadiah, checkout, dan QRIS.
- `admin-voucher-preview.html`: tampilan login admin. Tekan **Buka preview panel** untuk meninjau ringkasan, form voucher, keranjang rancangan, daftar kode, hadiah acak, serta riwayat.

Pada `npm start`, alamat default adalah `http://localhost:5500/voucher-preview.html` dan `http://localhost:5500/admin-voucher-preview.html`. Kedua file juga masuk ke hasil build agar bisa ditinjau pada deploy yang dilakukan sendiri oleh pemilik.

## Ruang lingkup

Ini prototipe visual yang dapat diklik, menggunakan data contoh. Belum ada login sungguhan, database voucher, undian, klaim, penguncian kuota, pemakaian voucher, atau penghitungan diskon voucher pada pesanan asli.

Halaman admin preview boleh dibuka siapa saja dan hanya memuat contoh. Ini bukan panel admin dengan perlindungan akses. Jangan memasukkan kredensial atau data pelanggan nyata. Kolom login sengaja dinonaktifkan sampai autentikasi dibuat pada tahap berikutnya.

Interaksi rancangan, edit/hapus, contoh kode, filter, penghentian klaim, dan kampanye hanya mengubah tampilan di memori halaman; refresh mengembalikannya ke awal. Salin laporan/CSV berlabel data contoh. Tombol WhatsApp dan upload tidak mengirim pesan/file. Tampilan timer bersifat contoh, bukan masa aktif voucher sungguhan.

## Desain yang tersedia

- Kartu voucher dengan bentuk tiket, manfaat, kode, syarat, batas pack, dan waktu aktif.
- Popup pelanggan dengan tab aktif/riwayat, kolom kode, keadaan kosong, dan detail pesanan.
- Popup hadiah ringan, dapat ditutup dan menghormati pengaturan reduced motion.
- Contoh checkout 5 pack Ayam: subtotal Rp185.000, voucher 2 × Rp4.000 dan reseller 3 × Rp3.000, total Rp168.000.
- QRIS dengan contoh timer 5 menit, ringkasan kode dan pembagian potongan, upload opsional, serta tombol konfirmasi.
- Panel admin dengan formulir manfaat rupiah/pack, rupiah belanja, persen, gratis ongkir, dan subsidi ongkir; pilihan produk memakai katalog yang ada.
- Syarat min/maks. pesanan, batas pack diskon, nilai maksimum diskon, wilayah ongkir, jumlah kode, kuota browser per kode, durasi jam/hari, dan batas klaim.
- Simulasi visual memakai harga contoh Rp37.000, bukan mesin penghitungan pesanan final.
- Keranjang rancangan, edit/hapus, contoh pembuatan beberapa kode, detail, pencarian/filter, salin laporan dan CSV.
- Penghentian klaim baru dengan dialog yang menjelaskan hak pemilik sebelumnya.
- Tampilan kampanye hadiah acak dan riwayat aktivitas.

## Pemisahan dari website asli

HTML storefront, `js/app.js`, harga katalog, penyimpanan keranjang, alur QRIS/COD, dan API upload tidak diubah untuk preview ini. CSS dan JavaScript preview hanya dimuat pada dua halaman tersebut. Ikon baru ditambahkan pada pustaka SVG yang sudah ada. Build, server lokal, dan pemeriksa aset mengenali kedua halaman baru.

## Verifikasi

`npm run check` memeriksa sintaks JavaScript dan tautan/aset semua halaman. `npm run test:e2e -- tests/voucher-ui.spec.mjs` menguji interaksi preview, formulir, ekspor, popup, keadaan kosong, input tidak valid, serta memastikan tidak ada request mutasi, perubahan keranjang/pesanan, atau pengiriman WhatsApp pada alur preview.

Pengukuran layout mencakup 320, 360, 375, 390, 412, 430, 520, 600, 768, 820, 900, 1024, 1100, 1280, 1366, 1440, dan 1920 px; pelanggan juga diperiksa pada landscape 844 × 390. Screenshot ada di `.data/audit/voucher-ui/`. Pengujian mobile memakai emulasi browser, bukan HP fisik.

Hasil verifikasi 12 Oktober 2026:

- 48 pengujian preview lulus pada Chromium, Firefox, WebKit, emulasi Android Chrome, emulasi iOS Safari, dan Google Chrome.
- Termasuk pemeriksaan axe WCAG A/AA pada beranda preview, popup, login, dan form admin; pemeriksaan otomatis bukan sertifikasi aksesibilitas menyeluruh.
- 21 pengujian regresi storefront/reseller/mobile pada Chromium lulus: keranjang, varian, validasi, QRIS/COD, upload, storage, dan diskon reseller.
- 5 pengujian backend yang sudah ada lulus; tidak ada API voucher baru pada tahap ini.
- Build berhasil sebagai bagian dari E2E; `npm run check` dan `git diff --check` lulus.
- Kedua halaman preview merespons HTTP 200 pada Live Server lokal port 5500.

## Tahap selanjutnya

Desain telah disetujui dan integrasi asli sudah tersedia di VOUCHER-SYSTEM.md. Catatan rencana tahap sebelumnya: integrasikan komponen ke halaman pelanggan asli dan pasang autentikasi admin, penyimpanan online, validasi server, klaim/pemakaian atomik, kalkulasi voucher/reseller, freeze QRIS, riwayat, serta pengujian logic. Fonnte dan QRIS dinamis tidak termasuk tahap ini.

## Revisi UI pelanggan — tampilan ringkas

Atas permintaan pemilik, banner besar dan ilustrasi beranda diganti bar Voucher Saya serta kartu promo kecil. Kartu menampilkan manfaat, syarat singkat, kode, dan timer; syarat lengkap dibuka dengan tombol. Popup hadiah memakai ringkasan potongan tanpa kartu besar atau ilustrasi berukuran besar.

Popup pelanggan berada di tengah layar, lebarnya maksimal 360 px, tingginya maksimal 440 px atau 62% tinggi viewport. Pada HP tersedia ruang di keempat sisi; isi popup dapat digulir. Tombol tetap memiliki tinggi minimal 44 px dan input memakai font 16 px.

Kartu voucher memakai tiga baris ringkas dengan tombol Pakai/Klaim di samping. Menekan informasi kartu membuka popup syarat terpisah dengan tombol kembali ke daftar voucher. Pada emulasi checkout berukuran 390 × 844 px, tinggi setiap kartu sekitar 71 px dan ketiga kartu terlihat utuh dalam popup.

Penyesuaian gaya hanya dimuat oleh `voucher-preview.html` melalui `css/voucher-customer.css`. Desain panel/login admin yang sudah disetujui tetap memakai stylesheet sebelumnya. Tes responsive juga memeriksa batas ukuran dan posisi tengah popup pelanggan.

Verifikasi revisi terbaru: 16 tes lulus pada emulasi Android Chrome dan iOS Safari, serta 6 tes pelanggan/aksesibilitas lulus pada Chromium desktop. Pemeriksaan mencakup lebar 320–1920 px, orientasi landscape, batas tinggi kartu, popup syarat, dan regresi interaksi preview. `npm run check` serta `git diff --check` lulus. Pengujian ini menggunakan browser lokal dan emulasi, bukan perangkat fisik.
