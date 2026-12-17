# Dimsum Busipit Lab

Lab berjalan di `127.0.0.1:8080`. Nginx membagi permintaan ke `app-a` dan `app-b`, dua replika Node.js dari Dockerfile yang sama. PostgreSQL lab menyimpan pesanan, voucher, dan sesi. Kedua aplikasi memakai volume foto yang sama. Container `migrate` selesai sebelum aplikasi mulai. Port PostgreSQL dan kedua aplikasi hanya tersedia di jaringan Compose.

Service `maintenance` membersihkan data kedaluwarsa dan foto berumur lebih dari 30 hari. Service `worker` mengambil laporan antrean dari PostgreSQL. Ia menyimpan hasil jika masih memegang hak atas pekerjaan tersebut, sehingga dua worker tidak saling menimpa hasil. Tambahkan replika worker untuk menguji antrean laporan:

```powershell
docker compose --env-file lab/.env -f lab/compose.yaml up -d --scale worker=2
```

## Mulai dari terminal PowerShell di VS Code

Pastikan Docker Engine sedang berjalan, perintah `docker compose version` tersedia, dan Node.js memenuhi versi minimum di `package.json`. Jalankan dari akar proyek:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File lab/verify-docker.ps1
```

Skrip memeriksa engine Linux lokal, membuat `lab/.env` jika belum ada, membangun stack, menjalankan dua worker, dan menguji pelanggan, admin, serta laporan. Skrip menghentikan App A sementara, menguji App B, membaca bukti lama, lalu memulihkan App A. Terakhir, skrip menguji 100 pesanan campuran dan mencocokkannya dengan PostgreSQL. Laporan disimpan di `.data/lab/docker-load.json`. Stack ditinggal berjalan untuk demo. Gunakan `-LoadOrders 0` jika hanya ingin menjalankan smoke dan failover.

Jika ingin menjalankan stack secara manual:

```powershell
Read-Host 'Buat kata sandi admin lab (minimal 12 karakter)' -MaskInput | node lab/setup-env.mjs
docker compose --env-file lab/.env -f lab/compose.yaml up -d --build --wait
docker compose --env-file lab/.env -f lab/compose.yaml ps -a
```

Untuk PowerShell lama yang belum punya `-MaskInput`, jalankan `node lab/setup-env.mjs`, ketik kata sandi lab, lalu tekan Enter, Ctrl+Z, dan Enter untuk mengakhiri stdin. Gunakan kata sandi khusus lab. Skrip hanya membuat `lab/.env` jika berkas belum ada. Pertahankan berkas tersebut selama memakai volume lama agar koneksi database dan sesi tetap cocok.

- Pelanggan: [http://127.0.0.1:8080/](http://127.0.0.1:8080/)
- Admin: [http://127.0.0.1:8080/admin-voucher.html](http://127.0.0.1:8080/admin-voucher.html), email `admin@busipit-lab.invalid`
- Kesiapan lab: [http://127.0.0.1:8080/healthz](http://127.0.0.1:8080/healthz)

Jika port 8080 dipakai aplikasi lain, ubah `BUSIPIT_LAB_PORT` di `lab/.env` dan pakai port itu pada semua alamat di atas. Jangan menyalin koneksi database atau kredensial produksi ke konfigurasi lab. Untuk demo browser, gunakan data simulasi dan berhenti sebelum memindai QRIS atau mengirim pesan WhatsApp. Gambar QRIS dalam aplikasi tetap gambar merchant asli.

Database lab menggunakan UTF-8 agar nama pelanggan dan pesan WhatsApp, termasuk emoji, bisa disimpan. Pengaturan inisialisasi berlaku saat PostgreSQL membuat volume baru. Jika memakai database yang sudah ada, pastikan encoding database itu UTF-8 sebelum mengarahkannya ke lab.

## Cek kedua replika

```powershell
Read-Host 'Kata sandi admin lab' -MaskInput | node lab/smoke.mjs
docker compose --env-file lab/.env -f lab/compose.yaml logs --tail 40 gateway
```

Smoke test membuat voucher, kampanye, dan pesanan simulasi di volume lab. Tes mencakup halaman utama, login lintas replika, pembatasan akses admin dan riwayat, perhitungan diskon, klaim, pengulangan pesanan COD, reservasi dan konfirmasi QRIS, unggah dan baca foto lintas replika, hadiah, arsip, dan logout. Tes HTTP ini tidak membuka WhatsApp atau mentransfer dana. Untuk tes melalui browser, gunakan petunjuk checkout dari `README.md` proyek pada alamat lab dan periksa hasil tiap langkah.

## Demo pelanggan dan admin

1. Pelanggan memilih produk, memakai voucher jika ada, lalu checkout. Untuk QRIS, unggah gambar contoh dan tekan **Sudah Bayar** tanpa melakukan transfer. Checkout mencatat klaim bayar dan pemakaian voucher, lalu membuka draft WhatsApp. Pelanggan yang menekan Kirim sendiri. Ongkir delivery dibahas terpisah di chat.
2. Pada menu **Pembayaran**, admin bisa membuka bukti dan menandai QRIS sebagai terverifikasi secara manual. Untuk COD, admin mencatat pembayaran ketika uang diterima. Perubahan pembayaran dan pemrosesan pesanan tersimpan terpisah.
3. Pada menu **Pesanan**, admin memindahkan pesanan dari **Diterima** ke **Diproses**, **Siap diambil atau dikirim**, dan **Selesai**. Pelanggan bisa membuka riwayat dari browser yang membuat pesanan. Checkout yang masih menunggu QRIS melepaskan reservasi voucher setelah kedaluwarsa. Verifikasi pembayaran tidak menarik atau mengembalikan voucher yang sudah dipakai saat checkout.
4. Pada menu **Produk**, ubah harga, ketersediaan, atau varian produk yang sudah ada. Muat ulang katalog pelanggan untuk melihat perubahannya. Pesanan lama mempertahankan harga saat dibuat.
5. Pada menu **Laporan**, tekan **Buat laporan** dan **Perbarui status**. Worker memproses laporan secara terpisah dari checkout.

## Uji beban lokal

```powershell
node lab/load.mjs http://127.0.0.1:8080 2000 600 40
node lab/load.mjs http://127.0.0.1:8080 5000 600 40
node lab/load.mjs http://127.0.0.1:8080 10000 600 40
node lab/load.mjs http://127.0.0.1:8080 2000 600 40 mixed
```

Argumennya adalah alamat gateway, jumlah pesanan, durasi target dalam detik, batas checkout yang berjalan bersamaan, dan mode opsional. Mode default memakai COD. Mode `mixed` memakai 80% COD dan 20% QRIS dengan foto uji. Setiap pesanan memakai cookie dan referensi berbeda. Output menampilkan jumlah unik terkonfirmasi, tingkat gagal, p95 durasi satu checkout penuh, serta jumlah respons tiap replika. Cocokkan jumlahnya dengan PostgreSQL menggunakan ID `run` dari output:

```powershell
$run = 'load-ID-DARI-OUTPUT'
docker compose --env-file lab/.env -f lab/compose.yaml exec -T db psql -U busipit_lab -d voucher_qa_busipit -c "SELECT count(*) FROM voucher_records WHERE kind='orders' AND payload->>'status'='confirmed' AND payload->>'key' LIKE '$run-%';"
```

Angka uji COD ini mengukur checkout di HTTP sampai PostgreSQL. Alur QRIS, voucher kuota terbatas, unggah foto, dan failover diperiksa terpisah. Batas 10.000 checkout dalam satu waktu tidak sama dengan 10.000 checkout dalam durasi yang ditetapkan.

## Hasil verifikasi pada komputer ini

Pengujian memakai Nginx 1.28.3, PostgreSQL 17.12, dan Node.js langsung di Windows. Docker Engine belum tersedia, sehingga build dan startup Compose masih perlu diverifikasi. Chrome juga menjalankan alur pelanggan dan admin dengan pembukaan WhatsApp ditangkap oleh skrip uji.

| Beban | Replika | Waktu aktual | P95 checkout | Pesanan unik di PostgreSQL |
| --- | ---: | ---: | ---: | ---: |
| 2.000 COD | 2 | 18,03 detik | 68 ms | 2.000 |
| 5.000 COD | 2 | 40,69 detik | 637 ms | 5.000 |
| 10.000 COD | 2 | 90,09 detik | 564 ms | 10.000 |
| 1.600 COD + 400 QRIS dengan foto | 2 | 25,04 detik | 81 ms | 2.000 |
| 1.600 COD + 400 QRIS dengan foto | 1 | 31,19 detik | 946 ms | 2.000 |

Tidak ada checkout gagal pada lima skenario ini. Perbandingan satu dan dua replika berasal dari satu rangkaian uji lokal dengan target 25 detik dan batas 40 checkout aktif. Angkanya dapat berbeda bila tes diulang pada mesin, database, atau pola trafik lain. Laporan mentah tersedia di `.data/lab/` pada workspace pengujian.

## Demo saat satu replika berhenti

Sebelum menghentikan A, buka admin atau riwayat pelanggan agar ada sesi yang bisa dicek ulang. Lalu jalankan:

```powershell
docker compose --env-file lab/.env -f lab/compose.yaml stop app-a
Read-Host 'Kata sandi admin lab' -MaskInput | node lab/smoke.mjs http://127.0.0.1:8080 app-b
docker compose --env-file lab/.env -f lab/compose.yaml start app-a
```

Saat A berhenti, muat ulang halaman yang tadi dibuka dan pastikan sesi serta data lama tetap ada. Smoke test kedua secara terpisah memeriksa bahwa B juga bisa memproses data baru. Jalankan smoke test biasa lagi setelah A sehat untuk melihat kedua instance. Header `X-Instance-ID` dan log gateway menunjukkan replika yang menjawab.

Untuk mengakhiri lab sambil menyimpan data:

```powershell
docker compose --env-file lab/.env -f lab/compose.yaml down
```
