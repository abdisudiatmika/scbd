# Kasir Lalapan

Aplikasi kasir untuk warung makan. Kasir memakai aplikasi Android di tablet, admin memakai portal web, dan semua data disimpan di mini PC milik warung.

| Folder | Isi |
|---|---|
| `server/` | API dan portal admin (Node.js, PostgreSQL) |
| `android/` | Aplikasi kasir. Layarnya ada di `android/app/src/main/assets/www/` |
| `skrip/` | Pencadangan dan pemulihan database |
| `unduh/` | Tempat APK yang bisa diunduh dari portal |

## Memasang server di mini PC

Yang diperlukan: Linux dengan [Docker Engine](https://docs.docker.com/engine/install/) dan plugin Compose.

1. Ambil kode ini:

   ```sh
   git clone https://github.com/abdisudiatmika/scbd.git kasir-lalapan
   cd kasir-lalapan
   ```

2. Buat tunnel di [dasbor Cloudflare](https://dash.cloudflare.com): **Networking > Tunnels > Create Tunnel**, beri nama `kasir`. Pada bagian **Install and Run**, salin tokennya saja, yaitu teks panjang yang diawali `eyJ`. Perintah pemasangannya tidak perlu dijalankan.

3. Jalankan `./pasang.sh`, lalu tempel token tadi. Skrip ini menyalakan server dan membuat akun admin pertama. Kalau token dikosongkan, server berjalan dalam mode uji coba lewat jaringan lokal.

4. Kembali ke tunnel di Cloudflare, lalu pilih **Routes > Add route > Published application** dan tambahkan alamat berikut. Portal dan tablet memakai alamat yang sama:

   | Hostname | Service URL |
   |---|---|
   | `scbd.sadadewa.com` | `http://app:3000` |

5. Buka `https://scbd.sadadewa.com`, lalu masuk dengan akun admin.

Jika sebelumnya memakai mode uji coba, hapus baris `ALAMAT_LOKAL` dan `KUKI_TANPA_HTTPS` dari `.env`, isi `TUNNEL_TOKEN`, tambahkan `COMPOSE_PROFILES=tunnel`, lalu jalankan `./pasang.sh` lagi.

## Menyiapkan warung

1. **Pengaturan:** isi nama, alamat, dan jam pergantian hari.
2. **Inventaris:** tambahkan barang yang mudah dihitung, misalnya ayam, lele, dan minuman.
3. **Menu:** tambahkan kategori, menu, pilihan, dan barang yang berkurang per porsi.
4. **Promo (opsional):** buat kode potongan persen atau rupiah. Kasir memasukkannya di layar pembayaran, juga saat internet putus. Kode baru sampai ke tablet saat tablet tersambung.
5. **Pengguna:** tambahkan kasir dengan PIN 6 angka.
6. **Perangkat:** pilih **Tambah perangkat** untuk mendapatkan kode pemasangan tablet.

Cara memasang aplikasi di tablet dan menyambungkan printer ada di [docs/apk.md](docs/apk.md).

## Perawatan

- **Memperbarui:** `git pull && ./pasang.sh`. Data tidak berubah.
- **Cadangan:** dibuat setiap 24 jam di folder `cadangan/` dan disimpan 30 hari. Folder ini masih berada di mini PC, jadi salin juga ke tempat lain, misalnya dengan `rclone` ke penyimpanan cloud.
- **Mencadangkan sekarang:** `docker compose exec cadangan sh /cadangkan.sh`
- **Memulihkan:** `./skrip/pulihkan.sh cadangan/<nama berkas>`
- **Lupa kata sandi admin:** jalankan perintah ini, lalu ketik nama pengguna, nama lengkap, kata sandi baru, dan PIN baru, masing-masing satu baris. Akhiri dengan Ctrl+D.

  ```sh
  docker compose exec -T app node src/buat-admin.js
  ```

- **Melihat masalah:** `docker compose logs --tail 100 app tunnel cadangan`

## Cara kerja saat internet putus

Tablet mencatat setiap transaksi ke penyimpanannya sendiri, lalu mengirimnya ke server. Setiap transaksi memiliki id unik yang dibuat di tablet, sehingga pengiriman ulang tidak membuat data ganda. Login kasir tetap bisa dipakai saat offline untuk akun yang pernah masuk di tablet itu. Pembatalan transaksi yang sudah dibayar memerlukan internet karena PIN admin diperiksa oleh server.

## Pengembangan

Tes memerlukan PostgreSQL dan database kosong yang namanya mengandung `uji`. **Isi database itu akan dihapus.**

```sh
cd server
npm ci
UJI_DATABASE_URL=postgres://postgres:sandi@127.0.0.1:5432/kasir_uji npm test
```
