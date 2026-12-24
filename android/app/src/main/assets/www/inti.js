// Aturan kasir, penyimpanan, dan sinkronisasi. Tidak menyentuh tampilan.
import { hariUsaha, uuid } from './alat.js';
import { pakaiPromo } from './promo.js';
import { simpanan } from './simpanan.js';

export const data = {
  perangkat: simpanan.baca('perangkat'),
  katalog: simpanan.baca('katalog'),
  printer: simpanan.baca('printer'),
  transaksi: new Map(simpanan.semua('tx:').map((t) => [t.id, t])),
  shift: new Map(simpanan.semua('shift:').map((s) => [s.id, s])),
  habis: simpanan.baca('habis') || {},
  draf: simpanan.baca('draf') || drafKosong(),
  online: false,
  dicabut: false,
  sinkronTerakhir: simpanan.baca('sinkron_terakhir'),
};
let selisihJam = simpanan.baca('selisih_jam') || 0;
let beritahu = () => {};
export const saatBerubah = (fn) => { beritahu = fn; };
export const kini = () => new Date(Date.now() + selisihJam);

// ---------- Server ----------
export class GalatServer extends Error {
  constructor(pesan, status) {
    super(pesan);
    this.status = status;
  }
}

/** Alamat http hanya boleh untuk jaringan lokal. Lewat internet harus https. */
export function rapikanAlamat(teks) {
  let s = teks.trim().replace(/\/+$/, '');
  const lokal = /^(https?:\/\/)?(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(s);
  if (!/^https?:\/\//i.test(s)) s = (lokal ? 'http://' : 'https://') + s;
  if (/^http:/i.test(s) && !lokal) throw new Error('Alamat di internet harus memakai https.');
  return new URL(s).origin;
}

async function panggil(server, jalur, { isi, token, batas = 20000 } = {}) {
  const kepala = {};
  if (token) kepala.authorization = `Bearer ${token}`;
  if (isi) kepala['content-type'] = 'application/json';
  let jam;
  const mulai = Date.now();
  try {
    const r = await Promise.race([
      fetch(`${server}/api/perangkat${jalur}`, { method: isi ? 'POST' : 'GET', headers: kepala, body: isi ? JSON.stringify(isi) : undefined }),
      new Promise((_, tolak) => { jam = setTimeout(() => tolak(new Error('batas waktu')), batas); }),
    ]);
    const j = await r.json();
    if (!r.ok) throw new GalatServer(j.pesan || 'Permintaan ditolak server.', r.status);
    if (j.waktu) {
      // Jam tablet sering meleset; waktu transaksi mengikuti jam server.
      const baru = new Date(j.waktu).getTime() - (mulai + Date.now()) / 2;
      if (Math.abs(baru - selisihJam) > 2000) {
        selisihJam = Math.round(baru);
        simpanan.tulis('selisih_jam', selisihJam);
      }
    }
    return j;
  } catch (e) {
    if (e instanceof GalatServer) throw e;
    throw new GalatServer('Server tidak bisa dihubungi. Periksa internet dan mini PC.', 0);
  } finally {
    clearTimeout(jam);
  }
}
const api = (jalur, isi) => panggil(data.perangkat.server, jalur, { isi, token: data.perangkat.token });

export async function pasang(alamat, kode) {
  const server = rapikanAlamat(alamat);
  const j = await panggil(server, '/pasang', { isi: { kode } });
  data.perangkat = Object.assign({ server, token: j.token }, j.perangkat);
  simpanan.tulis('perangkat', data.perangkat);
  data.dicabut = false;
  await ambilKatalog();
}

async function ambilKatalog() {
  const k = await api('/katalog');
  for (const m of k.menu) if (data.habis[m.id] !== undefined) m.tersedia = data.habis[m.id];
  data.katalog = k;
  simpanan.tulis('katalog', k);
}

// ---------- Login ----------
const heks = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
async function hashPin(pin, garam) {
  const e = new TextEncoder();
  const kunci = await crypto.subtle.importKey('raw', e.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return heks(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(garam), iterations: 200000 }, kunci, 256));
}

export async function masuk(pengguna, pin) {
  const kunci = `pin:${pengguna.id}`;
  try {
    const u = await api('/masuk', { pengguna_id: pengguna.id, pin });
    const garam = uuid();
    simpanan.tulis(kunci, { garam, hash: await hashPin(pin, garam), pin_versi: u.pin_versi, gagal: 0, tunggu: 0 });
    return u;
  } catch (e) {
    if (e.status !== 0 && e.status < 500) throw e;
  }
  const v = simpanan.baca(kunci);
  if (!v || v.pin_versi !== pengguna.pin_versi) throw new Error('Sedang offline. Akun ini harus masuk sekali saat online sebelum bisa dipakai offline.');
  if (v.tunggu > Date.now()) throw new Error(`Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((v.tunggu - Date.now()) / 60000)} menit.`);
  if ((await hashPin(pin, v.garam)) !== v.hash) {
    v.gagal++;
    if (v.gagal % 5 === 0) v.tunggu = Date.now() + 5 * 60000;
    simpanan.tulis(kunci, v);
    throw new Error('PIN salah.');
  }
  v.gagal = 0;
  simpanan.tulis(kunci, v);
  return pengguna;
}

// ---------- Shift ----------
export const shiftAktif = () => Array.from(data.shift.values()).find((s) => !s.tutup) || null;
function simpanShift(s) {
  simpanan.tulis(`shift:${s.id}`, s);
  data.shift.set(s.id, s);
}
export function bukaShift(kasir, modal) {
  const s = { id: uuid(), kasir_id: kasir.id, buka: kini().toISOString(), modal_awal: modal, kirim: false };
  simpanShift(s);
  sinkron();
  return s;
}
export function hitungShift(s) {
  const semua = Array.from(data.transaksi.values()).filter((t) => t.dibayar_pada);
  const milik = semua.filter((t) => t.shift_id === s.id && (t.status === 'lunas' || (s.tutup && t.batal_pada > s.tutup)));
  const jumlah = (daftar, cara) => daftar.filter((t) => t.cara_bayar === cara).reduce((n, t) => n + t.total, 0);
  const tunai = jumlah(milik, 'tunai');
  const kembali = jumlah(semua.filter((t) => t.status === 'batal' && t.batal_shift_id === s.id && t.shift_id !== s.id), 'tunai');
  return { jumlah: milik.length, tunai, qris: jumlah(milik, 'qris'), kembali, seharusnya: s.modal_awal + tunai - kembali };
}
export function tutupShift(s, uang, catatan) {
  simpanShift(Object.assign({}, s, { tutup: kini().toISOString(), uang_akhir: uang, catatan, kirim: false }));
  sinkron();
}

// ---------- Pesanan ----------
export function drafKosong() {
  return { tx_id: null, jenis: 'makan', meja: '', item: [] };
}
export function simpanDraf() {
  simpanan.tulis('draf', data.draf);
}
export const totalItem = (item) => item.reduce((n, i) => n + i.harga * i.jumlah, 0);
export function tambahItem(baru) {
  const sama = data.draf.item.find((i) => i.menu_id === baru.menu_id && i.harga === baru.harga && i.catatan === baru.catatan && i.pilihan.join('|') === baru.pilihan.join('|'));
  if (sama) sama.jumlah += baru.jumlah;
  else data.draf.item.push(baru);
  simpanDraf();
}

function nomorBaru() {
  const hari = hariUsaha(kini(), data.katalog.pengaturan.jam_ganti_hari);
  const lama = simpanan.baca('nomor');
  const n = lama && lama.hari === hari ? lama.n + 1 : 1;
  simpanan.tulis('nomor', { hari, n });
  return `${data.perangkat.kode}-${hari.slice(5, 7)}${hari.slice(8)}-${String(n).padStart(3, '0')}`;
}
function simpanTransaksi(t) {
  simpanan.tulis(`tx:${t.id}`, t);
  data.transaksi.set(t.id, t);
}

/** Server versi lama belum mengirim daftar promo. */
export const adaPromo = () => (data.katalog.promo || []).length > 0;
export const cekPromo = (kode, subtotal) => pakaiPromo(data.katalog.promo || [], kode, subtotal, kini(), data.katalog.pengaturan.jam_ganti_hari);

/** Menyimpan draf sebagai pesanan. bayar: null untuk disimpan dulu, atau { cara, uang, promo }. */
export function simpanPesanan(kasir, shift, bayar) {
  const d = data.draf;
  const lama = d.tx_id ? data.transaksi.get(d.tx_id) : null;
  const waktu = kini().toISOString();
  const t = {
    id: lama ? lama.id : uuid(), nomor: lama ? lama.nomor : nomorBaru(), versi: lama ? lama.versi + 1 : 1,
    kasir_id: kasir.id, shift_id: shift.id, jenis: d.jenis, meja: d.jenis === 'makan' ? d.meja : '',
    status: bayar ? 'lunas' : 'tersimpan', total: totalItem(d.item), item: d.item,
    waktu: lama ? lama.waktu : waktu, kirim: false,
  };
  if (bayar && bayar.promo) Object.assign(t, { promo: bayar.promo, total: t.total - bayar.promo.potongan });
  if (bayar) Object.assign(t, { cara_bayar: bayar.cara, uang_diterima: bayar.cara === 'tunai' ? bayar.uang : t.total, dibayar_pada: waktu });
  simpanTransaksi(t);
  data.draf = drafKosong();
  simpanDraf();
  sinkron();
  return t;
}
export function batalkanTersimpan(t, kasir, alasan) {
  simpanTransaksi(Object.assign({}, t, { versi: t.versi + 1, kasir_id: kasir.id, status: 'batal', batal_pada: kini().toISOString(), batal_alasan: alasan, kirim: false }));
  if (data.draf.tx_id === t.id) {
    data.draf = drafKosong();
    simpanDraf();
  }
  sinkron();
}
export async function batalkanLunas(t, { adminId, pin, alasan, kembalikan, shift }) {
  await sinkron();
  if (!data.transaksi.get(t.id).kirim) throw new Error('Transaksi belum terkirim ke server. Pembatalan memerlukan internet.');
  const h = await api('/batal', { transaksi_id: t.id, admin_id: adminId, pin, alasan, kembalikan_stok: kembalikan, shift_id: shift ? shift.id : null });
  simpanTransaksi(Object.assign({}, data.transaksi.get(t.id), { status: 'batal' }, h));
}
export function tandaiTersedia(menu, tersedia) {
  menu.tersedia = tersedia;
  data.habis[menu.id] = tersedia;
  simpanan.tulis('habis', data.habis);
  simpanan.tulis('katalog', data.katalog);
  sinkron();
}
export function pilihPrinter(p) {
  data.printer = p;
  simpanan.tulis('printer', p);
}

// ---------- Sinkronisasi ----------
export const belumTerkirim = () => Array.from(data.transaksi.values()).filter((t) => !t.kirim);
let berjalan = null;
let ulangi = false;

export function sinkron() {
  if (!data.perangkat || data.dicabut) return Promise.resolve();
  if (berjalan) {
    ulangi = true;
    return berjalan;
  }
  berjalan = (async () => {
    try {
      do {
        ulangi = false;
        await kirimSekali();
      } while (ulangi);
      await ambilKatalog();
      data.online = true;
      data.sinkronTerakhir = kini().toISOString();
      simpanan.tulis('sinkron_terakhir', data.sinkronTerakhir);
      bersihkan();
    } catch (e) {
      data.online = false;
      if (e.status === 401) data.dicabut = true;
    } finally {
      berjalan = null;
      beritahu();
    }
  })();
  return berjalan;
}

async function kirimSekali() {
  const tunda = belumTerkirim();
  // Yang pernah ditolak dikirim paling akhir, supaya tidak menahan transaksi lain.
  tunda.sort((a, b) => Boolean(a.tolak) - Boolean(b.tolak) || (a.waktu < b.waktu ? -1 : 1));
  const kirim = tunda.slice(0, 50);
  const menunggu = new Set(tunda.filter((t) => !t.tolak).slice(50).map((t) => t.shift_id));
  const shift = Array.from(data.shift.values()).filter((s) => !s.kirim).slice(0, 50)
    .map((s) => (menunggu.has(s.id) ? Object.assign({}, s, { tutup: null }) : s));
  const habis = Object.assign({}, data.habis);
  const aktif = shiftAktif();
  const h = await api('/sinkron', {
    shift, transaksi: kirim, menu_tersedia: Object.keys(habis).map((id) => ({ id, tersedia: habis[id] })), shift_aktif: aktif ? aktif.id : null,
  });

  for (const t of kirim) {
    const r = h.transaksi[t.id];
    const lokal = data.transaksi.get(t.id);
    if (!r || lokal.versi !== t.versi) continue;
    simpanTransaksi(Object.assign({}, lokal, r.ok ? { kirim: true, tolak: undefined } : { tolak: r.pesan }));
  }
  for (const s of shift) {
    const lokal = data.shift.get(s.id);
    if (h.shift[s.id] && h.shift[s.id].ok && (lokal.tutup || null) === (s.tutup || null)) simpanShift(Object.assign({}, lokal, { kirim: true }));
  }
  for (const id of Object.keys(habis)) if (data.habis[id] === habis[id]) delete data.habis[id];
  simpanan.tulis('habis', data.habis);
  for (const b of h.dibatalkan) {
    const t = data.transaksi.get(b.id);
    if (t && t.status !== 'batal') simpanTransaksi(Object.assign({}, t, b, { status: 'batal' }));
  }
  if (h.shift_aktif_ditutup && aktif) {
    simpanShift(Object.assign({}, data.shift.get(aktif.id), { tutup: kini().toISOString(), oleh_admin: true, kirim: true }));
  }
  if (tunda.filter((t) => !t.tolak).length > 50) ulangi = true;
}

/** Transaksi yang sudah di server cukup disimpan 14 hari di tablet. */
function bersihkan() {
  const batas = new Date(Date.now() + selisihJam - 14 * 86400000).toISOString();
  for (const t of data.transaksi.values()) {
    if (t.kirim && t.status !== 'tersimpan' && t.waktu < batas) {
      data.transaksi.delete(t.id);
      simpanan.hapus(`tx:${t.id}`);
    }
  }
  for (const s of data.shift.values()) {
    if (s.kirim && s.tutup && s.tutup < batas) {
      data.shift.delete(s.id);
      simpanan.hapus(`shift:${s.id}`);
    }
  }
}
