# Sistem voucher Dimsum Busipit

## Status

Logic voucher dan checkout sudah terhubung ke server, bukan data contoh. Pada 13 Oktober 2026 pemilik membuat database Neon Free di Ohio dan mengisi `.env` privat. Koneksi PostgreSQL online berhasil diverifikasi, migrasi sampai versi 2 sudah diterapkan, dan backend lokal port 5501 sudah memakai Neon. Pemilik kemudian mempublikasikan branch Git `voucher-preview` (commit `caa9d9c`) dan membuat Pull Request #1. Setelah empat variabel dilengkapi untuk Deploy Previews dan deployment diulang pukul 10:08 WIB, bootstrap, session dan wallet pada Netlify menghasilkan HTTP 200; akses admin anonim ditolak HTTP 401. Pemilik mengonfirmasi login admin online berhasil. Koneksi Netlify Functions ke database kini terbukti berjalan. Belum ada voucher/order uji yang dibuat pada hosting preview, aktivasi production, pembayaran atau pesan WhatsApp nyata. Hasil dan batas pengujian browser hosting dicatat pada bagian 15 VOUCHER-AUDIT.md.

**Aktivasi production tetap memerlukan verifikasi konfigurasi lewat lingkungan preview dan izin deploy pemilik.** Checkout baru memerlukan server/database untuk menghitung nominal dan mengonfirmasi pesanan. Tanpa konfigurasi, server mengembalikan error konfigurasi dan tidak menghabiskan voucher.

Pelanggan tidak perlu login. Panel pengelolaan menggunakan email dan password admin. Database yang dipilih pemilik adalah PostgreSQL pada Neon Free. Email/hash/kunci sesi lokal telah diperiksa formatnya tanpa menampilkan nilainya. Pemilik juga melaporkan uji login asli: dua password salah ditolak, lalu password benar berhasil masuk. Password asli tidak dibaca atau diminta melalui chat.

### Netlify dan database online

- Website dan API voucher berjalan di Netlify melalui Netlify Functions. Foto bukti pembayaran tetap disimpan di Netlify Blobs.
- Kode voucher memakai PostgreSQL untuk transaksi klaim, kuota dan pemakaian bersama. Membuat kode backend tidak otomatis membuat database online.
- Berdasarkan [dokumentasi Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/billing-and-usage/) yang diperiksa pada 13 Oktober 2026, layanan tersebut hanya tersedia pada paket berbasis kredit. Screenshot akun pemilik menunjukkan **Free Legacy**; kuota Functions/bandwidth di screenshot itu bukan kuota database PostgreSQL.
- Agar paket Legacy tetap dipertahankan, PostgreSQL disediakan melalui Neon dan dihubungkan lewat `DATABASE_URL` pada environment Netlify. Website tidak perlu dipindahkan. Database telah dibuat sendiri oleh pemilik; paket Netlify tidak diganti.
- Urutannya: siapkan database, setel koneksi dan kredensial admin secara privat, jalankan migrasi dan tes koneksi, lalu verifikasi di lingkungan preview sebelum deploy production dengan izin pemilik.

### Popup ketika server tidak tersambung

Tips batas penumpukan dihapus dari popup utama; batasnya tetap diperiksa sistem. Kegagalan jaringan ditampilkan sebagai pesan singkat dalam bahasa Indonesia, tanpa `Failed to fetch`. Membuka popup atau mencoba aksi kembali setelah koneksi pulih mengulang inisialisasi yang gagal; tidak memerlukan refresh halaman. Pesan kode tidak valid dan syarat voucher tetap ditampilkan.

Pada pemeriksaan awal, Live Server port 5500 mengembalikan 404 untuk API, sedangkan backend 5501 belum berjalan. Backend kemudian dijalankan memakai database lokal untuk pengujian. Pada 13 Oktober, backend direstart dengan `HOST=127.0.0.1 PORT=5501 node --env-file=.env server.js` untuk memakai koneksi Neon dari `.env` privat. Bootstrap dan wallet melalui Live Server berhasil HTTP 200.

### Indikator koneksi admin

