# Dimsum CloudCom

## Jalankan dengan Docker

Pakai cara ini untuk mencoba load balancer, dua replika aplikasi, panel admin, dan worker. Siapkan Node.js minimal **22.19** untuk membuat konfigurasi lab dan menjalankan tes. Jalankan perintah dari folder yang berisi `package.json` dan `lab/`.

### Windows (PowerShell di VS Code)

Buka [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) dengan WSL 2 dan pastikan Docker memakai **Linux containers**.

```powershell
docker compose version
powershell -NoProfile -ExecutionPolicy Bypass -File lab/verify-docker.ps1
```

Masukkan kata sandi admin lab saat diminta. Jika `lab/.env` belum ada, gunakan kata sandi baru minimal 12 karakter. Skrip membangun dan menyalakan stack, lalu menguji checkout, worker, dan perpindahan layanan saat App A dihentikan. Setelah tes, stack tetap berjalan. Tambahkan `-LoadOrders 0` pada perintah jika ingin melewati uji beban.

### Linux (Bash)

Siapkan [Docker Engine](https://docs.docker.com/engine/install/) dan [plugin Docker Compose](https://docs.docker.com/compose/install/linux/). Pastikan `docker info` dan `docker compose version` berjalan di terminal.

```bash
if [ ! -f lab/.env ]; then
  read -rs -p 'Buat kata sandi admin lab (minimal 12 karakter): ' lab_password
  printf '\n'
  printf '%s\n' "$lab_password" | node lab/setup-env.mjs
  unset lab_password
fi

docker compose --env-file lab/.env -f lab/compose.yaml up -d --build --wait
docker compose --env-file lab/.env -f lab/compose.yaml ps -a
```

Perintah `docker compose` di bagian Linux juga berlaku di Windows setelah `lab/.env` dibuat.

### Buka di browser

| Halaman | Alamat |
| --- | --- |
| Pelanggan | <http://127.0.0.1:8080/> |
| Admin | <http://127.0.0.1:8080/admin-voucher.html> |
| Cek aplikasi siap | <http://127.0.0.1:8080/healthz> |

Email admin adalah `admin@busipit-lab.invalid`. Kata sandinya adalah yang dimasukkan saat setup. Jika port 8080 sudah dipakai, ubah `BUSIPIT_LAB_PORT` di `lab/.env` lalu jalankan Compose lagi.

Untuk menghentikan layanan sambil menyimpan data:

```bash
docker compose --env-file lab/.env -f lab/compose.yaml down
```

Simpan `lab/.env` di komputer sendiri. Unggah hanya `lab/.env.example` ke GitHub.

## Jalankan tanpa Docker

Gunakan cara ini kalau hanya ingin membuka web dan mencoba checkout dari satu server Node.js. Node.js minimal 22.19 diperlukan. Selama `DATABASE_URL` tidak disetel, voucher dan pesanan memakai PGlite di `.data/vouchers`.

**Windows (PowerShell):**

```powershell
npm.cmd ci
npm.cmd start
```

**Linux (Bash):**

```bash
npm ci
npm start
```

Buka <http://127.0.0.1:5500/>. Untuk demo pembagian beban, panel operasional lab, dan worker, gunakan cara Docker di atas.

## Susunan layanan

```text
Browser -> Nginx (gateway) -> App A / App B -> PostgreSQL
                              App A / App B -> volume bukti bersama
                                  worker <-> antrean laporan di PostgreSQL
                             maintenance -> PostgreSQL dan volume bukti
```

Dockerfile menyiapkan **image**, yaitu paket berisi Node.js, kode, dan dependensi. **Container** adalah layanan yang sedang dijalankan dari image. Docker Compose mengatur layanan mana yang dijalankan dan bagaimana semuanya terhubung.

| Layanan | Tugas |
| --- | --- |
| `gateway` | Nginx menerima permintaan di port 8080 dan membaginya ke dua replika yang aktif. |
| `app-a` dan `app-b` | Menjalankan kode Node.js yang sama. Sesi, pesanan, dan voucher diakses dari PostgreSQL yang sama. |
| `db` | PostgreSQL 17 menyimpan data di volume `pgdata`. |
| `migrate` | Menyiapkan tabel dan indeks, lalu berhenti. Kedua aplikasi menunggu proses ini selesai. |
| `worker` | Mengambil laporan dari antrean dan menyimpan hasilnya ke PostgreSQL. |
| `maintenance` | Membersihkan data kedaluwarsa serta bukti pembayaran yang melewati masa simpan. |

## File yang perlu dibuka

| Lokasi | Isi |
| --- | --- |
| [`lab/Dockerfile`](lab/Dockerfile) | Cara membuat image Node.js. |
| [`lab/compose.yaml`](lab/compose.yaml) | Definisi container, port, database, dan volume. |
| [`lab/nginx.conf`](lab/nginx.conf) | Tujuan permintaan dari Nginx ke App A dan App B. |
| [`server.js`](server.js) | Server web, API, dan unggah bukti pembayaran. |
| [`backend/`](backend/) | Perhitungan harga, voucher, status pesanan, pembayaran, dan antrean laporan. |
| [`migrations/`](migrations/) | SQL untuk menyiapkan dan memperbarui skema PostgreSQL. |
| [`lab/worker.mjs`](lab/worker.mjs) | Cara menjalankan worker laporan dan pemeliharaan. |
| [`lab/verify-docker.ps1`](lab/verify-docker.ps1), [`lab/smoke.mjs`](lab/smoke.mjs), [`lab/load.mjs`](lab/load.mjs) | Tes Compose di Windows, tes alur utama, dan tes beban. |

## Database dan impor backup

**Untuk menjalankan pertama kali, langsung pakai Compose.** PostgreSQL otomatis membuat database `voucher_qa_busipit`, lalu container `migrate` menjalankan berkas SQL dari `migrations/`. Folder itu berisi skema. Data pesanan dan voucher muncul setelah dibuat melalui web.

Kalau diminta **mengimpor backup untuk diperiksa**, contoh berikut memakai dump PostgreSQL berformat custom bernama `backup.dump`. Jalankan setelah container `db` hidup. Hasil impor masuk ke database terpisah bernama `voucher_qa_restore`, sehingga aplikasi tetap memakai database lab semula. [Panduan format backup PostgreSQL](https://www.postgresql.org/docs/17/app-pgrestore.html)

```bash
docker compose --env-file lab/.env -f lab/compose.yaml cp ./backup.dump db:/tmp/backup.dump
docker compose --env-file lab/.env -f lab/compose.yaml exec -T db createdb -U busipit_lab voucher_qa_restore
docker compose --env-file lab/.env -f lab/compose.yaml exec -T db pg_restore -U busipit_lab -d voucher_qa_restore --no-owner --no-privileges --single-transaction /tmp/backup.dump
docker compose --env-file lab/.env -f lab/compose.yaml exec -T db psql -U busipit_lab -d voucher_qa_restore -c "SELECT count(*) FROM voucher_records;"
```

Untuk backup teks `.sql`, salin file SQL ke container lalu gunakan `psql -f` pada database kosong. Foto bukti berada di volume terpisah dan tidak ikut di dalam dump database.

## Coba demo

1. Checkout COD atau QRIS dari halaman pelanggan. Untuk QRIS, pakai gambar bukti contoh tanpa melakukan transfer.
2. Tekan **Sudah Bayar** untuk mengunggah bukti jika ada dan membuka draft WhatsApp. Pelanggan yang menekan **Kirim** sendiri.
3. Buka menu **Pembayaran** di admin untuk mencatat COD atau memverifikasi QRIS. Ubah status dari menu **Pesanan**, lalu cek halaman riwayat pelanggan.
4. Buka **Laporan**, klik **Buat laporan**, lalu klik **Perbarui status** untuk melihat hasil dari worker.

Untuk tes failover dan beban, lihat [panduan pengujian lab](lab/README.md). Pengujian sebelumnya memakai Nginx dan PostgreSQL langsung di Windows. Build dan startup di Docker Compose masih perlu diuji di komputer yang mempunyai Docker Engine.
