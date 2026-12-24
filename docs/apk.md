# Aplikasi Android

## Memasang di tablet

1. Taruh `kasir-lalapan.apk` di folder `unduh/` pada mini PC.
2. Di tablet, buka `https://kasir.sadadewa.com/unduh/kasir-lalapan.apk`, lalu pasang.
3. Buka aplikasinya. Isi alamat server dan kode dari halaman **Perangkat** di portal.

### Kalau pemasangan diblokir

Sejak 30 September 2026, [verifikasi pengembang Android](https://developer.android.com/developer-verification/guides?hl=en) berlaku di Indonesia untuk perangkat bersertifikat Google dengan Android 8 ke atas. Aplikasi ini belum terdaftar, jadi ada dua cara memasangnya menurut [panduan Google](https://developer.android.com/developer-verification/guides/faq?hl=en):

- **Lewat komputer dengan ADB**, tanpa masa tunggu. Aktifkan opsi pengembang dan USB debugging di tablet, sambungkan kabel USB, lalu jalankan `adb install -r kasir-lalapan.apk`.
- **Lewat "advanced flow" di tablet.** Aktifkan opsi pengembang, ikuti pemeriksaannya, nyalakan ulang tablet, tunggu 24 jam, lalu konfirmasi.

## Menyambungkan printer Xantri BT-58D

1. Nyalakan printer, lalu pasangkan di pengaturan Bluetooth tablet. Kalau diminta PIN, coba `0000` atau `1234`, atau lihat buku petunjuknya.
2. Di aplikasi, buka **Lainnya > Pilih printer**, pilih printernya, lalu tekan **Uji cetak**.

Baris angka pada uji cetak harus muat tepat satu baris (32 huruf).

## Membuat APK

Diperlukan JDK 17 atau lebih baru, Gradle 8.13 atau lebih baru, dan Android SDK 36.

APK harus selalu ditandatangani dengan kunci yang sama. Kalau kuncinya hilang, versi baru tidak bisa dipasang di atas versi lama, dan aplikasi harus dihapus dulu bersama transaksi yang belum terkirim. Simpan `kasir-lalapan.jks` dan `kunci.properties` di tempat aman, dan jangan pernah memasukkannya ke Git.

`android/kunci.properties`:

```properties
berkas=kasir-lalapan.jks
alias=kasir
sandi=...
```

Naikkan `versionCode` di `android/app/build.gradle`, lalu:

```sh
cd android
gradle :app:assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../unduh/kasir-lalapan.apk
```
