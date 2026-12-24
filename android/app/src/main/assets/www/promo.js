// Aturan kode promo. Dihitung di tablet supaya tetap jalan saat offline.
import { hariUsaha, rp } from './alat.js';

export const rapikanKode = (teks) => String(teks).toUpperCase().replace(/\s+/g, '');

/** Potongan persen dibulatkan ke bawah ke kelipatan Rp100, supaya kembalian mudah. */
export function hitungPotongan(promo, subtotal) {
  let n = promo.nilai;
  if (promo.jenis === 'persen') {
    n = Math.floor((subtotal * promo.nilai) / 10000) * 100;
    if (promo.nilai === 100) n = subtotal;
    if (promo.maks_potongan) n = Math.min(n, promo.maks_potongan);
  }
  return Math.min(n, subtotal);
}

const tanggal = (s) => s.split('-').reverse().join('/');

/** Mengembalikan { id, kode, potongan }, atau melempar galat yang bisa dibacakan ke pelanggan. */
export function pakaiPromo(daftar, teks, subtotal, waktu, jamGanti) {
  const kode = rapikanKode(teks);
  if (!kode) throw new Error('Ketik kode promo dulu.');
  const p = daftar.find((x) => x.kode === kode);
  if (!p) throw new Error(`Kode ${kode} tidak ditemukan atau sudah tidak berlaku.`);
  const hari = hariUsaha(waktu, jamGanti);
  if (p.mulai && hari < p.mulai) throw new Error(`Kode ${kode} baru berlaku mulai ${tanggal(p.mulai)}.`);
  if (p.sampai && hari > p.sampai) throw new Error(`Kode ${kode} sudah berakhir pada ${tanggal(p.sampai)}.`);
  if (subtotal < p.min_belanja) throw new Error(`Minimal belanja ${rp(p.min_belanja)}, masih kurang ${rp(p.min_belanja - subtotal)}.`);
  const potongan = hitungPotongan(p, subtotal);
  if (!potongan) throw new Error('Belanja terlalu kecil untuk mendapat potongan.');
  return { id: p.id, kode, potongan };
}