Badge kecil pada login dan bagian atas panel menunjukkan **Terhubung** dalam warna hijau setelah server merespons normal. **Koneksi lambat** berwarna merah jika permintaan berlangsung setidaknya 4 detik; **Tidak ada internet** mengikuti kondisi offline browser; **Server tidak tersedia** muncul saat permintaan gagal. Penolakan sesi admin ditampilkan sebagai **Sesi berakhir**. Label teks dan status aksesibel melengkapi warna.

Status mengikuti respons server terbaru, bukan jaminan koneksi yang terus dipantau. Tidak ada polling atau pemeriksaan berkala saat panel diam. Saat internet kembali, satu request `session` memeriksa koneksi; penggunaan panel berikutnya memperbarui badge lewat request yang memang diperlukan. Respons lama tidak boleh mengubah status offline atau menimpa hasil permintaan lebih baru. Perubahan badge masih harus dipush pada branch `voucher-preview` agar masuk ke deployment preview.

## Struktur

- Storefront: `index.html`, `katalog.html`, `cart.html`, `pembayaran.html`, `contact.html`, `riwayat-voucher.html`; HTML/CSS/JavaScript biasa.
- `js/vouchers.js`: popup ringkas, wallet, klaim, pilihan voucher, timer, checkout, hadiah dan riwayat pelanggan.
- `admin-voucher.html` dan `js/voucher-admin.js`: admin asli; login, rancangan, simulasi, generate, kuota, distribusi, kampanye, laporan.
- `backend/voucher-api.mjs`: autentikasi, cookie, otorisasi, validasi request dan pembatasan percobaan.
- `backend/voucher-service.mjs`: state klaim, penerbitan, pesanan, reservasi, konfirmasi, riwayat dan hadiah.
- `backend/voucher-pricing.mjs`: harga katalog resmi, reseller dan pembagian voucher.
- `backend/voucher-db.mjs`, `migrations/`: transaksi PostgreSQL dan migrasi tambahan.
- `backend/catalog.json`, `backend/voucher-schema.mjs`: dihasilkan saat build; sumber katalog tetap `js/data.js`.
- `netlify/functions/vouchers.mjs`: endpoint `/api/vouchers` di Netlify. Server lokal menggunakan handler yang sama.
- Netlify Blobs tetap menyimpan foto bukti pembayaran, terpisah dari database voucher.

Paket runtime baru adalah `pg`. PGlite merupakan dependency development untuk PostgreSQL lokal/tes; tidak dimuat oleh function production. Tidak ada Fonnte atau QRIS dinamis.

## Alur dan aturan

### Pemilik, kuota dan penerbitan

1. Server membuat identitas browser acak dalam cookie bertanda tangan, HttpOnly. Browser yang sama mempertahankan kepemilikan di server.
2. Cek kode menampilkan syarat; tombol Klaim baru mengambil jatah. Klaim di beranda atau checkout memakai operasi server yang sama.
3. Kuota berkurang ketika klaim berhasil. Masa aktif mulai saat itu. Klaim ulang penerbitan yang sama tidak mengambil jatah kedua; habis waktu tidak mengembalikan jatah.
4. Setiap penerbitan memiliki ID sendiri. Kode yang sama boleh diterbitkan ulang setelah distribusi lama dihentikan, kedaluwarsa atau kuotanya habis. Tidak boleh ada dua penerbitan kode yang sama sama-sama menerima klaim.
5. Menghentikan distribusi hanya menghentikan klaim baru. Voucher milik pelanggan tetap berlaku sampai kedaluwarsa atau dipakai.
6. Satu browser dapat memiliki banyak voucher dari kode/penerbitan berbeda. Menghapus cookie, browser lain atau mode samaran membuat identitas baru; ini bukan verifikasi satu orang.

### Harga dan penumpukan

