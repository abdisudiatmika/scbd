import { h, jamWita, rp, tanggalWita } from './alat.js';
import { ikon, ikonKategori } from './ikon.js';
import * as inti from './inti.js';
import { keEscPos, susunStruk } from './struk.js';

const { data } = inti;
const akar = document.getElementById('layar');
const st = { kasir: null, tab: 'jual', kategori: '', cari: '', modeHabis: false, panelBuka: false, cara: 'tunai' };

// ---------- Alat tampilan ----------
function ganti(el, anak) {
  el.textContent = '';
  el.append(...anak);
}
let jamKabar;
function kabar(teks, buruk) {
  const el = document.getElementById('kabar');
  el.textContent = teks;
  el.className = 'tampil' + (buruk ? ' buruk' : '');
  clearTimeout(jamKabar);
  jamKabar = setTimeout(() => { el.className = ''; }, buruk ? 6000 : 2600);
}
const tombol = (teks, onclick, kelas, lain) => h('button', Object.assign({ type: 'button', class: 'tb ' + (kelas || ''), onclick }, lain), teks);

function dialog(judul, isi, opsi) {
  const o = opsi || {};
  const el = h('dialog', { class: 'dlg ' + (o.kelas || ''), 'aria-label': judul },
    h('header', null, h('h2', null, judul), !o.wajib && tombol('Tutup', () => el.close(), 'polos')), h('div', { class: 'isi' }, isi));
  el.addEventListener('close', () => { el.remove(); if (o.tutup) o.tutup(); });
  if (o.wajib) el.addEventListener('cancel', (e) => e.preventDefault());
  else el.addEventListener('click', (e) => { if (e.target === el) el.close(); });
  document.body.append(el);
  el.showModal();
  return el;
}

/** Tombol yang menjalankan pekerjaan dan menampilkan galatnya tepat di bawahnya. */
function aksi(teks, kerja, kelas) {
  const galat = h('p', { class: 'galat', role: 'alert' });
  const tb = tombol(teks, async () => {
    if (tb.disabled) return;
    tb.disabled = true;
    galat.textContent = '';
    try {
      await kerja();
    } catch (e) {
      galat.textContent = e.message;
    }
    tb.disabled = false;
  }, 'utama ' + (kelas || ''));
  return h('div', { class: 'aksi' }, tb, galat);
}

function papan(maks, ubah, opsi) {
  const o = opsi || {};
  let nilai = '';
  const setel = (v) => { nilai = v; ubah(v); };
  const el = h('div', { class: 'papan' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', o.pin ? '' : '000', '0', 'Hapus'].map((k) => (k
    ? tombol(k, () => {
      if (k === 'Hapus') setel(nilai.slice(0, -1));
      else if (nilai.length + k.length <= maks) setel(o.pin ? nilai + k : String(Number(nilai + k) || ''));
    }, k === 'Hapus' ? 'kecil' : '')
    : h('span'))));
  return { el, setel };
}

function isianPin(selesai) {
  const titik = h('div', { class: 'titik', 'aria-label': 'PIN' });
  const p = papan(6, (v) => {
    ganti(titik, Array.from({ length: 6 }, (_, i) => h('i', { class: i < v.length ? 'isi' : '' })));
    if (v.length === 6) selesai(v);
  }, { pin: true });
  p.setel('');
  return { el: h('div', { class: 'pin' }, titik, p.el), ulang: () => p.setel('') };
}

function isianUang(awal, ubah) {
  const angka = h('output', { class: 'uang' });
  const p = papan(9, (v) => { angka.textContent = rp(Number(v)); ubah(Number(v)); });
  p.setel(awal ? String(awal) : '');
  return { el: h('div', { class: 'isian-uang' }, angka, p.el), setel: (n) => p.setel(String(n)) };
}

// ---------- Cetak ----------
const cetakan = new Map();
let nomorCetak = 0;
window.hasilCetak = (id, ok, pesan) => {
  const c = cetakan.get(id);
  cetakan.delete(id);
  if (c) (ok ? c.ya() : c.tidak(new Error(pesan)));
};
function kirimKePrinter(base64) {
  if (!window.Android) return Promise.reject(new Error('Cetak struk hanya tersedia di aplikasi Android.'));
  if (!data.printer) return Promise.reject(new Error('Printer belum dipilih. Buka menu Lainnya, lalu Printer.'));
  return new Promise((ya, tidak) => {
    const id = ++nomorCetak;
    cetakan.set(id, { ya, tidak });
    window.Android.cetak(id, data.printer.alamat, base64);
  });
}
const namaPengguna = (id) => (data.katalog.pengguna.find((u) => u.id === id) || { nama: '-' }).nama;
const strukDari = (t, ulang) => susunStruk(t, data.katalog.pengaturan, namaPengguna(t.kasir_id), ulang);
const cetakStruk = (t, ulang) => kirimKePrinter(keEscPos(strukDari(t, ulang)));
const pratinjau = (t) => h('div', { class: 'struk' }, strukDari(t).map((b) => h('div', { class: (b.tengah ? 'tengah ' : '') + (b.gaya || '') }, b.teks || '\u00a0')));

