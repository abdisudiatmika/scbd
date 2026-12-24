import { Galat, cek, catatJejak } from './alat.js';

function bacaItem(daftar) {
  if (!cek.larik(daftar, 'Daftar item', 200).length) throw new Galat(400, 'Pesanan masih kosong.');
  return daftar.map((i) => ({
    menu_id: cek.uuid(i.menu_id, 'Menu'),
    nama: cek.teks(i.nama, 'Nama item'),
    harga: cek.bulat(i.harga, 'Harga item'),
    jumlah: cek.bulat(i.jumlah, 'Jumlah item', { min: 1, maks: 999 }),
    pilihan: cek.larik(i.pilihan || [], 'Pilihan', 20).map((p) => cek.teks(p, 'Pilihan')),
    catatan: cek.teks(i.catatan, 'Catatan item', { maks: 200, kosong: true }),
  }));
}

/**
 * Potongan dari tablet diterima apa adanya selama tidak melebihi belanja. Pelanggan sudah membayar,
 * jadi promo yang berubah atau berakhir saat tablet offline tidak boleh membuat transaksinya ditolak.
 */
function bacaPromo(p, subtotal) {
  if (!p) return { id: null, kode: null, potongan: 0 };
  const potongan = cek.bulat(p.potongan, 'Potongan promo');
  if (potongan > subtotal) throw new Galat(400, 'Potongan promo melebihi total belanja.');
  return { id: cek.uuid(p.id, 'Promo'), kode: cek.teks(p.kode, 'Kode promo', { maks: 20 }), potongan };
}

async function kurangiStok(k, transaksiId, penggunaId, waktu) {
  await k.query(
    `WITH pakai AS (
       SELECT r.barang_id, sum(r.jumlah * i.jumlah) AS jumlah
       FROM transaksi_item i JOIN resep r ON r.menu_id = i.menu_id
       WHERE i.transaksi_id = $1::uuid GROUP BY r.barang_id ORDER BY r.barang_id
     ), ubah AS (
       UPDATE barang b SET stok = b.stok - p.jumlah FROM pakai p WHERE b.id = p.barang_id
     )
     INSERT INTO gerakan_stok (barang_id, jenis, jumlah, pengguna_id, transaksi_id, waktu, hari_usaha)
     SELECT barang_id, 'terjual', -jumlah, $2::uuid, $1::uuid, $3::timestamptz, hari_usaha($3::timestamptz) FROM pakai`,
    [transaksiId, penggunaId, waktu],
  );
}

/** Mengembalikan persis jumlah yang dulu dikurangi, walaupun resepnya sudah berubah. */
async function kembalikanStok(k, transaksiId, penggunaId) {
  await k.query(
    `WITH pakai AS (
       SELECT barang_id, -sum(jumlah) AS jumlah FROM gerakan_stok
       WHERE transaksi_id = $1::uuid AND jenis = 'terjual' GROUP BY barang_id
     ), ubah AS (
       UPDATE barang b SET stok = b.stok + p.jumlah FROM pakai p WHERE b.id = p.barang_id
     )
     INSERT INTO gerakan_stok (barang_id, jenis, jumlah, alasan, pengguna_id, transaksi_id, hari_usaha)
     SELECT barang_id, 'batal', jumlah, 'Transaksi dibatalkan', $2::uuid, $1::uuid, hari_usaha(now()) FROM pakai`,
    [transaksiId, penggunaId],
  );
}

export async function simpanShift(k, perangkatId, s) {
  const id = cek.uuid(s.id, 'Shift');
  const buka = cek.waktu(s.buka, 'Waktu buka');
  await k.query(
    `INSERT INTO shift (id, perangkat_id, kasir_id, buka, modal_awal, hari_usaha)
     VALUES ($1, $2, $3, $4::timestamptz, $5, hari_usaha($4::timestamptz)) ON CONFLICT (id) DO NOTHING`,
    [id, perangkatId, cek.uuid(s.kasir_id, 'Kasir'), buka, cek.bulat(s.modal_awal, 'Modal awal')],
  );
  if (!s.tutup) return;
  // Shift yang sudah ditutup admin tidak ditimpa.
  await k.query(
    `UPDATE shift SET tutup = $2, uang_akhir = $3, catatan = $4, ditutup_oleh = kasir_id
     WHERE id = $1 AND tutup IS NULL`,
    [id, cek.waktu(s.tutup, 'Waktu tutup'), cek.bulat(s.uang_akhir, 'Uang akhir'),
      cek.teks(s.catatan, 'Catatan', { maks: 300, kosong: true })],
  );
}

/**
 * Menyimpan satu transaksi dari tablet. Aman dikirim berulang: id transaksi dibuat di tablet,
 * versi lama diabaikan, dan transaksi yang sudah lunas atau batal tidak berubah lagi.
 * Perangkat tidak dicocokkan, karena tablet yang dipasang ulang mendapat identitas baru.
 */
