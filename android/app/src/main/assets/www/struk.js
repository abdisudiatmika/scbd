import { jamWita, rp, tanggalWita } from './alat.js';

export const LEBAR = 32; // huruf per baris pada kertas 58 mm (384 titik)

const polos = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?');

export function bungkus(teks, lebar) {
  const baris = [];
  let kini = '';
  for (let kata of polos(teks).split(/\s+/).filter(Boolean)) {
    while (kata.length > lebar) {
      if (kini) baris.push(kini);
      kini = '';
      baris.push(kata.slice(0, lebar));
      kata = kata.slice(lebar);
    }
    if (!kini) kini = kata;
    else if (kini.length + 1 + kata.length <= lebar) kini += ' ' + kata;
    else {
      baris.push(kini);
      kini = kata;
    }
  }
  if (kini) baris.push(kini);
  return baris;
}

function kiriKanan(kiri, kanan, lebar = LEBAR) {
  const bagian = bungkus(kiri, lebar - kanan.length - 1);
  const akhir = bagian.pop() || '';
  return [...bagian, akhir + ' '.repeat(lebar - akhir.length - kanan.length) + kanan];
}

/** Susunan struk: tiap baris berisi teks dan gaya. Dipakai untuk mencetak dan untuk pratinjau. */
export function susunStruk(t, atur, namaKasir, ulang) {
  const isi = [];
  const tengah = (teks, gaya) => bungkus(teks, gaya === 'besar' ? LEBAR / 2 : LEBAR).forEach((s) => isi.push({ teks: s, tengah: true, gaya }));
  const biasa = (...baris) => baris.forEach((s) => isi.push({ teks: s }));
  const garis = () => biasa('-'.repeat(LEBAR));

  tengah(atur.nama_warung, 'besar');
  if (atur.alamat) tengah(atur.alamat);
  if (atur.telepon) tengah(atur.telepon);
  garis();
  biasa(...kiriKanan(t.nomor, `${tanggalWita(t.dibayar_pada || t.waktu)} ${jamWita(t.dibayar_pada || t.waktu)}`));
  biasa(...bungkus(`Kasir: ${namaKasir}`, LEBAR));
  biasa(...bungkus(t.jenis === 'makan' ? `Makan di tempat${t.meja ? ', meja ' + t.meja : ''}` : 'Bungkus', LEBAR));
  garis();
  for (const i of t.item) {
    biasa(...bungkus(i.nama, LEBAR));
    if (i.pilihan.length) biasa(...bungkus(i.pilihan.join(', '), LEBAR - 2).map((s) => '  ' + s));
    if (i.catatan) biasa(...bungkus('* ' + i.catatan, LEBAR - 2).map((s) => '  ' + s));
    biasa(...kiriKanan(`${i.jumlah} x ${rp(i.harga)}`, rp(i.harga * i.jumlah), LEBAR - 2).map((s) => '  ' + s));
  }
  garis();
  if (t.promo) biasa(...kiriKanan('Subtotal', rp(t.total + t.promo.potongan)), ...kiriKanan(`Promo ${t.promo.kode}`, rp(-t.promo.potongan)));
  isi.push({ teks: kiriKanan('TOTAL', rp(t.total))[0], gaya: 'tebal' });
  if (t.cara_bayar === 'tunai') {
    biasa(...kiriKanan('Tunai', rp(t.uang_diterima)), ...kiriKanan('Kembalian', rp(t.uang_diterima - t.total)));
  } else if (t.cara_bayar === 'qris') biasa(...kiriKanan('QRIS', rp(t.total)));
  if (t.status === 'batal') tengah('*** DIBATALKAN ***', 'tebal');
  if (ulang) tengah('(cetak ulang)');
  if (atur.catatan_struk) {
    biasa('');
    tengah(atur.catatan_struk);
  }
  return isi;
}

/** Mengubah susunan struk menjadi perintah ESC/POS dalam base64. */
export function keEscPos(isi) {
  const b = [0x1b, 0x40];
  for (const x of isi) {
    b.push(0x1b, 0x61, x.tengah ? 1 : 0, 0x1b, 0x45, x.gaya ? 1 : 0, 0x1d, 0x21, x.gaya === 'besar' ? 0x11 : 0);
    for (const c of polos(x.teks)) b.push(c.charCodeAt(0));
    b.push(0x0a);
  }
  b.push(0x1b, 0x40, 0x0a, 0x0a, 0x0a);
  return btoa(String.fromCharCode(...b));
}