// ---------- Pemasangan dan login ----------
function layarPasang() {
  const alamat = h('input', { id: 'alamat', value: data.perangkat ? data.perangkat.server : 'https://scbd.sadadewa.com', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', inputmode: 'url' });
  const kode = h('input', { id: 'kode', class: 'kode', placeholder: 'ABCD-1234', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', maxlength: 12 });
  const belum = inti.belumTerkirim().length;
  return h('main', { class: 'depan' }, h('section', { class: 'kartu-depan' },
    h('h1', null, 'Sambungkan tablet'),
    data.dicabut && h('p', { class: 'peringatan' }, `Akses tablet ini sudah dicabut dari portal admin.${belum ? ` ${belum} transaksi masih tersimpan di sini dan akan terkirim setelah tablet disambungkan lagi.` : ''}`),
    h('p', null, 'Di portal admin, buka Perangkat, lalu pilih Tambah perangkat untuk mendapatkan kode.'),
    h('label', { for: 'alamat' }, 'Alamat server'), alamat, h('label', { for: 'kode' }, 'Kode pemasangan'), kode,
    aksi('Sambungkan', async () => {
      await inti.pasang(alamat.value, kode.value);
      inti.sinkron();
      gambar();
    }), data.dicabut && data.katalog && tombol('Lanjut offline', () => { st.lewatiCabut = true; gambar(); }, 'polos')));
}

function layarMasuk() {
  const orang = data.katalog.pengguna;
  const pilih = (u) => {
    const galat = h('p', { class: 'galat', role: 'alert' });
    let sibuk = false;
    const pin = isianPin(async (v) => {
      if (sibuk) return;
      sibuk = true;
      galat.textContent = 'Memeriksa...';
      try {
        st.kasir = await inti.masuk(u, v);
        st.tab = 'jual';
        d.close();
        gambar();
      } catch (e) {
        galat.textContent = e.message;
        pin.ulang();
      }
      sibuk = false;
    });
    const d = dialog(`PIN ${u.nama}`, [pin.el, galat], { kelas: 'sempit' });
  };
  return h('main', { class: 'depan' }, h('section', { class: 'kartu-depan' },
    h('h1', null, data.katalog.pengaturan.nama_warung), h('p', null, 'Siapa yang bertugas?'),
    orang.length ? h('div', { class: 'orang' }, orang.map((u) => tombol([h('b', null, u.nama), h('small', null, u.peran === 'admin' ? 'Admin' : 'Kasir')], () => pilih(u))))
      : h('p', { class: 'peringatan' }, 'Belum ada akun dengan PIN. Tambahkan kasir di portal admin.'),
    h('div', { class: 'kaki-depan' }, tandaJaringan(), tombol('Muat ulang', async () => { await inti.sinkron(); gambar(); }, 'polos'))));
}

function tandaJaringan() {
  const n = inti.belumTerkirim().length;
  const tolak = inti.belumTerkirim().filter((t) => t.tolak).length;
  const teks = tolak ? `${tolak} transaksi ditolak` : n ? `${n} belum terkirim` : data.online ? 'Tersambung' : 'Offline';
  return h('span', { class: 'jaringan ' + (tolak ? 'buruk' : data.online && !n ? 'baik' : 'tunggu') }, teks);
}

function layarBukaShift() {
  const terbuka = inti.shiftAktif();
  if (terbuka) {
    return h('main', { class: 'depan' }, h('section', { class: 'kartu-depan' }, h('h1', null, 'Shift lain masih terbuka'),
      h('p', null, `Shift ${namaPengguna(terbuka.kasir_id)} dibuka pukul ${jamWita(terbuka.buka)} dan belum ditutup. Minta ${namaPengguna(terbuka.kasir_id)} atau admin menutupnya dulu.`),
      tombol('Kembali', keluar, 'utama')));
  }
  let modal = 0;
  const uang = isianUang(0, (v) => { modal = v; });
  return h('main', { class: 'depan' }, h('section', { class: 'kartu-depan' }, h('h1', null, `Halo, ${st.kasir.nama}`),
    h('p', null, 'Hitung uang di laci, lalu masukkan sebagai modal awal.'), uang.el,
    aksi('Buka shift', async () => { inti.bukaShift(st.kasir, modal); gambar(); }), tombol('Ganti akun', keluar, 'polos')));
}
function keluar() {
  st.kasir = null;
  st.modeHabis = false;
  gambar();
}

// ---------- Jual ----------
const kategoriMenu = (m) => (data.katalog.kategori.find((x) => x.id === m.kategori_id) || {}).nama;
const tersimpan = () => Array.from(data.transaksi.values()).filter((t) => t.status === 'tersimpan').sort((a, b) => (a.waktu < b.waktu ? -1 : 1));

/** Foto menu, dengan ikon di belakangnya kalau foto tidak ada atau belum terunduh. */
function fotoMenu(m) {
  return h('span', { class: 'foto' }, ikonKategori(m && kategoriMenu(m)),
    m && m.ada_foto && h('img', { src: `${data.perangkat.server}/api/foto/${m.id}?v=${m.foto_versi}`, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }));
}

function kartuMenu(m) {
  const item = data.draf.item.filter((i) => i.menu_id === m.id);
  const n = item.reduce((x, i) => x + i.jumlah, 0);
  const geser = (d) => () => {
    item[0].jumlah += d;
    if (!item[0].jumlah) data.draf.item.splice(data.draf.item.indexOf(item[0]), 1);
    inti.simpanDraf();
    gambar();
  };
  const mati = !m.tersedia && !st.modeHabis;
  let kaki;
  if (st.modeHabis) kaki = tombol(m.tersedia ? 'Tandai habis' : 'Tersedia lagi', () => ketukMenu(m), m.tersedia ? 'lembut bahaya' : 'lembut');
  else if (mati) kaki = tombol('Habis', null, 'lembut', { disabled: true });
  else if (n && item.length === 1 && !m.pilihan.length) {
    kaki = h('div', { class: 'langkah' }, tombol('\u2212', geser(-1), '', { 'aria-label': `Kurangi ${m.nama}` }), h('output', null, n), tombol('+', geser(1), '', { 'aria-label': `Tambah ${m.nama}` }));
  } else kaki = tombol(n ? 'Tambah lagi' : 'Tambah', () => ketukMenu(m), 'lembut');
  return h('article', { class: `menu${m.tersedia ? '' : ' habis'}${n ? ' dipilih' : ''}` },
    h('button', { type: 'button', class: 'muka', disabled: mati, onclick: () => ketukMenu(m) }, fotoMenu(m), h('span', { class: 'nama' }, m.nama), h('span', { class: 'harga' }, rp(m.harga))),
    n > 0 && h('span', { class: 'lencana' }, n), kaki);
}

function layarJual() {
  const k = data.katalog;
  const cari = st.cari.toLowerCase();
  const jumlahKategori = (id) => k.menu.filter((m) => !id || m.kategori_id === id).length;
  const daftar = k.menu.filter((m) => (cari ? m.nama.toLowerCase().includes(cari) : !st.kategori || m.kategori_id === st.kategori));
  const belum = tersimpan();
  const kisi = h('div', { class: 'kisi', 'data-gulir': 'kisi' }, daftar.map(kartuMenu),
    !daftar.length && h('p', { class: 'kosong' }, k.menu.length ? 'Tidak ada menu yang cocok.' : 'Belum ada menu. Tambahkan di portal admin.'));

  return h('div', { class: 'jual' + (st.panelBuka ? ' panel-buka' : '') },
    h('section', { class: 'pilih' },
      h('div', { class: 'atas' },
        h('div', { class: 'cari' }, ikon('cari'), h('input', { type: 'search', placeholder: 'Cari menu', 'aria-label': 'Cari menu', value: st.cari, 'data-fokus': 'cari', oninput: (e) => { st.cari = e.target.value; gambar(); } })),
        tombol(st.modeHabis ? 'Selesai' : 'Menu habis', () => { st.modeHabis = !st.modeHabis; gambar(); }, st.modeHabis ? 'utama' : '')),
      st.modeHabis ? h('p', { class: 'petunjuk' }, 'Ketuk menu untuk menandainya habis atau tersedia lagi.')
        : h('nav', { class: 'kategori', 'aria-label': 'Kategori', 'data-gulir': 'kategori' }, [{ id: '', nama: 'Semua' }].concat(k.kategori.filter((x) => jumlahKategori(x.id)))
          .map((x) => tombol([x.id ? ikonKategori(x.nama) : ikon('menu'), h('b', null, x.nama), h('small', null, `${jumlahKategori(x.id)} menu`)], () => { st.kategori = x.id; st.cari = ''; gambar(); }, '', { 'aria-pressed': String(!cari && st.kategori === x.id) }))),
      kisi,
      belum.length > 0 && h('div', { class: 'antre', 'aria-label': 'Pesanan belum bayar', 'data-gulir': 'antre' }, belum.map((t) => h('button', { type: 'button', onclick: () => bukaTersimpan(t, false) },
        h('span', { class: 'bulat' }, t.jenis === 'bungkus' ? 'B' : (t.meja || 'M').slice(0, 3)), h('span', null, h('b', null, kepalaTx(t)), h('small', null, `${t.item.reduce((n, i) => n + i.jumlah, 0)} item, ${rp(t.total)}`)))))),
    panelPesanan(),
    h('button', { type: 'button', class: 'bilah', onclick: () => { st.panelBuka = true; gambar(); } }, h('span', null, `${data.draf.item.reduce((n, i) => n + i.jumlah, 0)} item`), h('b', null, rp(inti.totalItem(data.draf.item))), h('span', null, 'Lihat pesanan')));
}

function ketukMenu(m) {
  if (st.modeHabis) {
    inti.tandaiTersedia(m, !m.tersedia);
    gambar();
  } else if (m.pilihan.length) pilihOpsi(m);
  else {
    inti.tambahItem({ menu_id: m.id, nama: m.nama, harga: m.harga, jumlah: 1, pilihan: [], catatan: '' });
    gambar();
  }
}

function pengaturJumlah(awal, min, ubah) {
  let n = awal;
  const angka = h('output', null, n);
  const geser = (d) => () => { n = Math.min(999, Math.max(min, n + d)); angka.textContent = n; ubah(n); };
  return h('div', { class: 'jumlah' }, tombol('\u2212', geser(-1), '', { 'aria-label': 'Kurangi' }), angka, tombol('+', geser(1), '', { 'aria-label': 'Tambah' }));
}

function pilihOpsi(m) {
  const terpilih = m.pilihan.map(() => null);
  let jumlah = 1;
  const catatan = h('input', { placeholder: 'Catatan, misalnya sambal dipisah', maxlength: 200, 'aria-label': 'Catatan' });
  const harga = () => m.harga + m.pilihan.reduce((n, g, i) => n + (terpilih[i] === null ? 0 : g.opsi[terpilih[i]].harga), 0);
  const tb = tombol('', () => {
    inti.tambahItem({
      menu_id: m.id, nama: m.nama, harga: harga(), jumlah, catatan: catatan.value.trim(),
      pilihan: m.pilihan.map((g, i) => (terpilih[i] === null ? null : g.opsi[terpilih[i]].nama)).filter(Boolean),
    });
    d.close();
    gambar();
  }, 'utama besar');
  const segarkan = () => {
    const kurang = m.pilihan.find((g, i) => g.wajib && terpilih[i] === null);
    tb.disabled = Boolean(kurang);
    tb.textContent = kurang ? `Pilih ${kurang.nama.toLowerCase()} dulu` : `Tambah ${rp(harga() * jumlah)}`;
  };
  const grup = m.pilihan.map((g, i) => {
    const tbs = g.opsi.map((o, j) => tombol([o.nama, o.harga > 0 && h('small', null, ` +${rp(o.harga)}`)], () => {
      terpilih[i] = terpilih[i] === j && !g.wajib ? null : j;
      tbs.forEach((x, n) => x.setAttribute('aria-pressed', String(terpilih[i] === n)));
      segarkan();
    }, '', { 'aria-pressed': 'false' }));
    return h('fieldset', null, h('legend', null, g.nama + (g.wajib ? '' : ' (boleh dilewati)')), h('div', { class: 'opsi' }, tbs));
  });
  segarkan();
  const d = dialog(m.nama, [grup, catatan, h('div', { class: 'baris-tambah' }, pengaturJumlah(1, 1, (n) => { jumlah = n; segarkan(); }), tb)]);
}

function ubahItem(i) {
  const catatan = h('input', { value: i.catatan, placeholder: 'Catatan', maxlength: 200, 'aria-label': 'Catatan' });
  let jumlah = i.jumlah;
  const selesai = (hapus) => {
    if (hapus) data.draf.item.splice(data.draf.item.indexOf(i), 1);
    else Object.assign(i, { jumlah, catatan: catatan.value.trim() });
    inti.simpanDraf();
    d.close();
    gambar();
  };
  const d = dialog(i.nama, [i.pilihan.length > 0 && h('p', null, i.pilihan.join(', ')), catatan,
    h('div', { class: 'baris-tambah' }, pengaturJumlah(i.jumlah, 1, (n) => { jumlah = n; }), tombol('Simpan', () => selesai(false), 'utama besar')),
    tombol('Hapus dari pesanan', () => selesai(true), 'bahaya')]);
}

function panelPesanan() {
  const d = data.draf;
  const total = inti.totalItem(d.item);
  const lama = d.tx_id && data.transaksi.get(d.tx_id);
  const jenis = (v, teks) => tombol(teks, () => { d.jenis = v; inti.simpanDraf(); gambar(); }, '', { 'aria-pressed': String(d.jenis === v) });
  const cara = (v, teks) => h('button', { type: 'button', 'aria-pressed': String(st.cara === v), onclick: () => { st.cara = v; gambar(); } }, h('span', null, ikon(v)), teks);
  return h('section', { class: 'pesanan', 'aria-label': 'Pesanan' },
    h('header', null, h('div', null, h('h2', null, lama ? kepalaTx({ jenis: d.jenis, meja: d.meja }) : 'Pesanan baru'), h('small', null, lama ? lama.nomor : `Kasir ${st.kasir.nama}`)),
      tombol('Kembali', () => { st.panelBuka = false; gambar(); }, 'polos tutup-panel'),
      d.item.length > 0 && tombol(lama ? 'Lepas' : 'Kosongkan', () => {
        const buang = () => { data.draf = inti.drafKosong(); inti.simpanDraf(); gambar(); };
        if (lama) return buang();
        const x = dialog('Kosongkan pesanan?', [h('p', null, 'Semua item di pesanan ini akan dihapus.'), tombol('Kosongkan', () => { x.close(); buang(); }, 'bahaya')], { kelas: 'sempit' });
        return x;
      }, 'polos')),
    h('div', { class: 'jenis' }, h('div', { class: 'ruas' }, jenis('makan', 'Makan di tempat'), jenis('bungkus', 'Bungkus')),
      d.jenis === 'makan' && h('input', { value: d.meja, placeholder: 'Nomor meja', 'aria-label': 'Nomor meja', maxlength: 20, 'data-fokus': 'meja', oninput: (e) => { d.meja = e.target.value.trim(); inti.simpanDraf(); } })),
    h('ul', { 'data-gulir': 'item' }, d.item.map((i) => h('li', null, h('button', { type: 'button', onclick: () => ubahItem(i) },
      fotoMenu(data.katalog.menu.find((m) => m.id === i.menu_id)),
      h('span', { class: 'isi-item' }, h('b', null, i.nama), i.pilihan.length > 0 && h('small', null, i.pilihan.join(', ')), i.catatan && h('small', { class: 'catatan' }, i.catatan),
        h('span', { class: 'hitung' }, h('span', null, h('em', null, rp(i.harga)), ` x${i.jumlah}`), h('b', { class: 'harga' }, rp(i.harga * i.jumlah))))))),
      !d.item.length && h('li', { class: 'kosong' }, 'Ketuk menu untuk mulai mencatat pesanan.')),
    h('footer', null, h('div', { class: 'total' }, h('span', null, 'Total'), h('b', null, rp(total))),
      h('div', { class: 'cara' }, cara('tunai', 'Tunai'), cara('qris', 'QRIS')),
      h('div', { class: 'dua' },
        tombol('Bayar nanti', () => coba(() => {
          const t = inti.simpanPesanan(st.kasir, inti.shiftAktif(), null);
          st.panelBuka = false;
          kabar(`${t.nomor} disimpan sebagai belum bayar.`);
        }), 'besar', { disabled: !d.item.length }),
        tombol('Bayar', bayar, 'utama besar', { disabled: !d.item.length }))));
}
function coba(fn) {
  try {
    fn();
  } catch (e) {
    kabar(e.message, true);
  }
  gambar();
}

function uangCepat(total) {
  const hasil = new Set([total]);
  for (const p of [5000, 10000, 20000, 50000, 100000]) hasil.add(Math.ceil(total / p) * p);
  return Array.from(hasil).sort((a, b) => a - b).slice(0, 5);
}

function bayar() {
  const subtotal = inti.totalItem(data.draf.item);
  let total = subtotal;
  let promo = null;
  let cara = st.cara;
  st.cara = 'tunai';
  let uang = 0;
  const kembali = h('p', { class: 'kembali' });
  const tb = tombol('', () => {
    if (tb.disabled) return;
    tb.disabled = true;
    try {
      const t = inti.simpanPesanan(st.kasir, inti.shiftAktif(), { cara, uang, promo });
      st.panelBuka = false;
      d.close();
      gambar();
      selesaiBayar(t);
    } catch (e) {
      kabar(e.message, true);
      tb.disabled = false;
    }
  }, 'utama besar');
  const segarkan = () => {
    const kurang = cara === 'tunai' && uang < total;
    kembali.textContent = kurang ? (uang ? `Kurang ${rp(total - uang)}` : 'Masukkan uang yang diterima') : `Kembalian ${rp(uang - total)}`;
    kembali.className = 'kembali' + (kurang ? '' : ' cukup');
    tb.disabled = kurang;
    tb.textContent = cara === 'tunai' ? 'Selesaikan pembayaran' : 'Uang sudah masuk, tandai lunas';
  };
  const isian = isianUang(0, (v) => { uang = v; segarkan(); });
  const cepat = h('div', { class: 'cepat' });
  const qris = h('div', { class: 'qris', hidden: true }, h('p', null, 'Minta pelanggan memindai QRIS warung, lalu periksa uang masuk di aplikasi bank atau dompet digital Anda.'));
  const tab = (v, teks) => tombol(teks, () => {
    cara = v;
    [cepat, isian.el, kembali].forEach((x) => { x.hidden = v !== 'tunai'; });
    qris.hidden = v !== 'qris';
    tabs.forEach((x, n) => x.setAttribute('aria-pressed', String((n === 0) === (v === 'tunai'))));
    segarkan();
  }, '', { 'aria-pressed': String(v === 'tunai') });
  const tabs = [tab('tunai', 'Tunai'), tab('qris', 'QRIS')];
  const kotakPromo = h('div', { class: 'promo' });
  const setelPromo = (p) => {
    promo = p;
    total = subtotal - (p ? p.potongan : 0);
    ganti(cepat, uangCepat(total).map((n) => tombol(n === total ? 'Uang pas' : rp(n), () => isian.setel(n))));
    ganti(kotakPromo, [p ? promoTerpakai(p, subtotal, () => setelPromo(null)) : isianPromo(subtotal, setelPromo)]);
    if (d) d.querySelector('h2').textContent = `Bayar ${rp(total)}`;
    segarkan();
  };
  let d = null;
  setelPromo(null);
  kotakPromo.hidden = !inti.adaPromo();
  tabs[cara === 'qris' ? 1 : 0].click();
  d = dialog(`Bayar ${rp(total)}`, h('div', { class: 'bayar' }, h('div', null, kotakPromo, h('div', { class: 'opsi rata' }, tabs), cepat, qris, kembali, tb), isian.el), { kelas: 'luas' });
}

function isianPromo(subtotal, pakai) {
  const galat = h('p', { class: 'galat', role: 'alert' });
  const coba = () => {
    try {
      const p = inti.cekPromo(kode.value, subtotal);
      kode.blur(); // Menutup papan ketik tablet.
      pakai(p);
    } catch (e) {
      galat.textContent = e.message;
    }
  };
  const kode = h('input', { placeholder: 'Kode promo', 'aria-label': 'Kode promo', maxlength: 20, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done',
    oninput: () => { galat.textContent = ''; }, onkeydown: (e) => { if (e.key === 'Enter') coba(); } });
  return h('div', null, h('div', { class: 'baris-promo' }, kode, tombol('Pakai', coba)), galat);
}
const promoTerpakai = (p, subtotal, lepas) => h('div', { class: 'baris-promo terpakai' },
  h('span', null, h('b', null, `${p.kode}: hemat ${rp(p.potongan)}`), h('small', null, `Subtotal ${rp(subtotal)}`)), tombol('Lepas', lepas, 'polos'));

function selesaiBayar(t) {
  const status = h('p', { class: 'status-cetak' });
  const cetak = async (ulang) => {
    status.className = 'status-cetak';
    status.textContent = 'Mencetak struk...';
    try {
      await cetakStruk(t, ulang);
      status.textContent = 'Struk tercetak.';
    } catch (e) {
      status.className = 'status-cetak galat';
      status.textContent = `${e.message} Pembayaran tetap tersimpan.`;
    }
  };
  const d = dialog('Pembayaran tersimpan', [
    h('div', { class: 'hasil' }, h('p', null, t.cara_bayar === 'tunai' ? 'Kembalian' : 'Dibayar dengan QRIS'), h('strong', null, rp(t.cara_bayar === 'tunai' ? t.uang_diterima - t.total : t.total)), h('small', null, t.promo ? `${t.nomor}, promo ${t.promo.kode} ${rp(-t.promo.potongan)}` : t.nomor)),
    status, h('div', { class: 'dua' }, tombol('Cetak lagi', () => cetak(true), 'besar'), tombol('Pesanan baru', () => d.close(), 'utama besar'))], { kelas: 'sempit' });
  cetak(false);
}

// ---------- Belum bayar dan riwayat ----------
const kepalaTx = (t) => `${t.jenis === 'makan' ? (t.meja ? `Meja ${t.meja}` : 'Makan di tempat') : 'Bungkus'}`;
function layarTersimpan() {
  const daftar = tersimpan();
  return h('section', { class: 'halaman', 'data-gulir': 'hal' }, h('h1', null, 'Belum bayar'),
    !daftar.length && h('p', { class: 'kosong' }, 'Tidak ada pesanan yang menunggu pembayaran.'),
    h('div', { class: 'kartu-kisi' }, daftar.map((t) => h('article', { class: 'kartu' },
      h('header', null, h('h2', null, kepalaTx(t)), h('span', null, `${t.nomor}, ${jamWita(t.waktu)}`)),
      h('ul', null, t.item.map((i) => h('li', null, `${i.jumlah} ${i.nama}${i.pilihan.length ? ` (${i.pilihan.join(', ')})` : ''}`))),
      h('b', { class: 'jumlah-total' }, rp(t.total)),
      h('div', { class: 'dua' }, tombol('Ubah', () => bukaTersimpan(t, false)), tombol('Bayar', () => bukaTersimpan(t, true), 'utama')),
      tombol('Batalkan pesanan', () => batalTersimpan(t), 'polos bahaya')))));
}
function bukaTersimpan(t, langsungBayar) {
  if (data.draf.item.length && data.draf.tx_id !== t.id) return kabar('Simpan atau kosongkan dulu pesanan yang sedang dibuat.', true);
  if (data.draf.tx_id !== t.id) data.draf = { tx_id: t.id, jenis: t.jenis, meja: t.meja, item: JSON.parse(JSON.stringify(t.item)) };
  inti.simpanDraf();
  st.tab = 'jual';
  st.panelBuka = true;
  gambar();
  if (langsungBayar) bayar();
}
function batalTersimpan(t) {
  const alasan = h('input', { placeholder: 'Misalnya pelanggan pergi', maxlength: 200, id: 'alasan' });
  const d = dialog(`Batalkan ${t.nomor}?`, [h('label', { for: 'alasan' }, 'Alasan'), alasan, aksi('Batalkan pesanan', async () => {
    if (!alasan.value.trim()) throw new Error('Alasan wajib diisi.');
    inti.batalkanTersimpan(t, st.kasir, alasan.value.trim());
    d.close();
    gambar();
  }, 'bahaya')]);
}

function layarRiwayat() {
  const aktif = inti.shiftAktif();
  // Kasir melihat shift sendiri; admin melihat semua yang masih ada di tablet.
  const daftar = Array.from(data.transaksi.values()).filter((t) => t.status !== 'tersimpan' && (st.kasir.peran === 'admin' || (aktif && t.shift_id === aktif.id)))
    .sort((a, b) => (a.waktu < b.waktu ? 1 : -1)).slice(0, 300);
  return h('section', { class: 'halaman', 'data-gulir': 'hal' }, h('h1', null, 'Riwayat'),
    !daftar.length && h('p', { class: 'kosong' }, 'Belum ada transaksi di shift ini.'),
    h('ul', { class: 'daftar' }, daftar.map((t) => h('li', null, h('button', { type: 'button', onclick: () => rincian(t.id) },
      h('span', { class: 'utama-baris' }, h('b', null, t.nomor), h('small', null, `${tanggalWita(t.waktu)} ${jamWita(t.waktu)}, ${kepalaTx(t)}`)),
      h('span', { class: 'tanda ' + (t.tolak || t.status === 'batal' ? 'buruk' : t.kirim ? '' : 'tunggu') }, t.tolak ? 'Ditolak server' : t.status === 'batal' ? 'Batal' : t.kirim ? (t.cara_bayar === 'qris' ? 'QRIS' : 'Tunai') : 'Belum terkirim'),
      h('span', { class: 'harga' }, rp(t.total)))))));
}
function rincian(id) {
  const t = data.transaksi.get(id);
  const d = dialog(t.nomor, [
    t.tolak && h('p', { class: 'peringatan' }, `Server menolak transaksi ini: ${t.tolak} Datanya tetap tersimpan di tablet. Hubungi admin.`),
    t.status === 'batal' && h('p', { class: 'peringatan' }, `Dibatalkan pukul ${jamWita(t.batal_pada)}: ${t.batal_alasan}`),
    pratinjau(t), t.status === 'lunas' && aksi('Cetak ulang', () => cetakStruk(t, true)),
    t.status === 'lunas' && tombol('Batalkan transaksi', () => { d.close(); batalLunas(t); }, 'polos bahaya')]);
}
function batalLunas(t) {
  const admin = data.katalog.pengguna.filter((u) => u.peran === 'admin');
  if (!admin.length) return kabar('Belum ada admin dengan PIN. Atur di portal admin.', true);
  const alasan = h('input', { id: 'alasan', maxlength: 200, placeholder: 'Misalnya salah catat menu' });
  const siapa = h('select', { id: 'admin' }, admin.map((u) => h('option', { value: u.id }, u.nama)));
  const stok = h('input', { type: 'checkbox', checked: true });
  const galat = h('p', { class: 'galat', role: 'alert' });
  let sibuk = false;
  const pin = isianPin(async (v) => {
    if (sibuk) return;
    if (!alasan.value.trim()) {
      galat.textContent = 'Isi alasan dulu, lalu masukkan PIN lagi.';
      return pin.ulang();
    }
    sibuk = true;
    galat.textContent = 'Memproses...';
    try {
      await inti.batalkanLunas(t, { adminId: siapa.value, pin: v, alasan: alasan.value.trim(), kembalikan: stok.checked, shift: inti.shiftAktif() });
      d.close();
      kabar(`${t.nomor} dibatalkan.${t.cara_bayar === 'tunai' ? ` Kembalikan ${rp(t.total)} dari laci.` : ''}`);
      gambar();
    } catch (e) {
      galat.textContent = e.message;
      pin.ulang();
    }
    sibuk = false;
  });
  const d = dialog(`Batalkan ${t.nomor}`, h('div', { class: 'batal' }, h('div', null, h('p', null, `Total ${rp(t.total)}. Pembatalan tetap tercatat di riwayat.`),
    h('label', { for: 'alasan' }, 'Alasan'), alasan, h('label', { for: 'admin' }, 'Disetujui oleh'), siapa,
    h('label', { class: 'centang' }, stok, 'Kembalikan bahan ke stok')), h('div', null, h('p', null, 'PIN admin'), pin.el, galat)));
}

// ---------- Shift dan lainnya ----------
function layarShift() {
  const s = inti.shiftAktif();
  const n = inti.hitungShift(s);
  const belumBayar = tersimpan().length;
  const baris = (a, b, kelas) => h('div', { class: kelas || '' }, h('dt', null, a), h('dd', null, b));
  return h('section', { class: 'halaman', 'data-gulir': 'hal' }, h('h1', null, `Shift ${namaPengguna(s.kasir_id)}`),
    h('p', null, `Dibuka ${tanggalWita(s.buka)} pukul ${jamWita(s.buka)}.`),
    h('dl', { class: 'rincian' }, baris('Transaksi lunas', n.jumlah), baris('Penjualan tunai', rp(n.tunai)), baris('Penjualan QRIS', rp(n.qris)), baris('Modal awal', rp(s.modal_awal)),
      n.kembali > 0 && baris('Uang dikembalikan', rp(-n.kembali)), baris('Seharusnya di laci', rp(n.seharusnya), 'tebal')),
    belumBayar > 0 && h('p', { class: 'peringatan' }, `Masih ada ${belumBayar} pesanan belum dibayar. Pesanan itu akan ikut ke shift berikutnya.`),
    tombol('Tutup shift', () => tutupShift(s), 'utama besar'));
}
function tutupShift(s) {
  let uang = 0;
  const isian = isianUang(0, (v) => { uang = v; });
  const catatan = h('input', { placeholder: 'Catatan (boleh kosong)', maxlength: 300, 'aria-label': 'Catatan' });
  const d = dialog('Tutup shift', [h('p', null, 'Hitung semua uang di laci, termasuk modal awal.'), isian.el, catatan, aksi('Tutup shift', async () => {
    const seharusnya = inti.hitungShift(s).seharusnya;
    inti.tutupShift(s, uang, catatan.value.trim());
    d.close();
    keluar();
    const selisih = uang - seharusnya;
    const x = dialog('Shift ditutup', [h('div', { class: 'hasil' + (selisih ? ' beda' : '') }, h('p', null, selisih === 0 ? 'Uang laci cocok' : selisih < 0 ? 'Uang laci kurang' : 'Uang laci lebih'), h('strong', null, rp(Math.abs(selisih)))),
      h('dl', { class: 'rincian' }, h('div', null, h('dt', null, 'Seharusnya'), h('dd', null, rp(seharusnya))), h('div', null, h('dt', null, 'Dihitung'), h('dd', null, rp(uang)))),
      tombol('Selesai', () => x.close(), 'utama besar')], { kelas: 'sempit' });
  })]);
}

function layarLainnya() {
  const n = inti.belumTerkirim();
  return h('section', { class: 'halaman', 'data-gulir': 'hal' }, h('h1', null, 'Lainnya'),
    h('article', { class: 'kartu' }, h('h2', null, 'Printer'), h('p', null, data.printer ? `Terpilih: ${data.printer.nama}` : 'Belum ada printer yang dipilih.'),
      h('div', { class: 'dua' }, tombol('Pilih printer', pilihPrinter), aksi('Uji cetak', () => kirimKePrinter(keEscPos([
        { teks: data.katalog.pengaturan.nama_warung.slice(0, 16), tengah: true, gaya: 'besar' }, { teks: 'Uji cetak berhasil', tengah: true }, { teks: '12345678901234567890123456789012' }]))))),
    h('article', { class: 'kartu' }, h('h2', null, 'Pengiriman data'),
      h('p', null, n.length ? `${n.length} transaksi belum terkirim ke server.` : 'Semua transaksi sudah terkirim.'),
      h('p', null, data.sinkronTerakhir ? `Terakhir tersambung ${tanggalWita(data.sinkronTerakhir)} pukul ${jamWita(data.sinkronTerakhir)}.` : 'Belum pernah tersambung.'),
      tombol('Kirim sekarang', async () => { await inti.sinkron(); kabar(data.online ? 'Data terbaru sudah dikirim dan diambil.' : 'Server tidak bisa dihubungi.', !data.online); })),
    h('article', { class: 'kartu' }, h('h2', null, 'Akun'), h('p', null, `Masuk sebagai ${st.kasir.nama} di perangkat ${data.perangkat.nama} (${data.perangkat.kode}).`),
      h('div', { class: 'dua' }, st.kasir.peran === 'admin' && window.Android && tombol('Buka portal admin', () => window.Android.bukaTautan(data.perangkat.server)), tombol('Kunci layar', keluar))));
}
window.izinDiberikan = () => pilihPrinter();
function pilihPrinter() {
  if (!window.Android) return kabar('Printer hanya bisa dipilih di aplikasi Android.', true);
  const r = JSON.parse(window.Android.daftarPrinter());
  if (r.perluIzin) return undefined; // Android menampilkan permintaan izin, lalu memanggil izinDiberikan().
  if (r.pesan) return kabar(r.pesan, true);
  const d = dialog('Pilih printer', [h('p', null, 'Printer harus dipasangkan dulu di pengaturan Bluetooth tablet. Nama printer biasanya memuat BT-58D atau Printer.'),
    h('div', { class: 'orang' }, r.daftar.map((p) => tombol([h('b', null, p.nama), h('small', null, p.alamat)], () => {
      inti.pilihPrinter(p);
      d.close();
      gambar();
      kabar(`${p.nama} dipilih. Coba tekan Uji cetak.`);
    }))), !r.daftar.length && h('p', { class: 'kosong' }, 'Belum ada perangkat Bluetooth yang dipasangkan.'), tombol('Buka pengaturan Bluetooth', () => { d.close(); window.Android.bukaBluetooth(); })]);
  return d;
}

// ---------- Kerangka ----------
const TAB = [['jual', 'Menu', layarJual, 'menu'], ['tersimpan', 'Belum bayar', layarTersimpan, 'nota'], ['riwayat', 'Riwayat', layarRiwayat, 'riwayat'], ['shift', 'Shift', layarShift, 'laci'], ['lainnya', 'Lainnya', layarLainnya, 'lainnya']];

function susun() {
  if (!data.perangkat || !data.katalog || (data.dicabut && !st.lewatiCabut)) return layarPasang();
  if (!st.kasir) return layarMasuk();
  const s = inti.shiftAktif();
  if (!s || (s.kasir_id !== st.kasir.id && st.kasir.peran !== 'admin')) return layarBukaShift();
  const belum = tersimpan().length;
  return h('div', { class: 'kerangka' },
    h('nav', { class: 'rel', 'aria-label': 'Menu utama' }, h('p', { class: 'merek' }, h('span', { class: 'bulat' }, ikon('makanan')), h('b', null, data.katalog.pengaturan.nama_warung)),
      TAB.map(([id, nama, , gbr]) => tombol([ikon(gbr), h('span', null, nama), id === 'tersimpan' && belum > 0 && h('span', { class: 'lencana' }, belum)], () => { st.tab = id; st.panelBuka = false; st.modeHabis = false; gambar(); }, '', { 'aria-current': st.tab === id ? 'page' : null })),
      h('div', { class: 'bawah' }, tandaJaringan(), h('button', { type: 'button', class: 'orang-aktif', 'aria-label': `Kunci layar ${st.kasir.nama}`, onclick: keluar }, h('span', { class: 'bulat' }, st.kasir.nama.slice(0, 2).toUpperCase()), h('span', null, st.kasir.nama), ikon('kunci')))),
    h('main', null, TAB.find((x) => x[0] === st.tab)[2]()));
}

/** Menggambar ulang seluruh layar, sambil menjaga posisi gulir dan kotak isian yang sedang aktif. */
function gambar() {
  const gulir = {};
  akar.querySelectorAll('[data-gulir]').forEach((e) => { gulir[e.dataset.gulir] = [e.scrollTop, e.scrollLeft]; });
  const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fokus : null;
  const pos = f ? document.activeElement.selectionStart : 0;
  ganti(akar, [susun()]);
  akar.querySelectorAll('[data-gulir]').forEach((e) => { if (gulir[e.dataset.gulir]) [e.scrollTop, e.scrollLeft] = gulir[e.dataset.gulir]; });
  const el = f && akar.querySelector(`[data-fokus="${f}"]`);
  if (el) {
    el.focus();
    el.setSelectionRange(pos, pos);
  }
}

/** Dipanggil Android saat tombol kembali ditekan. */
window.tombolKembali = () => {
  const d = Array.from(document.querySelectorAll('dialog')).pop();
  if (d) d.close();
  else if (st.panelBuka) st.panelBuka = false;
  else st.tab = 'jual';
  gambar();
};
document.addEventListener('contextmenu', (e) => e.preventDefault());

let shiftSebelum = inti.shiftAktif();
inti.saatBerubah(() => {
  const s = inti.shiftAktif();
  if (shiftSebelum && !s && data.shift.get(shiftSebelum.id) && data.shift.get(shiftSebelum.id).oleh_admin && st.kasir) {
    document.querySelectorAll('dialog').forEach((d) => d.close());
    st.kasir = null;
    kabar('Shift ini sudah ditutup oleh admin.', true);
  }
  shiftSebelum = s;
  gambar();
});
window.addEventListener('online', () => inti.sinkron());
window.addEventListener('focus', () => inti.sinkron());
setInterval(() => inti.sinkron(), 30000);
gambar();
inti.sinkron();