export async function simpanTransaksi(k, perangkatId, t) {
  const id = cek.uuid(t.id, 'Transaksi');
  const versi = cek.bulat(t.versi, 'Versi', { min: 1 });
  const status = cek.pilih(t.status, ['tersimpan', 'lunas', 'batal'], 'Status');
  await k.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
  const lama = (await k.query('SELECT status, versi FROM transaksi WHERE id = $1', [id])).rows[0];
  if (lama && (lama.status !== 'tersimpan' || lama.versi >= versi)) return;

  const item = bacaItem(t.item);
  const subtotal = item.reduce((n, i) => n + i.harga * i.jumlah, 0);
  const promo = bacaPromo(status === 'lunas' ? t.promo : null, subtotal);
  const total = subtotal - promo.potongan;
  const waktu = cek.waktu(t.waktu, 'Waktu');
  const kasirId = cek.uuid(t.kasir_id, 'Kasir');
  let cara = null;
  let diterima = null;
  let dibayar = null;
  let batal = null;
  let alasan = null;
  if (status === 'lunas') {
    cara = cek.pilih(t.cara_bayar, ['tunai', 'qris'], 'Cara bayar');
    dibayar = cek.waktu(t.dibayar_pada, 'Waktu bayar');
    diterima = cara === 'tunai' ? cek.bulat(t.uang_diterima, 'Uang diterima') : total;
    if (diterima < total) throw new Galat(400, 'Uang diterima kurang dari total.');
  } else if (status === 'batal') {
    batal = cek.waktu(t.batal_pada, 'Waktu batal');
    alasan = cek.teks(t.batal_alasan, 'Alasan batal', { maks: 200 });
  }
  const nilai = [
    id, cek.teks(t.nomor, 'Nomor', { maks: 30 }), versi, perangkatId, kasirId, cek.uuid(t.shift_id, 'Shift'),
    cek.pilih(t.jenis, ['makan', 'bungkus'], 'Jenis pesanan'), cek.teks(t.meja, 'Meja', { maks: 20, kosong: true }),
    status, total, cara, diterima, waktu, dibayar, batal, alasan,
    promo.id, promo.kode, promo.potongan,
  ];
  await k.query(
    `INSERT INTO transaksi (id, nomor, versi, perangkat_id, kasir_id, shift_id, jenis, meja, status, total,
       cara_bayar, uang_diterima, waktu, dibayar_pada, batal_pada, batal_alasan, promo_id, promo_kode, potongan, batal_oleh, hari_usaha)
     VALUES ($1,$2,$3,$4,$5::uuid,$6,$7,$8,$9::text,$10,$11,$12,$13::timestamptz,$14::timestamptz,$15,$16,$17,$18,$19,
       CASE WHEN $9::text = 'batal' THEN $5::uuid END, hari_usaha(coalesce($14::timestamptz, $13::timestamptz)))
     ON CONFLICT (id) DO UPDATE SET versi=$3, perangkat_id=$4, kasir_id=$5, shift_id=$6, jenis=$7, meja=$8, status=$9, total=$10,
       cara_bayar=$11, uang_diterima=$12, dibayar_pada=$14, batal_pada=$15, batal_alasan=$16,
       promo_id=$17, promo_kode=$18, potongan=$19,
       batal_oleh=excluded.batal_oleh, hari_usaha=excluded.hari_usaha`,
    nilai,
  );
  await k.query('DELETE FROM transaksi_item WHERE transaksi_id = $1', [id]);
  for (const [n, i] of item.entries()) {
    await k.query(
      'INSERT INTO transaksi_item (transaksi_id, urutan, menu_id, nama, harga, jumlah, pilihan, catatan) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, n, i.menu_id, i.nama, i.harga, i.jumlah, JSON.stringify(i.pilihan), i.catatan],
    );
  }
  if (status === 'lunas') await kurangiStok(k, id, kasirId, dibayar);
}

export async function batalkanTransaksi(k, { id, adminId, alasan, kembalikan, shiftId = null }) {
  const t = (await k.query('SELECT status, nomor, total FROM transaksi WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!t) throw new Galat(404, 'Transaksi tidak ditemukan di server.');
  if (t.status === 'batal') throw new Galat(409, 'Transaksi ini sudah dibatalkan.');
  if (t.status !== 'lunas') throw new Galat(409, 'Pesanan ini belum dibayar. Batalkan dari tablet kasir.');
  const { rows } = await k.query(
    `UPDATE transaksi SET status = 'batal', batal_pada = now(), batal_oleh = $2, batal_alasan = $3, batal_shift_id = $4
     WHERE id = $1 RETURNING batal_pada`,
    [id, adminId, alasan, shiftId],
  );
  if (kembalikan) await kembalikanStok(k, id, adminId);
  await catatJejak(k, adminId, 'batal_transaksi', { nomor: t.nomor, total: t.total, alasan, stok_dikembalikan: Boolean(kembalikan) });
  return rows[0].batal_pada;
}