- Maksimal 2 voucher produk dan 1 ongkir dalam satu pesanan, diperiksa server.
- Satu SKU hanya mendapat satu voucher produk terbaik. Voucher lain yang mencakup SKU itu tidak pindah ke pack sisa SKU tersebut; dapat berlaku pada SKU lain yang memenuhi syarat.
- Batas pack dan nominal berlaku untuk seluruh alokasi voucher dalam pesanan.
- Persen dihitung dari harga normal, dibulatkan ke bawah dalam rupiah. Harga tidak boleh negatif.
- Minimal 5 pack campuran memenuhi reseller: Rp3.000/pack; Rp2.000 untuk Udang Keju, Bola Keju, Keichak, Tahu Bom, Lumpia Samosa, Pangsit Tenggiri dan Pangsit Udang.
- Voucher menggantikan reseller pada pack yang ditanggung hanya jika potongannya lebih besar. Pack sisa menggunakan reseller. Potongan tidak digandakan.
- Contoh teruji: 5 Ayam × Rp37.000 = Rp185.000; voucher 2 × Rp4.000 + reseller 3 × Rp3.000 → **Rp168.000**.
- Voucher tanpa manfaat yang diterapkan tidak dikonsumsi. Pemilihan di keranjang belum dianggap pemakaian.
- Ongkir belum dihitung otomatis. Voucher ongkir memerlukan delivery dan kota yang sesuai; manfaatnya tercatat terpisah, tidak mengurangi nominal produk QRIS. Nama wilayah dicocokkan tanpa membedakan huruf besar/kecil, bukan geolokasi atau pemeriksaan alamat.

### QRIS, COD dan riwayat

- Server menghitung ulang harga/jumlah/pemilik/syarat sebelum membuat pesanan.
- QRIS statis tetap digunakan. Nominal produk dan voucher yang benar-benar berlaku direservasi selama **5 menit**. Refresh dan tab kedua tidak memulai ulang timer.
- Reservasi dapat melindungi voucher yang kedaluwarsa selama jendela 5 menit; masa aktif asli tidak diperpanjang. Reservasi yang habis dilepas saat request berikutnya; penggunaan diperiksa terhadap waktu server.
- “Sudah Bayar → WhatsApp” mengonfirmasi order dan mengonsumsi voucher secara atomik. Ini pernyataan pelanggan, bukan verifikasi uang masuk. Admin tetap memeriksa pembayaran.
- COD mengonsumsi voucher pada konfirmasi akhir menuju WhatsApp.
- Retry request menggunakan referensi yang sama. Klik COD ulang cepat membuka order sama; checkout baru setelah konfirmasi selesai mendapat referensi baru meskipun isi pesanan identik. Respons konfirmasi yang hilang dapat diminta ulang tanpa pemakaian kedua.
- Upload opsional mempertahankan batas file pilihan 10 MB dan proses kompresi yang sudah ada. Gagal upload saat server voucher masih dapat dijangkau tetap mengizinkan konfirmasi tanpa foto; gagal koneksi ke server konfirmasi memerlukan retry setelah tersambung.
- Riwayat menyimpan kode/ID penerbitan, alokasi pack, potongan, nominal, waktu dan referensi. Buka ulang WhatsApp membuka pesan tersimpan yang sama.

### Admin dan hadiah

