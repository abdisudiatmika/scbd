import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { hashRahasia } from '../src/alat.js';
import { buatAplikasi } from '../src/aplikasi.js';
import { buatDb } from '../src/db.js';

const URL_DB = process.env.UJI_DATABASE_URL;
if (!URL_DB || !new URL(URL_DB).pathname.includes('uji')) throw new Error('Isi UJI_DATABASE_URL dengan database khusus uji (namanya mengandung "uji").');

const db = buatDb(URL_DB);
let app, kuki, token, admin, kasir, menu, ayam;

const portal = async (method, url, payload, harap = 200) => {
  const r = await app.inject({ method, url: '/api/portal' + url, payload, headers: { cookie: kuki, 'x-portal': '1' } });
  assert.equal(r.statusCode, harap, r.body);
  return r.headers['content-type']?.includes('json') ? r.json() : r;
};
const tablet = async (method, url, payload, harap = 200, t = token) => {
  const r = await app.inject({ method, url: '/api/perangkat' + url, payload, headers: { authorization: `Bearer ${t}` } });
  assert.equal(r.statusCode, harap, r.body);
  return r.json();
};
const buatShift = (lain = {}) => ({ id: randomUUID(), kasir_id: kasir, buka: new Date().toISOString(), modal_awal: 100000, ...lain });
const buatTx = (shift, lain = {}) => ({
  id: randomUUID(), nomor: 'A-001', versi: 1, kasir_id: kasir, shift_id: shift.id, jenis: 'makan', meja: '4', status: 'lunas', cara_bayar: 'tunai',
  uang_diterima: 50000, waktu: new Date().toISOString(), dibayar_pada: new Date().toISOString(),
  item: [{ menu_id: menu, nama: 'Ayam Goreng', harga: 20000, jumlah: 2, pilihan: ['Dada'], catatan: '' }], ...lain,
});
const stok = async () => (await portal('GET', '/barang')).find((b) => b.id === ayam).stok;
const jeda = () => new Promise((r) => setTimeout(r, 15));

before(async () => {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await db.migrasi();
  await db.migrasi();
  admin = (await db.query("INSERT INTO pengguna (username, nama, peran, sandi_hash, pin_hash) VALUES ('bos', 'Bos', 'admin', $1, $2) RETURNING id",
    [await hashRahasia('sandi-panjang-1'), await hashRahasia('111111')])).rows[0].id;
  app = await buatAplikasi({ db, log: { level: "error" } });
  const r = await app.inject({ method: 'POST', url: '/api/portal/masuk', headers: { 'x-portal': '1' }, payload: { username: 'Bos', sandi: 'sandi-panjang-1' } });
  assert.equal(r.statusCode, 200, r.body);
  assert.match(r.headers['set-cookie'], /HttpOnly; Secure; SameSite=Strict/);
  kuki = r.headers['set-cookie'].split(';')[0];
  kasir = (await portal('POST', '/pengguna', { nama: 'Sari', peran: 'kasir', pin: '222222' })).id;
  ayam = (await portal('POST', '/barang', { nama: 'Ayam', satuan: 'potong', minimum: 5, stok_awal: 20 })).id;
  menu = (await portal('POST', '/menu', { nama: 'Ayam Goreng', harga: 20000, pilihan: [{ nama: 'Bagian', wajib: true, opsi: [{ nama: 'Dada', harga: 0 }] }], resep: [{ barang_id: ayam, jumlah: 1 }] })).id;
  const { kode } = await portal('POST', '/perangkat/kode', { nama: 'Tablet' });
  const p = await app.inject({ method: 'POST', url: '/api/perangkat/pasang', payload: { kode: kode.toLowerCase() } });
  token = p.json().token;
  const lagi = await app.inject({ method: 'POST', url: '/api/perangkat/pasang', payload: { kode } });
  assert.equal(lagi.statusCode, 400, 'kode hanya sekali pakai');
});
after(async () => {
  await app?.close();
  await db.tutup();
});

