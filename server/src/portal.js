import { Galat, Pembatas, alamatIp, buatKode, buatToken, catatJejak, cek, cocokRahasia, hashRahasia, sidik } from './alat.js';
import { batalkanTransaksi } from './penjualan.js';
import { hariIni, laporanHarian, laporanMingguan, laporanStok } from './laporan.js';
import { kePdf, keXlsx, tabelHarian, tabelMingguan, tabelStok } from './ekspor.js';

const KUKI = 'kasir_admin';
const BATAS_DIAM = '30 minutes';

export default async function rutePortal(app, { db, kukiAman }) {
  const batasIp = new Pembatas(8, 15);
  const batasAkun = new Pembatas(30, 15);
  const kuki = { path: '/api/portal', httpOnly: true, sameSite: 'strict', secure: kukiAman };

  // Header khusus tidak bisa dikirim oleh formulir di situs lain.
  app.addHook('onRequest', async (req) => {
    if (req.method !== 'GET' && req.headers['x-portal'] !== '1') throw new Galat(403, 'Permintaan ditolak.');
  });

  app.post('/masuk', async (req, res) => {
    const username = cek.teks(req.body?.username, 'Nama pengguna', { maks: 50 }).toLowerCase();
    const sandi = cek.teks(req.body?.sandi, 'Kata sandi', { maks: 200 });
    const kunciIp = `${alamatIp(req)}|${username}`;
    batasIp.periksa(kunciIp);
    batasAkun.periksa(username);
    const u = (await db.query("SELECT id, nama, sandi_hash FROM pengguna WHERE username = $1 AND aktif AND peran = 'admin'", [username])).rows[0];
    if (!(await cocokRahasia(sandi, u?.sandi_hash))) {
      batasIp.gagal(kunciIp);
      batasAkun.gagal(username);
      throw new Galat(401, 'Nama pengguna atau kata sandi salah.');
    }
    batasIp.berhasil(kunciIp);
    const token = buatToken();
    await db.query(`DELETE FROM sesi WHERE terakhir < now() - interval '${BATAS_DIAM}'`);
    await db.query('INSERT INTO sesi (token_hash, pengguna_id) VALUES ($1, $2)', [sidik(token), u.id]);
    res.setCookie(KUKI, token, kuki);
    return { id: u.id, nama: u.nama };
  });

  app.register(async (app) => {
    app.decorateRequest('admin', null);
    app.addHook('onRequest', async (req) => {
      const token = req.cookies[KUKI];
      const { rows } = token
        ? await db.query(
          `UPDATE sesi s SET terakhir = now() FROM pengguna p
           WHERE s.token_hash = $1 AND s.terakhir > now() - interval '${BATAS_DIAM}' AND s.dibuat > now() - interval '7 days'
             AND p.id = s.pengguna_id AND p.aktif AND p.peran = 'admin'
           RETURNING p.id, p.nama`, [sidik(token)])
        : { rows: [] };
      if (!rows[0]) throw new Galat(401, 'Silakan masuk lagi.');
      req.admin = rows[0];
    });

    app.get('/saya', async (req) => req.admin);
    app.post('/keluar', async (req, res) => {
      await db.query('DELETE FROM sesi WHERE token_hash = $1', [sidik(req.cookies[KUKI])]);
      res.clearCookie(KUKI, kuki);
      return { ok: true };
    });

    app.get('/beranda', async () => {
      const tanggal = await hariIni(db);
      const [harian, shift, menipis, perangkat] = await Promise.all([
        laporanHarian(db, tanggal),
        db.query(`SELECT s.id, p.nama AS kasir, d.nama AS perangkat, s.buka, s.modal_awal, s.tunai, s.qris, s.kas_seharusnya
                  FROM shift_kas s JOIN pengguna p ON p.id = s.kasir_id JOIN perangkat d ON d.id = s.perangkat_id
                  WHERE s.tutup IS NULL ORDER BY s.buka`),
        db.query('SELECT id, nama, satuan, stok, minimum FROM barang WHERE aktif AND stok <= minimum ORDER BY stok - minimum, nama'),
        db.query('SELECT nama, terakhir FROM perangkat WHERE aktif ORDER BY nama'),
      ]);
      return { ...harian, shift_berjalan: shift.rows, menipis: menipis.rows, perangkat: perangkat.rows };
    });

    // Menu
    app.get('/menu', async () => {
      const [kategori, menu] = await Promise.all([
        db.query('SELECT id, nama, urutan FROM kategori ORDER BY urutan, nama'),
        db.query(`SELECT m.id, m.nama, m.kategori_id, m.harga, m.pilihan, m.tersedia, m.aktif, m.foto_versi, m.foto IS NOT NULL AS ada_foto,
                    coalesce((SELECT json_agg(json_build_object('barang_id', r.barang_id, 'jumlah', r.jumlah)) FROM resep r WHERE r.menu_id = m.id), '[]') AS resep
                  FROM menu m ORDER BY m.nama`),
      ]);
      return { kategori: kategori.rows, menu: menu.rows };
    });

    app.post('/kategori', async (req) => (await db.query(
      'INSERT INTO kategori (nama, urutan) VALUES ($1, (SELECT coalesce(max(urutan), 0) + 1 FROM kategori)) RETURNING id, nama',
      [cek.teks(req.body?.nama, 'Nama kategori', { maks: 40 })])).rows[0]);
    app.put('/kategori/:id', async (req) => {
      await db.query('UPDATE kategori SET nama = $2 WHERE id = $1', [cek.uuid(req.params.id, 'Kategori'), cek.teks(req.body?.nama, 'Nama kategori', { maks: 40 })]);
      return { ok: true };
    });
    app.delete('/kategori/:id', async (req) => {
      await db.query('DELETE FROM kategori WHERE id = $1', [cek.uuid(req.params.id, 'Kategori')]);
      return { ok: true };
    });

    function bacaMenu(b = {}) {
      return {
        nama: cek.teks(b.nama, 'Nama menu', { maks: 60 }),
        kategori: b.kategori_id ? cek.uuid(b.kategori_id, 'Kategori') : null,
        harga: cek.bulat(b.harga, 'Harga', { maks: 10_000_000 }),
        tersedia: b.tersedia !== false,
        aktif: b.aktif !== false,
        pilihan: cek.larik(b.pilihan || [], 'Pilihan', 10).map((g) => {
          const opsi = cek.larik(g.opsi, 'Opsi', 20).map((o) => ({
            nama: cek.teks(o.nama, 'Nama opsi', { maks: 40 }),
            harga: cek.bulat(o.harga || 0, 'Tambahan harga', { maks: 1_000_000 }),
          }));
          if (!opsi.length) throw new Galat(400, 'Setiap kelompok pilihan perlu minimal satu opsi.');
          return { nama: cek.teks(g.nama, 'Nama pilihan', { maks: 40 }), wajib: g.wajib !== false, opsi };
        }),
        resep: cek.larik(b.resep || [], 'Pemakaian barang', 30).map((r) => ({
          barang: cek.uuid(r.barang_id, 'Barang'), jumlah: cek.angka(r.jumlah, 'Jumlah pemakaian', { min: 0.001 }),
        })),
      };
    }
    async function simpanMenu(req, id) {
      const m = bacaMenu(req.body);
      return db.transaksi(async (k) => {
        const nilai = [m.nama, m.kategori, m.harga, JSON.stringify(m.pilihan), m.tersedia, m.aktif];
        if (id) {
          const lama = (await k.query('SELECT nama, harga, pilihan FROM menu WHERE id = $1 FOR UPDATE', [id])).rows[0];
          if (!lama) throw new Galat(404, 'Menu tidak ditemukan.');
          await k.query('UPDATE menu SET nama=$1, kategori_id=$2, harga=$3, pilihan=$4, tersedia=$5, aktif=$6 WHERE id=$7', [...nilai, id]);
          const ubahPilihan = JSON.stringify(lama.pilihan.map((g) => g.opsi)) !== JSON.stringify(m.pilihan.map((g) => g.opsi));
          if (lama.harga !== m.harga || ubahPilihan) {
            await catatJejak(k, req.admin.id, 'ubah_harga', { menu: m.nama, dari: lama.harga, ke: m.harga, pilihan_berubah: ubahPilihan });
          }
        } else {
          id = (await k.query('INSERT INTO menu (nama, kategori_id, harga, pilihan, tersedia, aktif) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', nilai)).rows[0].id;
        }
        await k.query('DELETE FROM resep WHERE menu_id = $1', [id]);
        for (const r of m.resep) await k.query('INSERT INTO resep (menu_id, barang_id, jumlah) VALUES ($1, $2, $3)', [id, r.barang, r.jumlah]);
        return { id };
      });
    }
    app.post('/menu', (req) => simpanMenu(req));
    app.put('/menu/:id', (req) => simpanMenu(req, cek.uuid(req.params.id, 'Menu')));

    app.register(async (app) => {
      app.addContentTypeParser('image/jpeg', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, async (_req, isi) => isi);
      app.put('/menu/:id/foto', async (req) => {
        if (!Buffer.isBuffer(req.body) || req.body.readUIntBE(0, 3) !== 0xffd8ff) throw new Galat(400, 'Foto harus berupa JPEG.');
        await db.query('UPDATE menu SET foto = $2, foto_versi = foto_versi + 1 WHERE id = $1', [cek.uuid(req.params.id, 'Menu'), req.body]);
        return { ok: true };
      });
    });
    app.delete('/menu/:id/foto', async (req) => {
      await db.query('UPDATE menu SET foto = NULL WHERE id = $1', [cek.uuid(req.params.id, 'Menu')]);
      return { ok: true };
    });

    // Promo
    app.get('/promo', async () => (await db.query(
      `SELECT p.id, p.kode, p.jenis, p.nilai, p.maks_potongan, p.min_belanja, p.mulai, p.sampai, p.aktif,
         CASE WHEN NOT p.aktif THEN 'nonaktif' WHEN p.sampai < hari_usaha(now()) THEN 'berakhir' WHEN p.mulai > hari_usaha(now()) THEN 'menunggu' ELSE 'berlaku' END AS status,
         count(t.id)::int AS dipakai, coalesce(sum(t.potongan), 0)::int AS potongan
       FROM promo p LEFT JOIN transaksi t ON t.promo_id = p.id AND t.status = 'lunas'
       GROUP BY p.id ORDER BY p.aktif DESC, p.dibuat DESC`)).rows);
    async function simpanPromo(req, id) {
      const b = req.body || {};
      const kode = cek.teks(b.kode, 'Kode promo', { maks: 20 }).toUpperCase();
      if (!/^[A-Z0-9]{3,20}$/.test(kode)) throw new Galat(400, 'Kode promo harus 3 sampai 20 huruf atau angka, tanpa spasi.');
      const jenis = cek.pilih(b.jenis, ['persen', 'rupiah'], 'Jenis potongan');
      const nilai = cek.bulat(b.nilai, 'Besar potongan', { min: 1, maks: 10_000_000 });
      if (jenis === 'persen' && nilai > 100) throw new Galat(400, 'Potongan persen paling besar 100.');
      const maks = jenis === 'persen' && b.maks_potongan != null ? cek.bulat(b.maks_potongan, 'Potongan paling banyak', { min: 1 }) : null;
      const min = cek.bulat(b.min_belanja ?? 0, 'Minimal belanja');
      const mulai = b.mulai ? cek.tanggal(b.mulai, 'Tanggal mulai') : null;
      const sampai = b.sampai ? cek.tanggal(b.sampai, 'Tanggal berakhir') : null;
      if (mulai && sampai && sampai < mulai) throw new Galat(400, 'Tanggal berakhir tidak boleh sebelum tanggal mulai.');
      const nilaiKolom = [kode, jenis, nilai, maks, min, mulai, sampai, b.aktif !== false];
      return db.transaksi(async (k) => {
        const { rows } = id
          ? await k.query('UPDATE promo SET kode=$1, jenis=$2, nilai=$3, maks_potongan=$4, min_belanja=$5, mulai=$6, sampai=$7, aktif=$8 WHERE id=$9 RETURNING id', [...nilaiKolom, id])
          : await k.query('INSERT INTO promo (kode, jenis, nilai, maks_potongan, min_belanja, mulai, sampai, aktif) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', nilaiKolom);
        if (!rows[0]) throw new Galat(404, 'Promo tidak ditemukan.');
        await catatJejak(k, req.admin.id, 'simpan_promo', { id: rows[0].id, kode, jenis, nilai, maks_potongan: maks, min_belanja: min, mulai, sampai, aktif: b.aktif !== false });
        return rows[0];
      });
    }
    app.post('/promo', (req) => simpanPromo(req));
    app.put('/promo/:id', (req) => simpanPromo(req, cek.uuid(req.params.id, 'Promo')));

    // Inventaris
    app.get('/barang', async () => (await db.query('SELECT id, nama, satuan, stok, minimum, aktif, stok <= minimum AS menipis FROM barang ORDER BY aktif DESC, nama')).rows);

    const bacaBarang = (b = {}) => [
      cek.teks(b.nama, 'Nama barang', { maks: 60 }), cek.teks(b.satuan, 'Satuan', { maks: 20 }), cek.angka(b.minimum, 'Batas minimum'), b.aktif !== false,
    ];
    async function gerakkan(k, adminId, id, { jenis, jumlah, harga = null, alasan }) {
      const b = (await k.query('SELECT stok FROM barang WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!b) throw new Galat(404, 'Barang tidak ditemukan.');
      const selisih = jenis === 'opname' ? jumlah - b.stok : jenis === 'rusak' ? -jumlah : jumlah;
      const { rows } = await k.query('UPDATE barang SET stok = stok + $2 WHERE id = $1 RETURNING stok', [id, selisih]);
      await k.query(
        `INSERT INTO gerakan_stok (barang_id, jenis, jumlah, harga_beli, alasan, pengguna_id, hari_usaha)
         VALUES ($1, $2, $3, $4, $5, $6, hari_usaha(now()))`, [id, jenis, selisih, harga, alasan, adminId]);
      return rows[0];
    }
    app.post('/barang', async (req) => {
      const stok = cek.angka(req.body?.stok_awal ?? 0, 'Stok awal');
      return db.transaksi(async (k) => {
        const { id } = (await k.query('INSERT INTO barang (nama, satuan, minimum, aktif) VALUES ($1,$2,$3,$4) RETURNING id', bacaBarang(req.body))).rows[0];
        if (stok) await gerakkan(k, req.admin.id, id, { jenis: 'opname', jumlah: stok, alasan: 'Stok awal' });
        return { id };
      });
    });
    app.put('/barang/:id', async (req) => {
      await db.query('UPDATE barang SET nama=$2, satuan=$3, minimum=$4, aktif=$5 WHERE id=$1', [cek.uuid(req.params.id, 'Barang'), ...bacaBarang(req.body)]);
      return { ok: true };
    });
    app.post('/barang/:id/gerakan', async (req) => {
      const b = req.body || {};
      const jenis = cek.pilih(b.jenis, ['masuk', 'rusak', 'opname'], 'Jenis');
      const g = {
        jenis,
        jumlah: cek.angka(b.jumlah, 'Jumlah', { min: jenis === 'opname' ? 0 : 0.001 }),
        harga: jenis === 'masuk' ? cek.bulat(b.harga_beli, 'Harga beli') : null,
        alasan: cek.teks(b.alasan, 'Alasan', { maks: 200, kosong: jenis === 'masuk' }),
      };
      return db.transaksi((k) => gerakkan(k, req.admin.id, cek.uuid(req.params.id, 'Barang'), g));
    });
    app.get('/barang/:id/riwayat', async (req) => (await db.query(
      `SELECT g.id, g.jenis, g.jumlah, g.harga_beli, g.alasan, g.waktu, p.nama AS oleh, t.nomor
       FROM gerakan_stok g LEFT JOIN pengguna p ON p.id = g.pengguna_id LEFT JOIN transaksi t ON t.id = g.transaksi_id
       WHERE g.barang_id = $1 ORDER BY g.waktu DESC, g.id DESC LIMIT 200`, [cek.uuid(req.params.id, 'Barang')])).rows);

    // Laporan
    async function kirim(req, res, data, tabel, nama) {
      const format = req.query.format;
      if (!format) return data;
      cek.pilih(format, ['xlsx', 'pdf'], 'Format');
      const warung = (await db.query('SELECT nama_warung, alamat FROM pengaturan')).rows[0];
      const isi = tabel(data);
      const berkas = format === 'pdf' ? await kePdf(warung, isi) : await keXlsx(warung, isi);
      return res
        .header('content-disposition', `attachment; filename="${nama}.${format}"`)
        .type(format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .send(berkas);
    }
    const tgl = async (v) => (v ? cek.tanggal(v, 'Tanggal') : hariIni(db));
    app.get('/laporan/harian', async (req, res) => {
      const d = await laporanHarian(db, await tgl(req.query.tanggal));
      return kirim(req, res, d, tabelHarian, `laporan-harian-${d.tanggal}`);
    });
    app.get('/laporan/mingguan', async (req, res) => {
      const d = await laporanMingguan(db, await tgl(req.query.tanggal));
      return kirim(req, res, d, tabelMingguan, `laporan-mingguan-${d.mulai}`);
    });
    app.get('/laporan/stok', async (req, res) => {
      const d = await laporanStok(db, await tgl(req.query.dari), await tgl(req.query.sampai));
      return kirim(req, res, d, tabelStok, `laporan-stok-${d.dari}-${d.sampai}`);
    });

    // Transaksi dan shift
    app.get('/transaksi', async (req) => {
      const q = req.query;
      const nilai = [await tgl(q.dari), await tgl(q.sampai), q.status ? cek.pilih(q.status, ['tersimpan', 'lunas', 'batal'], 'Status') : null,
        cek.teks(q.cari, 'Pencarian', { maks: 50, kosong: true }).replace(/[\\%_]/g, '\\$&')];
      const { rows } = await db.query(
        `SELECT t.id, t.nomor, t.waktu, t.jenis, t.meja, t.status, t.total, t.cara_bayar, p.nama AS kasir
         FROM transaksi t JOIN pengguna p ON p.id = t.kasir_id
         WHERE t.hari_usaha BETWEEN $1 AND $2 AND ($3::text IS NULL OR t.status = $3)
           AND ($4 = '' OR t.nomor ILIKE '%' || $4 || '%' OR t.meja ILIKE '%' || $4 || '%'
             OR EXISTS (SELECT 1 FROM transaksi_item i WHERE i.transaksi_id = t.id AND i.nama ILIKE '%' || $4 || '%'))
         ORDER BY t.waktu DESC LIMIT 501`, nilai);
      return { terpotong: rows.length > 500, transaksi: rows.slice(0, 500) };
    });
    app.get('/transaksi/:id', async (req) => {
      const id = cek.uuid(req.params.id, 'Transaksi');
      const t = (await db.query(
        `SELECT t.*, p.nama AS kasir, o.nama AS batal_nama, d.nama AS perangkat FROM transaksi t
         JOIN pengguna p ON p.id = t.kasir_id JOIN perangkat d ON d.id = t.perangkat_id LEFT JOIN pengguna o ON o.id = t.batal_oleh WHERE t.id = $1`, [id])).rows[0];
      if (!t) throw new Galat(404, 'Transaksi tidak ditemukan.');
      t.item = (await db.query('SELECT nama, harga, jumlah, pilihan, catatan FROM transaksi_item WHERE transaksi_id = $1 ORDER BY urutan', [id])).rows;
      return t;
    });
    app.post('/transaksi/:id/batal', async (req) => {
      const d = { id: cek.uuid(req.params.id, 'Transaksi'), adminId: req.admin.id, alasan: cek.teks(req.body?.alasan, 'Alasan', { maks: 200 }), kembalikan: req.body?.kembalikan_stok === true };
      return { batal_pada: await db.transaksi((k) => batalkanTransaksi(k, d)) };
    });
    app.post('/shift/:id/tutup', async (req) => {
      const { rows } = await db.query(
        'UPDATE shift SET tutup = now(), uang_akhir = $2, catatan = $3, ditutup_oleh = $4 WHERE id = $1 AND tutup IS NULL RETURNING id',
        [cek.uuid(req.params.id, 'Shift'), cek.bulat(req.body?.uang_akhir, 'Uang di laci'), cek.teks(req.body?.catatan, 'Catatan', { maks: 300, kosong: true }), req.admin.id]);
      if (!rows[0]) throw new Galat(409, 'Shift ini sudah ditutup.');
      return { ok: true };
    });

    // Pengguna
    app.get('/pengguna', async () => (await db.query(
      'SELECT id, nama, username, peran, aktif, pin_hash IS NOT NULL AS ada_pin FROM pengguna ORDER BY aktif DESC, peran, nama')).rows);
    async function simpanPengguna(req, id) {
      const b = req.body || {};
      const nama = cek.teks(b.nama, 'Nama', { maks: 40 });
      const peran = cek.pilih(b.peran, ['kasir', 'admin'], 'Peran');
      const username = peran === 'admin' ? cek.teks(b.username, 'Nama pengguna', { maks: 50 }).toLowerCase() : null;
      const aktif = b.aktif !== false;
      const pin = b.pin ? await hashRahasia(cek.pin(b.pin)) : null;
      const sandi = b.sandi && peran === 'admin' ? await hashRahasia(cek.sandi(b.sandi)) : null;
      if (!id && (!pin || (peran === 'admin' && !sandi))) throw new Galat(400, peran === 'admin' ? 'Admin baru perlu kata sandi dan PIN.' : 'Kasir baru perlu PIN.');
      if (id === req.admin.id && (!aktif || peran !== 'admin')) throw new Galat(400, 'Anda tidak bisa menonaktifkan akun sendiri.');
      return db.transaksi(async (k) => {
        if (!id) {
          id = (await k.query('INSERT INTO pengguna (nama, username, peran, aktif, pin_hash, sandi_hash) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [nama, username, peran, aktif, pin, sandi])).rows[0].id;
        } else {
          const { rows } = await k.query(
            `UPDATE pengguna SET nama=$2, username=$3, peran=$4, aktif=$5, pin_hash=coalesce($6, pin_hash),
               pin_versi = pin_versi + CASE WHEN $6::text IS NULL THEN 0 ELSE 1 END,
               sandi_hash = CASE WHEN $4 = 'kasir' THEN NULL ELSE coalesce($7, sandi_hash) END
             WHERE id=$1 RETURNING peran, sandi_hash IS NOT NULL AS ada_sandi`, [id, nama, username, peran, aktif, pin, sandi]);
          if (!rows[0]) throw new Galat(404, 'Pengguna tidak ditemukan.');
          if (rows[0].peran === 'admin' && !rows[0].ada_sandi) throw new Galat(400, 'Admin perlu kata sandi untuk masuk ke portal.');
          // Ganti kata sandi mengeluarkan sesi lain milik akun itu.
          if (sandi || !aktif || peran === 'kasir') await k.query('DELETE FROM sesi WHERE pengguna_id = $1 AND token_hash <> $2', [id, sidik(req.cookies[KUKI])]);
        }
        await catatJejak(k, req.admin.id, 'simpan_pengguna', { id, nama, peran, aktif, pin_diganti: Boolean(pin), sandi_diganti: Boolean(sandi) });
        return { id };
      });
    }
    app.post('/pengguna', (req) => simpanPengguna(req));
    app.put('/pengguna/:id', (req) => simpanPengguna(req, cek.uuid(req.params.id, 'Pengguna')));

    // Perangkat
    app.get('/perangkat', async () => (await db.query('SELECT id, nama, kode, aktif, dibuat, terakhir FROM perangkat ORDER BY aktif DESC, dibuat DESC')).rows);
    app.post('/perangkat/kode', async (req) => {
      const nama = cek.teks(req.body?.nama, 'Nama perangkat', { maks: 40 });
      const kode = buatKode();
      await db.query('DELETE FROM kode_pasang WHERE kedaluwarsa < now()');
      const { rows } = await db.query("INSERT INTO kode_pasang (kode_hash, nama, kedaluwarsa) VALUES ($1, $2, now() + interval '15 minutes') RETURNING kedaluwarsa", [sidik(kode), nama]);
      return { kode: `${kode.slice(0, 4)}-${kode.slice(4)}`, kedaluwarsa: rows[0].kedaluwarsa };
    });
    app.post('/perangkat/:id/cabut', async (req) => {
      const { rows } = await db.query('UPDATE perangkat SET aktif = false WHERE id = $1 RETURNING nama', [cek.uuid(req.params.id, 'Perangkat')]);
      if (rows[0]) await catatJejak(db, req.admin.id, 'cabut_perangkat', { nama: rows[0].nama });
      return { ok: true };
    });

    // Pengaturan
    app.get('/pengaturan', async () => (await db.query('SELECT nama_warung, alamat, telepon, catatan_struk, jam_ganti_hari FROM pengaturan')).rows[0]);
    app.put('/pengaturan', async (req) => {
      const b = req.body || {};
      await db.query('UPDATE pengaturan SET nama_warung=$1, alamat=$2, telepon=$3, catatan_struk=$4, jam_ganti_hari=$5', [
        cek.teks(b.nama_warung, 'Nama warung', { maks: 60 }), cek.teks(b.alamat, 'Alamat', { kosong: true, maks: 150 }), cek.teks(b.telepon, 'Telepon', { kosong: true, maks: 30 }),
        cek.teks(b.catatan_struk, 'Catatan struk', { kosong: true, maks: 150 }), cek.bulat(b.jam_ganti_hari, 'Jam ganti hari', { maks: 12 })]);
      return { ok: true };
    });
  });
}