- Susun beberapa rancangan, edit/hapus, cek simulasi dari katalog nyata, lalu Generate sekaligus. Rancangan bukan kode aktif.
- Manfaat: rupiah/pack, rupiah belanja, persen, gratis ongkir, subsidi ongkir. Min/maks pack pesanan terpisah dari batas pack diskon.
- Simulasi menampilkan harga normal, produk yang berlaku, alokasi potongan, reseller dan nominal akhir. Perkiraan biaya promo ditandai sebagai **batas atas**, bukan jaminan biaya aktual/modal. Gratis ongkir tanpa batas tidak mempunyai maksimum biaya tetap.
- Kuota dapat diubah tanpa membuat jumlah klaim ditambah hadiah yang menunggu klaim melebihi kuota baru; penerbitan ulang tetap tidak boleh ambigu.
- Salin laporan/CSV dapat dibagikan manual ke grup admin. Tidak ada pengiriman pesan otomatis.
- Kampanye menetapkan voucher hadiah, nama/judul, caption opsional maksimal 300 karakter, kuota penerima per periode, durasi periode, tanggal, peluang menang, dan minimal pesanan sebelumnya. Di menu Hadiah acak, pilihan default Buat voucher acak baru menyediakan pengaturan manfaat, produk, syarat, kode, kuota, durasi dan tenggat seperti voucher biasa. Generate & aktifkan hadiah acak menerbitkan kode beserta kampanyenya sekaligus. Pilihan Gunakan voucher yang sudah dibuat tetap tersedia jika ingin memakai penerbitan lama.
- Generate hadiah baru memakai satu transaksi server dan referensi permintaan tetap saat retry: kegagalan kampanye membatalkan penerbitan, klik ulang tidak menggandakan kode/kampanye. Satu kampanye dapat berisi maksimal 30 kode; setiap kode memiliki kuota sendiri. Kuota kampanye berlaku per periode, sedangkan jatah kode adalah batas total lintas periode.
- Preview Hadiah acak mengikuti judul/caption, manfaat, produk, batas pack, durasi dan kode yang diisi. Simulasi server menampilkan contoh total serta batas atas biaya semua kode; tidak memakai polling berkala.
- Satu kesempatan per browser **per kampanye dan periode**. Tidak dijamin menang. Refresh/retry tidak menambah kesempatan. Hadiah yang menang menjadi penawaran khusus browser penerima di beranda. Penawaran bertahan sampai batas klaim penerbitan voucher. Pelanggan harus menekan Klaim sebelum dapat memakai hadiah; masa aktif baru dimulai saat klaim berhasil.
- Hadiah yang belum diklaim mengalokasikan jatah ke penerima, tanpa menambah angka sudah klaim. Alokasi mencegah browser lain mengambil jatah yang sama; admin melihat jumlah menunggu klaim. Refresh tidak memperpanjang batas klaim atau memberi hadiah tambahan. Penawaran yang melewati batas klaim hilang.
- Caption tampil sebagai teks pada beranda dan popup; markup tidak dieksekusi. Timer kedaluwarsa memakai clock server yang disinkronkan di browser tanpa polling tiap detik. Voucher yang sudah dimiliki sebelum perubahan tetap mengikuti tanggal kedaluwarsa semula.
- Pilihan Tampilkan di beranda pada form voucher tetap khusus ongkir yang bisa diklaim langsung oleh pengunjung. Voucher produk acak memakai menu Hadiah acak; tetap public=false dan hanya penerimanya melihat penawaran beserta kode. Nama/caption kampanye dapat terlihat sebagai teaser umum, tanpa memberikan voucher kepada semua pengunjung.
- Bila ingin satu kesempatan total dalam satu minggu, jalankan satu kampanye mingguan; beberapa kampanye adalah kesempatan yang berbeda. Jatah penerbitan voucher tetap membatasi total hadiah lintas periode.

## Menjalankan lokal

`npm install`, kemudian `npm start`. Server default `http://localhost:5500`. Server lokal otomatis memakai `.data/vouchers` dan secret lokal acak yang disimpan dengan permission 600. Riwayat tetap ada setelah restart. Data uji tidak menjadi data production.

Jika memakai VS Code Live Server port 5500, jalankan backend dengan `PORT=5501 npm start`; gunakan hostname yang sama, misalnya sama-sama `127.0.0.1`. Live Server sendiri tidak menjalankan database/API.

Tidak ada password admin bawaan. Untuk menyiapkan admin lokal gunakan environment variables di bawah; Node dapat membacanya melalui `node --env-file=.env server.js`. `.env` diabaikan Git. Jangan menaruh koneksi/password asli pada HTML, JavaScript frontend, screenshot, commit atau chat.

Untuk melanjutkan konfigurasi Neon yang sekarang sudah diisi, jalankan backend dari folder proyek dengan:

```bash
HOST=127.0.0.1 PORT=5501 node --env-file=.env server.js
```

Biarkan terminal backend berjalan selama memakai Live Server. Panel admin dapat dibuka di `http://127.0.0.1:5500/admin-voucher.html`. Perintah `npm start` tanpa memuat `.env` tidak otomatis memakai koneksi Neon tersebut.

## Konfigurasi online sebelum deploy