test('akses tanpa hak ditolak', async () => {
  assert.equal((await app.inject({ url: '/api/portal/menu' })).statusCode, 401);
  assert.equal((await app.inject({ method: 'POST', url: '/api/portal/kategori', payload: { nama: 'x' }, headers: { cookie: kuki } })).statusCode, 403);
  await tablet('GET', '/katalog', undefined, 401, 'salah');
  const lain = await app.inject({ url: '/api/perangkat/katalog', headers: { origin: 'https://jahat.example', authorization: `Bearer ${token}` } });
  assert.equal(lain.headers['access-control-allow-origin'], undefined);
});

test('kasir masuk dengan PIN, lalu terkunci setelah berkali-kali salah', async () => {
  assert.equal((await tablet('POST', '/masuk', { pengguna_id: kasir, pin: '222222' })).nama, 'Sari');
  const { id } = await portal('POST', '/pengguna', { nama: 'Tono', peran: 'kasir', pin: '333333' });
  for (let i = 0; i < 5; i++) await tablet('POST', '/masuk', { pengguna_id: id, pin: '000000' }, 403);
  await tablet('POST', '/masuk', { pengguna_id: id, pin: '333333' }, 429);
});

test('transaksi yang dikirim berulang dan bersamaan tercatat tepat satu kali', async () => {
  const awal = await stok();
  const s = buatShift();
  const t = buatTx(s);
  const kirim = () => tablet('POST', '/sinkron', { shift: [s], transaksi: [t] });
  const hasil = await Promise.all([kirim(), kirim(), kirim()]);
  await kirim();
  assert.ok(hasil.every((h) => h.transaksi[t.id].ok));
  assert.equal((await db.query('SELECT count(*) AS n FROM transaksi WHERE id = $1', [t.id])).rows[0].n, 1);
  assert.equal(await stok(), awal - 2);
});

test('pesanan tersimpan bisa diubah lalu dibayar, versi lama diabaikan', async () => {
  const awal = await stok();
  const s = buatShift();
  const simpan = buatTx(s, { status: 'tersimpan', cara_bayar: null, dibayar_pada: null });
  await tablet('POST', '/sinkron', { shift: [s], transaksi: [simpan] });
  assert.equal(await stok(), awal);
  const bayar = { ...simpan, versi: 3, status: 'lunas', cara_bayar: 'qris', dibayar_pada: new Date().toISOString(), item: [{ ...simpan.item[0], jumlah: 3 }] };
  await tablet('POST', '/sinkron', { transaksi: [bayar] });
  await tablet('POST', '/sinkron', { transaksi: [{ ...simpan, versi: 2 }] });
  const d = await portal('GET', `/transaksi/${simpan.id}`);
  assert.deepEqual([d.status, d.total, d.cara_bayar], ['lunas', 60000, 'qris']);
  assert.equal(await stok(), awal - 3);
});

test('satu data rusak tidak menahan data lain', async () => {
  const s = buatShift();
  const baik = buatTx(s);
  const rusak = buatTx(s, { uang_diterima: 1 });
  const yatim = buatTx({ id: randomUUID() });
  const h = await tablet('POST', '/sinkron', { shift: [s], transaksi: [rusak, yatim, baik] });
  assert.deepEqual([h.transaksi[rusak.id].ok, h.transaksi[yatim.id].ok, h.transaksi[baik.id].ok], [false, false, true]);
});

