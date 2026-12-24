const geser = (tgl, n) => new Date(Date.parse(tgl + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10);
export const seninDari = (tgl) => geser(tgl, -((new Date(tgl + 'T00:00:00Z').getUTCDay() + 6) % 7));

const RINGKAS = `SELECT
  coalesce(sum(total) FILTER (WHERE status = 'lunas'), 0)::int AS omzet,
  count(*) FILTER (WHERE status = 'lunas')::int AS jumlah,
  coalesce(sum(total) FILTER (WHERE status = 'lunas' AND cara_bayar = 'tunai'), 0)::int AS tunai,
  coalesce(sum(total) FILTER (WHERE status = 'lunas' AND cara_bayar = 'qris'), 0)::int AS qris,
  coalesce(sum(potongan) FILTER (WHERE status = 'lunas'), 0)::int AS potongan
  FROM transaksi WHERE hari_usaha BETWEEN $1 AND $2`;

const PROMO = `SELECT p.kode, count(*)::int AS jumlah, sum(t.potongan)::int AS potongan, sum(t.total)::int AS omzet
  FROM transaksi t JOIN promo p ON p.id = t.promo_id
  WHERE t.status = 'lunas' AND t.hari_usaha BETWEEN $1 AND $2 GROUP BY p.id ORDER BY jumlah DESC, p.kode`;

// Penjualan per menu dihitung dari harga menu, sebelum potongan promo.
const TERLARIS = `SELECT i.nama, sum(i.jumlah)::int AS jumlah, sum(i.jumlah * i.harga)::int AS omzet
  FROM transaksi_item i JOIN transaksi t ON t.id = i.transaksi_id
  WHERE t.status = 'lunas' AND t.hari_usaha BETWEEN $1 AND $2
  GROUP BY i.nama ORDER BY jumlah DESC, omzet DESC, i.nama`;

export const hariIni = async (db) => (await db.query('SELECT hari_usaha(now()) AS h')).rows[0].h;

export async function laporanHarian(db, tanggal) {
  const [r, laris, batal, shift, promo] = await Promise.all([
    db.query(RINGKAS, [tanggal, tanggal]),
    db.query(TERLARIS, [tanggal, tanggal]),
    db.query(
      `SELECT t.id, t.nomor, t.total, t.batal_pada, t.batal_alasan, t.dibayar_pada IS NOT NULL AS sudah_dibayar, p.nama AS oleh
       FROM transaksi t LEFT JOIN pengguna p ON p.id = t.batal_oleh
       WHERE t.status = 'batal' AND t.hari_usaha = $1 ORDER BY t.batal_pada`, [tanggal]),
    db.query(
      `SELECT s.id, p.nama AS kasir, s.buka, s.tutup, s.modal_awal, s.tunai, s.qris, s.kas_seharusnya, s.uang_akhir, s.selisih, s.catatan
       FROM shift_kas s JOIN pengguna p ON p.id = s.kasir_id WHERE s.hari_usaha = $1 ORDER BY s.buka`, [tanggal]),
    db.query(PROMO, [tanggal, tanggal]),
  ]);
  return { tanggal, ...r.rows[0], terlaris: laris.rows, pembatalan: batal.rows, shift: shift.rows, promo: promo.rows };
}

export async function laporanMingguan(db, tanggal) {
  const mulai = seninDari(tanggal);
  const akhir = geser(mulai, 6);
  const [r, lalu, hari, laris, jam, promo] = await Promise.all([
    db.query(RINGKAS, [mulai, akhir]),
    db.query(RINGKAS, [geser(mulai, -7), geser(mulai, -1)]),
    db.query(
      `SELECT d::date AS tanggal, coalesce(sum(t.total), 0)::int AS omzet, count(t.id)::int AS jumlah
       FROM generate_series($1::date, $2::date, '1 day') d
       LEFT JOIN transaksi t ON t.hari_usaha = d::date AND t.status = 'lunas' GROUP BY d ORDER BY d`, [mulai, akhir]),
    db.query(TERLARIS, [mulai, akhir]),
    db.query(
      `SELECT extract(hour FROM waktu AT TIME ZONE 'Asia/Makassar')::int AS jam, count(*)::int AS jumlah, sum(total)::int AS omzet
       FROM transaksi WHERE status = 'lunas' AND hari_usaha BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 1`, [mulai, akhir]),
    db.query(PROMO, [mulai, akhir]),
  ]);
  return { mulai, akhir, ...r.rows[0], minggu_lalu: lalu.rows[0], per_hari: hari.rows, terlaris: laris.rows, per_jam: jam.rows, promo: promo.rows };
}

export async function laporanStok(db, dari, sampai) {
  const { rows } = await db.query(
    `SELECT b.id, b.nama, b.satuan, b.stok, b.minimum, b.stok <= b.minimum AS menipis,
       coalesce(sum(g.jumlah) FILTER (WHERE g.jenis = 'masuk'), 0) AS masuk,
       coalesce(-sum(g.jumlah) FILTER (WHERE g.jenis IN ('terjual', 'batal')), 0) AS terpakai,
       coalesce(-sum(g.jumlah) FILTER (WHERE g.jenis = 'rusak'), 0) AS rusak,
       coalesce(sum(g.jumlah) FILTER (WHERE g.jenis = 'opname'), 0) AS penyesuaian,
       coalesce(sum(g.harga_beli) FILTER (WHERE g.jenis = 'masuk'), 0)::int AS belanja
     FROM barang b LEFT JOIN gerakan_stok g ON g.barang_id = b.id AND g.hari_usaha BETWEEN $1 AND $2
     WHERE b.aktif GROUP BY b.id ORDER BY b.nama`, [dari, sampai]);
  return { dari, sampai, barang: rows };
}
