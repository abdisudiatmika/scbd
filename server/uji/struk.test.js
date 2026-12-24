import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEBAR, keEscPos, susunStruk } from '../../android/app/src/main/assets/www/struk.js';

test('setiap baris struk muat di kertas 58 mm', () => {
  const t = {
    nomor: 'A-1224-001', jenis: 'makan', meja: 'pojok kanan dekat jendela', status: 'lunas', cara_bayar: 'tunai', uang_diterima: 100000000, total: 99999900,
    waktu: '2026-12-24T16:30:00Z', dibayar_pada: '2026-12-24T16:30:00Z',
    item: [{ nama: 'Bebek Goréng Sambal Hitam Khas Madura Porsi Besar', harga: 9999990, jumlah: 10, pilihan: ['Paha', 'Extra pedas sekali'], catatan: 'x'.repeat(70) }],
  };
  const isi = susunStruk(t, { nama_warung: 'Warung Lalapan Sadadewa Denpasar', alamat: 'Jl. Raya Kampus Unud No. 123, Jimbaran', telepon: '0812', catatan_struk: 'Terima kasih!' }, 'Sari', true);
  for (const b of isi) assert.ok(b.teks.length <= (b.gaya === 'besar' ? LEBAR / 2 : LEBAR), b.teks);
  const teks = isi.map((b) => b.teks).join('\n');
  assert.match(teks, /25\/12\/2026 00\.30/, 'jam memakai WITA');
  assert.match(teks, /Goreng/);
  assert.ok(Buffer.from(keEscPos(isi), 'base64').every((c) => c < 0x80));
});