test('kas shift tetap benar saat ada pembatalan sebelum dan sesudah tutup', async () => {
  const s1 = buatShift();
  const [a, b, q] = [buatTx(s1), buatTx(s1), buatTx(s1, { cara_bayar: 'qris' })];
  await tablet('POST', '/sinkron', { shift: [s1], transaksi: [a, b, q] });
  const awal = await stok();
  const batal = { transaksi_id: a.id, admin_id: admin, alasan: 'Salah pesan', kembalikan_stok: true, shift_id: s1.id };
  await tablet('POST', '/batal', { ...batal, pin: '222222' }, 403);
  await tablet('POST', '/batal', { ...batal, admin_id: kasir, pin: '222222' }, 403);
  await tablet('POST', '/batal', { ...batal, pin: '111111' });
  await tablet('POST', '/batal', { ...batal, pin: '111111' }, 409);
  assert.equal(await stok(), awal + 2);
  await jeda();
  await tablet('POST', '/sinkron', { shift: [{ ...s1, tutup: new Date().toISOString(), uang_akhir: 139000 }] });
  const kas = async (id) => (await db.query('SELECT kas_seharusnya, selisih, qris FROM shift_kas WHERE id = $1', [id])).rows[0];
  assert.deepEqual(await kas(s1.id), { kas_seharusnya: 140000, selisih: -1000, qris: 40000 });

  // Pembatalan sesudah shift 1 tutup: uang keluar dari laci shift 2.
  await jeda();
  const s2 = buatShift();
  await tablet('POST', '/sinkron', { shift: [s2] });
  await tablet('POST', '/batal', { ...batal, transaksi_id: b.id, shift_id: s2.id, kembalikan_stok: false, pin: '111111' });
  assert.equal((await kas(s1.id)).kas_seharusnya, 140000);
  assert.equal((await kas(s2.id)).kas_seharusnya, 60000);
  assert.equal(await stok(), awal + 2);
});

test('stok akhir cocok dengan riwayatnya', async () => {
  await portal('POST', `/barang/${ayam}/gerakan`, { jenis: 'masuk', jumlah: 10, harga_beli: 90000 });
  await portal('POST', `/barang/${ayam}/gerakan`, { jenis: 'rusak', jumlah: 1.5, alasan: 'Basi' });
  await portal('POST', `/barang/${ayam}/gerakan`, { jenis: 'opname', jumlah: 4 }, 400);
  await portal('POST', `/barang/${ayam}/gerakan`, { jenis: 'opname', jumlah: 4, alasan: 'Hitung fisik' });
  const { rows } = await db.query('SELECT b.stok, (SELECT sum(jumlah) FROM gerakan_stok WHERE barang_id = b.id) AS jumlah FROM barang b WHERE id = $1', [ayam]);
  assert.deepEqual(rows[0], { stok: 4, jumlah: 4 });
  assert.ok((await portal('GET', '/beranda')).menipis.some((b) => b.id === ayam));
});

test('total laporan sama dengan jumlah transaksi', async () => {
  const h = await portal('GET', '/laporan/harian');
  const { rows } = await db.query("SELECT sum(i.harga * i.jumlah) AS total, count(DISTINCT t.id) AS n FROM transaksi t JOIN transaksi_item i ON i.transaksi_id = t.id WHERE t.status = 'lunas'");
  assert.deepEqual([h.omzet, h.jumlah], [rows[0].total, rows[0].n]);
  assert.equal(h.tunai + h.qris, h.omzet);
  assert.equal(h.terlaris.reduce((n, m) => n + m.omzet, 0), h.omzet);
  const m = await portal('GET', '/laporan/mingguan');
  assert.equal(m.omzet, h.omzet);
  assert.equal(new Date(m.mulai).getUTCDay(), 1);
  assert.equal(m.per_hari.length, 7);
  assert.equal(m.per_hari.reduce((n, x) => n + x.omzet, 0), m.omzet);
});

test('penjualan lewat tengah malam ikut hari usaha sebelumnya', async () => {
  const atur = await portal('GET', '/pengaturan');
  await portal('PUT', '/pengaturan', { ...atur, jam_ganti_hari: 3 });
  const hari = async (t) => (await db.query('SELECT hari_usaha($1) AS h', [t])).rows[0].h;
  assert.equal(await hari('2026-12-24T18:30:00Z'), '2026-12-24'); // 02.30 WITA tanggal 25
  assert.equal(await hari('2026-12-24T19:00:00Z'), '2026-12-25'); // 03.00 WITA
  await portal('PUT', '/pengaturan', atur);
});