1. Siapkan PostgreSQL online beserta koneksi TLS sesuai petunjuk penyedianya. Gunakan pooling yang didukung penyedia untuk function serverless; jangan mematikan verifikasi sertifikat.
2. Buat password admin kuat, minimal 12 karakter. Buat hash tanpa memasukkan password ke argument/history terminal:

```bash
read -rs -p 'Password admin: ' BUSIPIT_ADMIN_PASSWORD
printf '%s' "$BUSIPIT_ADMIN_PASSWORD" | npm run --silent voucher:password
unset BUSIPIT_ADMIN_PASSWORD
```

3. Atur environment variables Netlify untuk Functions:

| Variabel | Isi |
|---|---|
| `DATABASE_URL` | Koneksi PostgreSQL online pribadi |
| `VOUCHER_ADMIN_EMAIL` | Email login admin |
| `VOUCHER_ADMIN_PASSWORD_HASH` | Hash dari script di atas, bukan password mentah |
| `VOUCHER_SESSION_SECRET` | Secret acak minimal 32 karakter; pertahankan antar-deploy |

Secret dapat dibuat dengan `node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('hex'))"`; simpan langsung di pengaturan rahasia. Mengganti secret mengubah sesi/kepemilikan cookie lama, sehingga harus direncanakan.

4. Jalankan `npm run voucher:migrate` dengan `DATABASE_URL` disetel secara aman pada environment lokal. Migrasi menambah tabel/index; tidak mengganti data storefront atau foto. Handler juga memeriksa versi migrasi saat koneksi pertama.
5. Jalankan build/check/tests. Setelah pemilik mengizinkan deploy, verifikasi login/klaim/order dengan kode uji terpisah pada lingkungan online. Belum dilakukan pada sesi ini.

Skema memakai satu tabel record JSONB dengan index unik pemilik+penerbitan, upaya hadiah per periode, referensi order dan batch. Transaksi memakai satu client PostgreSQL yang sama dan kunci bersama sebelum membaca/mengubah state. Validasi harga berasal dari katalog yang dibundel server. Perubahan katalog memerlukan build/deploy supaya frontend dan server tetap sama.

### Langkah Deploy Preview lewat GitHub

Pemilik telah memperlihatkan branch Neon `voucher-preview`, dengan parent `production`, serta kolom koneksi `DATABASE_URL` untuk Deploy Previews di Netlify. Screenshot tersebut tidak membuktikan koneksi runtime sudah berhasil. Password database sempat terlihat; pemilik diarahkan merotasinya dan memperbarui koneksi sebelum melanjutkan.

1. Pastikan variabel rahasia untuk Deploy Previews sudah disimpan. Koneksi preview memakai branch Neon `voucher-preview`; koneksi Production memakai branch Neon `production`.
2. Publish branch Git `voucher-preview` ke repository asal. GitHub dari terminal sesi ini belum terautentikasi; gunakan akun pemilik melalui VS Code atau GitHub CLI. `.env`, `.data`, `node_modules` dan `dist` diabaikan Git.
3. Di GitHub buat Pull Request dengan **base `main`** dan **compare `voucher-preview`**. Biarkan terbuka untuk pengujian; merge belum dilakukan. Netlify dapat membangun preview dari Pull Request jika Deploy Previews diaktifkan.
4. Buka link Deploy Preview setelah build sukses, lalu periksa login admin, klaim dengan kode uji, checkout QRIS/COD, riwayat dan upload. Backend memakai migrasi otomatis saat koneksi pertama.
5. Aktivasi production dilakukan setelah hasil preview diverifikasi dan pemilik mengizinkan.

