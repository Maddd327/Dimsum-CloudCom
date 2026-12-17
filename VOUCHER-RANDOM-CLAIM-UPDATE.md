# Update voucher acak: form lengkap, penawaran dan caption

Tanggal: 14 Oktober 2026. Baseline: `cd489c1` (VoucUpdateFinal). **Status: perubahan terverifikasi; rilis `voucherFinalV2` telah disetujui pengguna pada 14 Oktober 2026.**

## Penyebab yang ditemukan

Voucher yang dilaporkan masih tercatat sebagai **rancangan**, diperiksa menggunakan query baca saja. Rancangan harus di-Generate sebelum dapat dipilih sebagai hadiah kampanye. Pilihan **Tampilkan di beranda** pada form voucher adalah klaim publik untuk ongkir; voucher produk acak memakai **Hadiah acak** dan tetap private.

Alur hadiah acak sebelumnya langsung membuat klaim saat menang. Pengguna memperjelas aturan: hadiah menjadi penawaran pribadi dahulu, baru aktif setelah tombol Klaim ditekan. Implementasi disesuaikan dengan aturan tersebut.

## Perubahan

- Undian mengalokasikan penawaran ke browser penerima. Penawaran terlihat di beranda sampai batas klaim voucher; browser yang tidak terpilih tidak menerima voucher tersebut.
- Penawaran belum dapat dipakai pada checkout. Tombol Klaim membuat kepemilikan dan memulai durasi dari waktu server; refresh tidak memperpanjang tanggal batas klaim.
- Jatah menunggu klaim terlindungi dari browser lain dan pemilihan bersamaan. Admin melihat angka menunggu klaim terpisah dari sudah klaim; kuota tidak dapat diturunkan di bawah jumlah klaim dan alokasi aktif.
- Klaim lama tetap dimiliki hingga expiry semula. Hadiah lama yang dahulu sudah otomatis diklaim tidak dihidupkan ulang atau dicabut. Kode diterbitkan ulang tetap memakai ID baru.
- Nama kampanye menjadi judul. Caption opsional maksimal 300 karakter tersedia pada menu Hadiah acak, tersimpan di server dan tampil sebagai teks di teaser, penawaran dan popup. Markup di-escape.
- Penawaran/popup yang melewati tenggat berhenti menawarkan klaim menggunakan clock browser yang disinkronkan dari server, tanpa polling API tiap detik.
- Tanggal kampanye mengikuti tanggal lokal admin, termasuk sekitar tengah malam WIB. Kontrol tanggal pada layar kecil disusun satu kolom, teks panjang dibungkus dan label kuota tetap ringkas.
- Bantuan `?` menjelaskan beda klaim publik ongkir dan pembagian hadiah acak. Desain, harga katalog, QRIS/WhatsApp dan aturan reseller tetap mengikuti fitur yang sudah ada.
- Metadata baru memakai JSON yang sudah ada; tidak membutuhkan database baru, dependency baru atau migrasi SQL tambahan.

## Verifikasi tahap awal: penawaran dan caption

| Pengujian | Lulus | Gagal |
| --- | ---: | ---: |
| E2E: Chromium, Firefox, WebKit, Android Chrome/iOS Safari emulasi | 200 | 0 |
| Backtest, keamanan, persistence | 102 | 0 |
| Backend | 5 | 0 |
| PostgreSQL native: backtest | 89 | 0 |
| PostgreSQL: dua pool independen | 3 | 0 |
| **Total** | **399** | **0** |

Browser memakai 0 retry dan tidak ada skip/flaky pada putaran final. Check JavaScript/aset, production build dan git diff check lulus. Layout hadiah/admin diperiksa pada 320–1920 px, termasuk landscape dan tinggi keyboard. Test juga memeriksa caption XSS, peserta lain, refresh, expiry, slot terakhir, rollback, persistence, QRIS/COD, reseller dan hak klaim lama. Kasus dua pool menempatkan 30 calon penerima pada satu slot; hanya satu mendapat penawaran. Klaim bersamaan oleh penerima hanya berhasil satu kali.

Putaran awal dan kegagalan tidak disembunyikan: pertama selector halaman depan yang baru terlalu sempit sehingga beranda tidak dikenali; kemudian putaran gabungan 120 tes menghasilkan 114 lulus/6 gagal pada layout kecil dan efek kampanye yang tersisa dari tes yang berhenti. Setelah perbaikan, enam tes terfokus lulus, lalu seluruh matrix terdampak dijalankan kembali dan menghasilkan 200/200 lulus.

## Pembaruan lanjutan: membuat voucher langsung di Hadiah acak

Permintaan berikutnya adalah agar admin tidak diwajibkan memilih kode yang sudah diterbitkan dari menu lain. Menu Hadiah acak sekarang menyediakan pilihan default **Buat voucher acak baru** dengan pengaturan manfaat rupiah/persen/ongkir, produk, min/maks pack, batas pack diskon, nominal minimum, kode manual/otomatis, jumlah kode, kuota per kode, durasi setelah klaim, tenggat dan aturan reseller. Pengaturan bidang dan pembacaan konfigurasi dipakai bersama dengan form voucher biasa; ID, pilihan produk dan state edit kedua form tetap terpisah.