test('promo mengurangi total, omzet, dan kas, tanpa menahan transaksi offline', async () => {
  const hemat = { kode: 'hemat10', jenis: 'persen', nilai: 10, maks_potongan: 5000, min_belanja: 30000, sampai: '2099-12-31' };
  const { id } = await portal('POST', '/promo', hemat);
  await portal('POST', '/promo', { ...hemat, kode: 'HEMAT10' }, 409);
  for (const salah of [{ nilai: 101 }, { nilai: 0 }, { kode: 'A B C' }, { mulai: '2100-01-01' }]) await portal('POST', '/promo', { ...hemat, kode: 'LAIN', ...salah }, 400);
  await portal('POST', '/promo', { kode: 'LAMA', jenis: 'rupiah', nilai: 1000, sampai: '2020-01-01' });
  assert.deepEqual((await tablet('GET', '/katalog')).promo, [{ id, kode: 'HEMAT10', jenis: 'persen', nilai: 10, maks_potongan: 5000, min_belanja: 30000, mulai: null, sampai: '2099-12-31' }]);

  const awal = await portal('GET', '/laporan/harian');
  const s = buatShift();
  const t = buatTx(s, { uang_diterima: 36000, promo: { id, kode: 'HEMAT10', potongan: 4000 } });
  const lebih = buatTx(s, { promo: { id, kode: 'HEMAT10', potongan: 40001 } });
  await portal('PUT', `/promo/${id}`, { ...hemat, aktif: false }); // dinonaktifkan saat tablet offline
  const h = await tablet('POST', '/sinkron', { shift: [s], transaksi: [t, lebih] });
  assert.deepEqual([h.transaksi[t.id].ok, h.transaksi[lebih.id].ok], [true, false]);
  assert.equal((await tablet('GET', '/katalog')).promo.length, 0);

  const d = await portal('GET', `/transaksi/${t.id}`);
  assert.deepEqual([d.total, d.potongan, d.promo_kode], [36000, 4000, 'HEMAT10']);
  const lap = await portal('GET', '/laporan/harian');
  assert.deepEqual([lap.omzet - awal.omzet, lap.potongan, lap.promo], [36000, 4000, [{ kode: 'HEMAT10', jumlah: 1, potongan: 4000, omzet: 36000 }]]);
  assert.equal(lap.terlaris.reduce((n, m) => n + m.omzet, 0), lap.omzet + lap.potongan);
  assert.equal((await db.query('SELECT kas_seharusnya AS k FROM shift_kas WHERE id = $1', [s.id])).rows[0].k, 136000);
  const p = (await portal('GET', '/promo')).find((x) => x.id === id);
  assert.deepEqual([p.status, p.dipakai, p.potongan], ['nonaktif', 1, 4000]);
});

test('laporan bisa diunduh sebagai PDF dan Excel', async () => {
  for (const jenis of ['harian', 'mingguan', 'stok']) {
    assert.equal((await portal('GET', `/laporan/${jenis}?format=pdf`)).rawPayload.subarray(0, 4).toString(), '%PDF');
    assert.equal((await portal('GET', `/laporan/${jenis}?format=xlsx`)).rawPayload.subarray(0, 2).toString(), 'PK');
  }
  await portal('GET', '/laporan/harian?tanggal=2026-02-31', undefined, 400);
});

test('perubahan harga tercatat dan tidak mengubah transaksi lama', async () => {
  const lama = await portal('GET', '/laporan/harian');
  const m = (await portal('GET', '/menu')).menu.find((x) => x.id === menu);
  await portal('PUT', `/menu/${menu}`, { ...m, harga: 25000 });
  assert.equal((await portal('GET', '/laporan/harian')).omzet, lama.omzet);
  assert.equal((await db.query("SELECT rincian->>'ke' AS ke FROM jejak WHERE aksi = 'ubah_harga'")).rows[0].ke, '25000');
});

test('admin terakhir tidak bisa mengunci dirinya, perangkat bisa dicabut', async () => {
  await portal('PUT', `/pengguna/${admin}`, { nama: 'Bos', username: 'bos', peran: 'admin', aktif: false }, 400);
  const [p] = await portal('GET', '/perangkat');
  await portal('POST', `/perangkat/${p.id}/cabut`, {});
  await tablet('GET', '/katalog', undefined, 401);
});
