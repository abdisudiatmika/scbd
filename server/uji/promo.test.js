import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hitungPotongan, pakaiPromo } from '../../android/app/src/main/assets/www/promo.js';
import { LEBAR, susunStruk } from '../../android/app/src/main/assets/www/struk.js';

const persen = { id: 'x', kode: 'HEMAT10', jenis: 'persen', nilai: 10, maks_potongan: null, min_belanja: 30000, mulai: '2026-12-24', sampai: '2026-12-25' };

test('potongan dihitung dan dibatasi dengan benar', () => {
  assert.equal(hitungPotongan(persen, 45500), 4500, 'dibulatkan ke bawah ke Rp100');
  assert.equal(hitungPotongan({ ...persen, maks_potongan: 3000 }, 45500), 3000);
  assert.equal(hitungPotongan({ ...persen, nilai: 100 }, 45550), 45550);
  assert.equal(hitungPotongan({ jenis: 'rupiah', nilai: 5000 }, 3000), 3000, 'tidak pernah melebihi belanja');
});

test('syarat promo diperiksa di tablet', () => {
  const pakai = (teks, subtotal, waktu, jam = 0) => pakaiPromo([persen], teks, subtotal, waktu, jam);
  assert.deepEqual(pakai(' hemat 10 ', 40000, '2026-12-24T03:00:00Z'), { id: 'x', kode: 'HEMAT10', potongan: 4000 });
  assert.throws(() => pakai('', 40000, '2026-12-24T03:00:00Z'), /Ketik/);
  assert.throws(() => pakai('SALAH', 40000, '2026-12-24T03:00:00Z'), /tidak ditemukan/);
  assert.throws(() => pakai('HEMAT10', 29000, '2026-12-24T03:00:00Z'), /kurang Rp1\.000/);
  assert.throws(() => pakai('HEMAT10', 40000, '2026-12-23T15:59:00Z'), /mulai 24\/12\/2026/);
  assert.throws(() => pakai('HEMAT10', 40000, '2026-12-25T16:00:00Z'), /berakhir/);
  assert.ok(pakai('HEMAT10', 40000, '2026-12-25T16:00:00Z', 3), 'mengikuti jam pergantian hari usaha');
});

test('struk memuat subtotal dan potongan', () => {
  const t = { nomor: 'A-1', jenis: 'bungkus', status: 'lunas', cara_bayar: 'tunai', uang_diterima: 50000, total: 36000, promo: { id: 'x', kode: 'P'.repeat(20), potongan: 4000 },
    waktu: '2026-12-24T03:00:00Z', dibayar_pada: '2026-12-24T03:00:00Z', item: [{ nama: 'Ayam', harga: 20000, jumlah: 2, pilihan: [], catatan: '' }] };
  const teks = susunStruk(t, { nama_warung: 'Warung' }, 'Sari').map((b) => b.teks);
  assert.ok(teks.every((s) => s.length <= LEBAR));
  assert.match(teks.join('\n'), /Subtotal +Rp40\.000\nPromo\s+P{20} +-Rp4\.000\nTOTAL +Rp36\.000/);
});