Nama kampanye/caption, peluang, kuota per periode, minimal pesanan sebelumnya serta tanggal kampanye diatur pada form yang sama. Preview mengikuti isian dan simulasi server menampilkan contoh total/batas biaya. Mode **Gunakan voucher yang sudah dibuat** tetap tersedia.

**Generate & aktifkan hadiah acak** memakai endpoint admin baru dengan satu transaksi database. Bila penerbitan atau validasi kampanye gagal, kode/rancangan/kampanye baru semuanya dibatalkan. Payload dan referensi permintaan tetap dipakai saat respons hilang atau tombol diulang; kampanye dan kode tidak digandakan. Kampanye baru menampung maksimal 30 kode sesuai batas pool yang sudah ada. Tidak ada dependency atau migrasi tambahan.

Pengujian awal menemukan dua kasus tenggat clone belum terisi; nilai default sudah disalin. Matrix berikutnya menemukan klik Safari hilang ketika event change menulis ulang isi tombol sebelum click. Teks tombol sekarang hanya diperbarui ketika mode benar-benar berubah. Semua tujuh tes distribusi WebKit lulus pada pemeriksaan terfokus setelah perbaikan tersebut. Pemeriksaan final diperluas ke enam profil dan kasus respons generate hilang.

Verifikasi akhir untuk form lengkap:

| Pengujian | Lulus | Gagal |
| --- | ---: | ---: |
| E2E distribusi + retry respons hilang, enam profil termasuk iPad | 48 | 0 |
| Backtest, keamanan, persistence | 106 | 0 |
| Backend | 5 | 0 |
| PostgreSQL native: backtest | 92 | 0 |
| PostgreSQL: pool independen | 4 | 0 |
| **Total terfokus** | **255** | **0** |

E2E final memakai 0 retry, 0 skip dan 0 flaky. Form dan popup diperiksa pada lebar 320–1920 px. Perangkat HP/tablet memakai emulasi, bukan hardware fisik. Uji pool independen mengirim 20 permintaan generate yang sama secara bersamaan; hasilnya satu kampanye dan tiga kode. Uji respons hilang melalui browser memastikan payload/key retry identik dan hanya satu kode/kampanye tercatat. Check 46 file JavaScript/aset, build dan git diff check lulus.

Regresi checkout/riwayat/admin yang lain menghasilkan **168/168 lulus** pada enam profil. Matrix awal 210 tes berjalan pada fixture yang disalin sebelum perbaikan klik Safari: 201 lulus dan 9 gagal, semuanya pada tiga kasus distribusi di WebKit/iOS/iPad. Fixture awal tetap menyelesaikan uji regresi; seluruh kasus distribusi kemudian dijalankan ulang dengan kode yang sudah diperbaiki dan menghasilkan 48/48 lulus termasuk kasus baru respons generate hilang. Kegagalan awal tidak dihitung sebagai lulus atau disembunyikan. Total verifikasi terfokus + regresi lain: **423 lulus**, tanpa kegagalan yang belum ditangani.

Bukti tambahan: `.data/audit/random-builder-unit.log`, `random-builder-backend.log`, `random-builder-native-backtest.log`, `random-builder-native-pools.log`, `random-builder-browser.log`, `random-builder-targeted.log`, `random-builder-targeted.json` serta screenshot dalam `.data/audit/random-builder/`.

## Batas pengujian dan rilis

Semua mutasi menggunakan database QA terpisah; pembacaan data pengguna hanya query read-only untuk diagnosis rancangan. Tidak membuat atau mengaktifkan voucher/kampanye di production, mengirim WhatsApp atau melakukan pembayaran nyata. Cluster PostgreSQL QA telah dihentikan. HP fisik belum diuji.

Kesempatan masih per browser, per kampanye/periode. Untuk satu kesempatan keseluruhan per minggu, aktifkan satu kampanye mingguan; beberapa kampanye memberi kesempatan berbeda. Teaser nama/caption kampanye dapat dilihat umum, sedangkan penawaran dan kode hadiah hanya dikirim ke penerima yang terpilih.

Pengguna memberi izin khusus untuk menerbitkan update ini dengan nama `voucherFinalV2` pada 14 Oktober 2026. Hasil verifikasi setelah deploy dicatat terpisah; izin ini berlaku untuk update voucher ini.

## Cara mencoba contoh lokal

- Pelanggan: http://127.0.0.1:5538/
- Admin: http://127.0.0.1:5538/admin-voucher.html
- Akun QA khusus contoh: qa@example.test / isolated-test-password. Ini bukan kredensial admin production.
- Kode contoh: DEMO-KEJUTAN. Peluang demo 100% agar mudah diperiksa; peluang kampanye asli mengikuti pilihan admin.
- Di halaman pelanggan, hadiah belum aktif sampai tombol Klaim ditekan. Setelah klaim, masa aktif 24 jam dan potongan Rp3.000/pack berlaku untuk maksimal dua pack Siomay pada pesanan 1–4 pack.

Bukti: `.data/audit/gift-claim-update/verification-summary.json`, `browser-final.json`, `unit-final.log`, `backend-final.log`, `native-backtest.log`, `native-pools.log`, serta screenshot `customer-preview-390.png`. Bukti browser tahap awal disimpan dalam `gift-claim-update/browser-final.json`; hasil final form lengkap memakai `random-builder-targeted.json`. HTML default dari matrix awal masih memuat kegagalan Safari sebelum perbaikan, bukan hasil rerun final.