Referensi arsitektur: [transaksi node-postgres](https://node-postgres.com/features/transactions), [penyimpanan Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/).

## Batas dan operasi

- Timer dihitung lokal dari waktu server; tidak memanggil API setiap detik. API dipanggil saat memuat halaman/wallet, melakukan aksi, atau perubahan keranjang/wilayah. Penyuntingan wilayah didebounce.
- Admin dibatasi 8 percobaan login gagal dalam 15 menit per IP tepercaya. Login benar mereset penghitung gagal; sesi valid 8 jam, logout mencabut sesi server.
- Mutasi pelanggan dibatasi 120/menit per browser. Menggunakan browser lain tetap merupakan batas identitas yang diketahui, bukan perlindungan bot lengkap.
- Database dan hosting mempunyai kuota masing-masing. Jumlah request nyata tidak sama dengan jumlah voucher. Paket database yang dipilih adalah Neon Free; belum ada pengukuran pemakaian bulanan pelanggan nyata, sehingga tidak ada janji jumlah transaksi bulanan. Pool tetap dibatasi 3 koneksi; timeout koneksi/antrean 30 detik telah diverifikasi ulang dengan 30 request bersamaan pada database uji Neon.
- Implementasi menyerialisasi transaksi singkat dan membaca kumpulan record voucher. Sesuai tahap awal penggunaan, tetapi belum diuji untuk trafik tinggi atau riwayat sangat besar; perlu pengukuran dan perubahan penyimpanan sebelum skala besar.
- Riwayat order menyimpan data kontak/alamat di database; akses DB harus privat. Belum ada kebijakan retensi otomatis untuk voucher/order. Tidak ada penghapusan riwayat pelanggan pada sesi ini.
- Static QRIS tidak memverifikasi pembayaran. Setelah timer habis, pembayaran yang telanjur dilakukan harus ditangani admin; nominal tidak diam-diam diganti.
- Data snapshot QRIS lokal yang tidak valid ditolak. Pembaruan katalog/harga saat pelanggan punya checkout aktif belum diuji sebagai migrasi lintas deployment; customer dapat kembali memeriksa pesanan.
- Browser engine dan emulasi diuji; belum ada Android/iPhone fisik, keyboard OS nyata, Safari aplikasi macOS/iOS, atau Microsoft Edge terpisah. Pengujian lokal bukan bukti konektivitas database production.

## Penyempurnaan admin dan pelanggan — 13 Oktober 2026

- Field admin menyediakan ikon **?** di samping label. Penjelasan mengambang, dapat ditutup dengan klik luar/Escape, dan tidak mengubah tinggi input. **Maks. pack pesanan** membatasi jumlah seluruh pack di keranjang, termasuk produk lain. **Pack yang didiskon** membatasi pack yang menerima potongan; batasnya berlaku bersama untuk seluruh produk yang dicakup voucher.
- Saat checkout, server memeriksa kelayakan voucher milik browser dalam request quote yang sama. Kartu yang tidak cocok menampilkan alasan dan tombol **Belum cocok**. Setelah jumlah atau wilayah berubah, kelayakan dan total dihitung ulang. Klaim tidak otomatis hangus ketika gagal memenuhi syarat.
- Tanda **Ada voucher yang cocok!** muncul untuk voucher milik pelanggan yang bisa digunakan. Nominal hemat menunjukkan tambahan penghematan terhadap harga yang sedang berlaku, termasuk harga reseller; potongan tidak digandakan. Tidak ada polling tambahan untuk tanda ini.
- Popup **Voucher Saya** berisi voucher aktif dan kolom kode. Riwayat dipindahkan ke `riwayat-voucher.html`, diakses melalui **Riwayat voucher & pesanan** pada footer. Riwayat tetap milik browser yang sama dan menyertakan akses ulang pesan WhatsApp pesanan yang telah dikonfirmasi.
- Daftar admin membuka filter **Voucher aktif**. **Arsipkan** menghentikan klaim baru, menyembunyikan penerbitan dari daftar biasa, dan memungkinkan kode diterbitkan kembali dengan ID baru. Klaim yang sudah dimiliki pelanggan tetap berlaku sampai habis waktunya, termasuk pembayaran yang sedang berjalan. Arsip tidak menghapus catatan pesanan atau menghidupkan kembali klaim lama. Aktivitas admin mengikuti retensi 14 hari di bawah.
- Pengujian browser sekarang menggunakan satu worker secara default. Suite Node voucher juga menjalankan file tes bergantian untuk mengurangi penggunaan RAM laptop. Hindari menjalankan kedua suite bersamaan.

### Request yang lebih ringkas

- Satu request API menggunakan satu transaksi database untuk autentikasi, rate limit dan aksi. Setiap operasi layanan tetap memiliki rollback: aksi gagal tidak meninggalkan perubahan sebagian, sedangkan percobaan gagal tetap tercatat pada rate limit. Penguncian kuota tetap dilakukan server sebelum membaca state.
- Bootstrap pelanggan sekaligus membawa promo dan wallet milik browser. Klaim mengembalikan klaim beserta wallet terbaru. Membuka popup di checkout menggunakan satu quote yang juga membawa wallet. Memilih voucher menggunakan satu quote server, tanpa preflight quote berulang.
- Popup menampilkan data yang sudah dimuat sambil memperbarui status; tombol penggunaan menunggu pemeriksaan server yang berlangsung. Data terakhir tidak diperlakukan sebagai otorisasi pembayaran. Harga, kepemilikan, expiry dan pemakaian tetap dihitung ulang ketika membuat atau mengonfirmasi order.
- Login admin dan pemeriksaan sesi admin awal sekaligus membawa data panel jika autentikasi valid. Browser anonim tidak menerima data admin. Simulasi harga tetap dihitung server.
- Pengukuran lokal dengan Neon adalah pengukuran jaringan laptop ke database online; tidak mewakili latensi Netlify ataupun perangkat pelanggan lain. Tidak ada polling tambahan atau dependency baru untuk optimasi ini.

### Daftar voucher dan pembersihan riwayat admin

- Filter awal **Voucher aktif** mencakup penerbitan yang masih diaktifkan dan belum melewati batas menerima klaim, termasuk voucher terjadwal dan yang kuotanya sudah habis. Kuota habis tidak memindahkan voucher ke riwayat. Kartu menampilkan **Kuota habis**, jumlah terpakai dan tanggal/jam batas klaim dalam WIB.
- Setelah batas klaim berakhir, admin menghentikan klaim atau mengarsipkan penerbitan, voucher muncul dalam **Riwayat voucher**. Klaim pelanggan tetap mengikuti masa aktif setelah klaim dan hold pembayaran yang sudah ada. Membuka kembali klaim sebelum tenggat mengembalikan voucher ke daftar aktif.
- Voucher selesai tampil di riwayat selama **14 hari sejak distribusi ditutup**. Jika voucher sudah berhenti lalu kuotanya diedit atau diarsipkan, usia riwayat tidak dimulai ulang. Timestamp stop lama diisi dari waktu arsip atau aktivitas yang masih tersimpan; jika tidak tersedia, dihitung konservatif sejak pertama diperiksa setelah pembaruan.
- Aktivitas admin disimpan selama **14 hari sejak peristiwa** dan record aktivitas yang melewati batas dihapus saat maintenance. Data penerbitan, kepemilikan, pesanan, batch idempotency dan upaya undian tetap disimpan; pembersihan tampilan tidak memungkinkan klaim/pemakaian ulang. Kebijakan ini hanya berlaku untuk riwayat admin, bukan halaman riwayat pesanan pelanggan.
- `cleanup-voucher-history` menjalankan maintenance **sekali sehari** untuk membuang aktivitas yang sudah berusia 14 hari, tanpa harus membuka admin. Jadwal `@daily` adalah 00:00 UTC / 07:00 WIB, sekitar 28–31 invocation tambahan per bulan. Request voucher yang sudah berjalan juga menerapkan cutoff yang sama. Tidak ada polling baru di browser.
- Scheduled function hanya otomatis berjalan pada deploy production yang dipublikasikan. Untuk preview, tersedia **Run now** di Netlify Functions; request admin/voucher tetap menjalankan maintenance. Referensi: [Netlify Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/).
- Perubahan daftar saat tenggat atau retensi lewat menggunakan timer lokal dari waktu server; tidak meminta data setiap detik. Otorisasi dan nominal pembayaran tetap diperiksa server.
- Fixture E2E menghentikan server dengan SIGTERM dan memberi waktu untuk menghapus folder QA sementara. Koneksi database yang diwarisi shell diabaikan pada pengujian lokal; pengujian remote membutuhkan opt-in `AUDIT_REMOTE_DATABASE=1` dan database bernama `voucher_qa_…`.

Lihat `VOUCHER-AUDIT.md` untuk hasil tes, temuan dan status akhir.
