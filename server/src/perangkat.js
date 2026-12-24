import { Galat, Pembatas, alamatIp, buatToken, cek, cocokRahasia, sidik } from './alat.js';
import { batalkanTransaksi, simpanShift, simpanTransaksi } from './penjualan.js';

export default async function rutePerangkat(app, { db }) {
  const batasPasang = new Pembatas(10, 15);
  const batasPin = new Pembatas(5, 5);

  app.post('/pasang', async (req) => {
    const ip = alamatIp(req);
    batasPasang.periksa(ip);
    const kode = cek.teks(req.body?.kode, 'Kode pemasangan', { maks: 20 }).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return db.transaksi(async (k) => {
      const { rows } = await k.query('DELETE FROM kode_pasang WHERE kode_hash = $1 AND kedaluwarsa > now() RETURNING nama', [sidik(kode)]);
      if (!rows[0]) {
        batasPasang.gagal(ip);
        throw new Galat(400, 'Kode salah atau sudah kedaluwarsa. Buat kode baru di portal admin.');
      }
      await k.query('LOCK TABLE perangkat IN SHARE ROW EXCLUSIVE MODE');
      const n = (await k.query('SELECT count(*) AS n FROM perangkat')).rows[0].n;
      const huruf = String.fromCharCode(65 + (n % 26)) + (n >= 26 ? Math.floor(n / 26) : '');
      const token = buatToken();
      const p = await k.query('INSERT INTO perangkat (nama, kode, token_hash) VALUES ($1, $2, $3) RETURNING id, nama, kode', [rows[0].nama, huruf, sidik(token)]);
      return { token, perangkat: p.rows[0] };
    });
  });

  app.register(async (app) => {
    app.decorateRequest('perangkat', null);
    app.addHook('onRequest', async (req) => {
      const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
      const { rows } = token
        ? await db.query('UPDATE perangkat SET terakhir = now() WHERE token_hash = $1 AND aktif RETURNING id, nama, kode', [sidik(token)])
        : { rows: [] };
      if (!rows[0]) throw new Galat(401, 'Perangkat ini belum terdaftar atau aksesnya sudah dicabut.');
      req.perangkat = rows[0];
    });

    async function cekPin(req, penggunaId, pin, peran) {
      const kunci = `${req.perangkat.id}:${penggunaId}`;
      batasPin.periksa(kunci);
      const u = (await db.query('SELECT id, nama, peran, pin_hash, pin_versi FROM pengguna WHERE id = $1 AND aktif', [penggunaId])).rows[0];
      const cocok = await cocokRahasia(cek.pin(pin), u?.pin_hash);
      if (!cocok || (peran && u.peran !== peran)) {
        batasPin.gagal(kunci);
        throw new Galat(403, 'PIN salah.');
      }
      batasPin.berhasil(kunci);
      return { id: u.id, nama: u.nama, peran: u.peran, pin_versi: u.pin_versi };
    }

    app.get('/katalog', async (req) => {
      const [atur, kategori, menu, pengguna, promo] = await Promise.all([
        db.query('SELECT nama_warung, alamat, telepon, catatan_struk, jam_ganti_hari FROM pengaturan'),
        db.query('SELECT id, nama FROM kategori ORDER BY urutan, nama'),
        db.query(`SELECT id, nama, kategori_id, harga, pilihan, tersedia, foto_versi, foto IS NOT NULL AS ada_foto
                  FROM menu WHERE aktif ORDER BY nama`),
        db.query('SELECT id, nama, peran, pin_versi FROM pengguna WHERE aktif AND pin_hash IS NOT NULL ORDER BY nama'),
        // Promo yang belum mulai ikut dikirim, supaya tetap bisa dipakai kalau tablet sedang offline saat promonya mulai.
        db.query(`SELECT id, kode, jenis, nilai, maks_potongan, min_belanja, mulai, sampai FROM promo
                  WHERE aktif AND (sampai IS NULL OR sampai >= hari_usaha(now())) ORDER BY kode`),
      ]);
      return {
        waktu: new Date(), perangkat: req.perangkat, pengaturan: atur.rows[0],
        kategori: kategori.rows, menu: menu.rows, pengguna: pengguna.rows, promo: promo.rows,
      };
    });

    app.post('/masuk', async (req) => cekPin(req, cek.uuid(req.body?.pengguna_id, 'Pengguna'), req.body?.pin));

    app.post('/sinkron', { bodyLimit: 4 * 1024 * 1024 }, async (req) => {
      const b = req.body || {};
      const shift = cek.larik(b.shift || [], 'Shift', 50);
      const transaksi = cek.larik(b.transaksi || [], 'Transaksi', 100);
      const habis = cek.larik(b.menu_tersedia || [], 'Status menu', 500);
      const hasil = { transaksi: {}, shift: {}, menu_tersedia: true, waktu: new Date() };

      // Setiap data disimpan sendiri, supaya satu data bermasalah tidak menahan yang lain.
      const kerjakan = async (tujuan, data, fn) => {
        const id = String(data?.id);
        try {
          await db.transaksi((k) => fn(k, req.perangkat.id, data));
          tujuan[id] = { ok: true };
        } catch (e) {
          // 22xxx/23xxx: data tidak bisa diterima. Selain itu gangguan server, tablet akan mencoba lagi.
          const ditolak = (e.statusCode && e.statusCode < 500) || /^2[23]/.test(e.code || '');
          if (!ditolak) throw e;
          req.log.warn({ id, pesan: e.message }, 'data sinkron ditolak');
          tujuan[id] = { ok: false, pesan: e.statusCode ? e.message : 'Data tidak sesuai dengan server.' };
        }
      };
      for (const s of shift) await kerjakan(hasil.shift, { ...s, tutup: null }, simpanShift);
      for (const t of transaksi) await kerjakan(hasil.transaksi, t, simpanTransaksi);
      for (const s of shift) if (s.tutup && hasil.shift[s.id]?.ok) await kerjakan(hasil.shift, s, simpanShift);
      for (const m of habis) {
        await db.query('UPDATE menu SET tersedia = $2 WHERE id = $1', [cek.uuid(m.id, 'Menu'), m.tersedia === true]);
      }
      if (b.shift_aktif) {
        const s = (await db.query('SELECT tutup FROM shift WHERE id = $1', [cek.uuid(b.shift_aktif, 'Shift')])).rows[0];
        hasil.shift_aktif_ditutup = Boolean(s?.tutup);
      }
      // Pembatalan lewat portal perlu diketahui tablet supaya hitungan kas di tablet tetap benar.
      hasil.dibatalkan = (await db.query(
        `SELECT id, batal_pada, batal_alasan, batal_shift_id FROM transaksi
         WHERE perangkat_id = $1 AND status = 'batal' AND dibayar_pada IS NOT NULL AND batal_pada > now() - interval '3 days'`,
        [req.perangkat.id],
      )).rows;
      return hasil;
    });

    app.post('/batal', async (req) => {
      const b = req.body || {};
      const id = cek.uuid(b.transaksi_id, 'Transaksi');
      const alasan = cek.teks(b.alasan, 'Alasan', { maks: 200 });
      const shiftId = b.shift_id ? cek.uuid(b.shift_id, 'Shift') : null;
      const admin = await cekPin(req, cek.uuid(b.admin_id, 'Admin'), b.pin, 'admin');
      const batalPada = await db.transaksi((k) => batalkanTransaksi(k, {
        id, adminId: admin.id, alasan, kembalikan: b.kembalikan_stok === true, shiftId,
      }));
      return { batal_pada: batalPada, batal_alasan: alasan, batal_shift_id: shiftId };
    });
  });
}
