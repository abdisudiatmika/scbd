import { h, jamWita, rp, tanggalWita } from './alat.js';

const akar = document.getElementById('layar');
let saya = null;

// ---------- Alat ----------
const angka = (n) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 3 });
const kapan = (t) => (t ? `${tanggalWita(t)} ${jamWita(t)}` : '-');
const namaHari = (s, opsi = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => new Date(s + 'T00:00:00Z').toLocaleDateString('id-ID', { ...opsi, timeZone: 'UTC' });
const hariIni = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const geser = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

async function api(jalur, { metode = 'GET', isi, foto } = {}) {
  let r;
  try {
    r = await fetch('/api/portal' + jalur, {
      method: metode,
      headers: { ...(metode !== 'GET' && { 'x-portal': '1' }), ...(isi && { 'content-type': 'application/json' }), ...(foto && { 'content-type': 'image/jpeg' }) },
      body: foto || (isi && JSON.stringify(isi)),
    });
  } catch {
    throw new Error('Server tidak bisa dihubungi. Periksa koneksi internet dan mini PC.');
  }
  const j = await r.json().catch(() => ({ pesan: 'Server sedang tidak bisa menjawab. Coba lagi sebentar.' }));
  if (r.status === 401 && saya) {
    saya = null;
    document.querySelectorAll('dialog').forEach((d) => d.close());
    layarMasuk('Sesi sudah berakhir. Silakan masuk lagi.');
  }
  if (!r.ok) throw new Error(j.pesan);
  return j;
}
const kirim = (jalur, isi = {}, metode = 'POST') => api(jalur, { metode, isi });

let jamKabar;
function kabar(teks) {
  const el = document.getElementById('kabar');
  el.textContent = teks;
  el.className = 'tampil';
  clearTimeout(jamKabar);
  jamKabar = setTimeout(() => { el.className = ''; }, 3000);
}
const tombol = (teks, onclick, kelas = '', lain = {}) => h('button', { type: 'button', class: `tb ${kelas}`, onclick, ...lain }, teks);

let nomorIsian = 0;
/** Kotak isian berlabel. Nilainya dibaca dari .input */
function isian(label, atribut = {}, bantuan) {
  const id = `f${++nomorIsian}`;
  const { pilihan, ...sisa } = atribut;
  const input = pilihan ? h('select', { id, ...sisa }, pilihan.map(([v, t]) => h('option', { value: v }, t))) : h('input', { id, ...sisa });
  if (pilihan && atribut.value !== undefined) input.value = atribut.value;
  const el = h('div', { class: 'isian' }, h('label', { for: id }, label), input, bantuan && h('small', null, bantuan));
  return { el, input };
}
function centang(label, nyala) {
  const input = h('input', { type: 'checkbox', checked: nyala });
  return { el: h('label', { class: 'centang' }, input, label), input };
}
const bilangan = (input) => (input.value.trim() === '' ? NaN : Number(input.value.replace(',', '.')));

function dialog(judul, isi, { simpan, teksSimpan = 'Simpan', bahaya, lebar } = {}) {
  const galat = h('p', { class: 'galat', role: 'alert' });
  const tb = simpan && h('button', { class: `tb utama${bahaya ? ' bahaya' : ''}` }, teksSimpan);
  const form = h('form', { method: 'dialog', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (!simpan || tb.disabled) return;
    tb.disabled = true;
    galat.textContent = '';
    try {
      await simpan();
      el.close();
    } catch (x) {
      galat.textContent = x.message;
    }
    tb.disabled = false;
  } }, h('header', null, h('h2', null, judul), tombol('Tutup', () => el.close(), 'polos')), h('div', { class: 'isi' }, isi), simpan && h('footer', null, galat, tb));
  const el = h('dialog', { class: lebar ? 'lebar' : '', 'aria-label': judul }, form);
  el.addEventListener('close', () => el.remove());
  document.body.append(el);
  el.showModal();
  return el;
}

/** kolom: [judul, fungsi isi, kelas] */
function tabel(kolom, baris, kosong = 'Tidak ada data.', ketuk) {
  if (!baris.length) return h('p', { class: 'kosong' }, kosong);
  return h('div', { class: 'gulir' }, h('table', null,
    h('thead', null, h('tr', null, kolom.map(([j, , k]) => h('th', { class: k, scope: 'col' }, j)))),
    h('tbody', null, baris.map((b) => h('tr', { class: ketuk && 'ketuk', onclick: ketuk && ((e) => { if (!e.target.closest('button')) ketuk(b); }) }, kolom.map(([, f, k]) => h('td', { class: k }, f(b))))))));
}
const angkaBesar = (label, nilai, ket) => h('div', { class: 'angka' }, h('span', null, label), h('strong', null, nilai), ket && h('small', null, ket));
const kartu = (judul, ...isi) => h('section', { class: 'kartu' }, judul && h('h2', null, judul), isi);

/** Grafik batang satu seri. Rincian setiap batang juga ada di tabel di bawahnya. */
function grafik(data, { label, nilai, format, keterangan }) {
  const maks = Math.max(1, ...data.map(nilai));
  const puncak = data.findIndex((d) => nilai(d) === maks);
  return h('div', { class: 'grafik', role: 'img', 'aria-label': keterangan }, data.map((d, i) => h('div', { class: 'kolom', tabindex: 0 },
    h('span', { class: 'balon' }, h('b', null, format(d)), h('br'), label(d, true)),
    h('div', { class: 'ruang' }, i === puncak && nilai(d) > 0 && h('span', { class: 'puncak' }, format(d)), h('div', { class: 'batang', style: `height:${(nilai(d) / maks) * 82}%` })),
    h('span', { class: 'sumbu' }, label(d)))));
}

// ---------- Masuk ----------
function layarMasuk(pesan) {
  const u = isian('Nama pengguna', { autocomplete: 'username', autocapitalize: 'none', autofocus: true });
  const s = isian('Kata sandi', { type: 'password', autocomplete: 'current-password' });
  const galat = h('p', { class: 'galat', role: 'alert' }, pesan);
  const tb = h('button', { class: 'tb utama' }, 'Masuk');
  akar.replaceChildren(h('main', { class: 'depan' }, h('form', { onsubmit: async (e) => {
    e.preventDefault();
    tb.disabled = true;
    try {
      saya = await kirim('/masuk', { username: u.input.value, sandi: s.input.value });
      kerangka();
    } catch (x) {
      galat.textContent = x.message;
    }
    tb.disabled = false;
  } }, h('h1', null, 'Portal admin'), h('p', null, 'Kelola menu, stok, dan laporan warung.'), u.el, s.el, galat, tb)));
  u.input.focus();
}

// ---------- Halaman ----------
async function beranda() {
  const d = await api('/beranda');
  return [h('h1', null, namaHari(d.tanggal)),
    h('div', { class: 'deret' }, angkaBesar('Omzet hari ini', rp(d.omzet)), angkaBesar('Transaksi', angka(d.jumlah), d.jumlah ? `Rata-rata ${rp(d.omzet / d.jumlah)}` : null), angkaBesar('Tunai', rp(d.tunai)), angkaBesar('QRIS', rp(d.qris))),
    h('div', { class: 'dua-kolom' },
      kartu('Barang hampir habis', tabel([['Barang', (b) => b.nama], ['Sisa', (b) => h('b', { class: b.stok < 0 ? 'merah' : '' }, `${angka(b.stok)} ${b.satuan}`), 'kanan'], ['Minimum', (b) => angka(b.minimum), 'kanan']], d.menipis, 'Semua stok di atas batas minimum.')),
      kartu('Shift berjalan', d.shift_berjalan.length ? d.shift_berjalan.map((s) => h('div', { class: 'shift' }, h('div', null, h('b', null, s.kasir), h('p', null, `${s.perangkat}, buka ${kapan(s.buka)}`), h('p', null, `Seharusnya di laci ${rp(s.kas_seharusnya)}`)), tombol('Tutup shift', () => tutupShift(s)))) : h('p', { class: 'kosong' }, 'Tidak ada shift yang terbuka.')),
      kartu('Menu terlaris hari ini', tabel([['Menu', (m) => m.nama], ['Terjual', (m) => angka(m.jumlah), 'kanan'], ['Sebelum promo', (m) => rp(m.omzet), 'kanan']], d.terlaris.slice(0, 7), 'Belum ada penjualan hari ini.')),
      kartu('Tablet kasir', tabel([['Perangkat', (p) => p.nama], ['Terakhir tersambung', (p) => kapan(p.terakhir), 'kanan']], d.perangkat, 'Belum ada tablet. Tambahkan di halaman Perangkat.')))];
}
function tutupShift(s) {
  const uang = isian('Uang di laci (Rp)', { inputmode: 'numeric' });
  const cat = isian('Catatan', { maxlength: 300 });
  dialog(`Tutup shift ${s.kasir}`, [h('p', null, 'Pakai ini hanya kalau kasir tidak bisa menutup shift dari tablet. Tablet akan keluar dari shift saat tersambung.'), uang.el, cat.el], {
    teksSimpan: 'Tutup shift', simpan: async () => {
      await kirim(`/shift/${s.id}/tutup`, { uang_akhir: bilangan(uang.input), catatan: cat.input.value });
      kabar('Shift ditutup.');
      buka();
    },
  });
}

async function menu() {
  const [d, barang] = await Promise.all([api('/menu'), api('/barang')]);
  const kat = new Map(d.kategori.map((k) => [k.id, k.nama]));
  return [h('div', { class: 'judul' }, h('h1', null, 'Menu'), tombol('Atur kategori', () => aturKategori(d.kategori)), tombol('Tambah menu', () => ubahMenu(null, d.kategori, barang), 'utama')),
    kartu(null, tabel([
      ['Menu', (m) => h('div', { class: 'dengan-foto' }, m.ada_foto ? h('img', { src: `/api/foto/${m.id}?v=${m.foto_versi}`, alt: '' }) : h('span', { class: 'tanpa-foto' }), h('b', null, m.nama))],
      ['Kategori', (m) => kat.get(m.kategori_id) || '-'], ['Harga', (m) => rp(m.harga), 'kanan'],
      ['Pilihan', (m) => m.pilihan.map((g) => g.nama).join(', ') || '-'],
      ['Status', (m) => (!m.aktif ? h('span', { class: 'cap' }, 'Nonaktif') : m.tersedia ? h('span', { class: 'cap baik' }, 'Tersedia') : h('span', { class: 'cap buruk' }, 'Habis'))],
      ['', (m) => tombol('Ubah', () => ubahMenu(m, d.kategori, barang)), 'kanan']], d.menu, 'Belum ada menu. Tambahkan menu pertama Anda.', (m) => ubahMenu(m, d.kategori, barang)))];
}
function aturKategori(daftar) {
  const baru = isian('Kategori baru', { maxlength: 40, placeholder: 'Misalnya Minuman' });
  const dlg = dialog('Kategori menu', [daftar.map((k) => {
    const i = h('input', { value: k.nama, maxlength: 40, 'aria-label': 'Nama kategori' });
    const kerja = (fn) => async () => { try { await fn(); dlg.close(); buka(); } catch (e) { kabar(e.message); } };
    return h('div', { class: 'baris-isian' }, i, tombol('Ubah', kerja(() => kirim(`/kategori/${k.id}`, { nama: i.value }, 'PUT'))), tombol('Hapus', kerja(() => kirim(`/kategori/${k.id}`, {}, 'DELETE')), 'polos bahaya'));
  }), h('small', null, 'Menu di kategori yang dihapus tetap ada, tetapi tanpa kategori.'), baru.el], { teksSimpan: 'Tambah kategori', simpan: async () => { await kirim('/kategori', { nama: baru.input.value }); buka(); } });
}

/** Daftar baris yang bisa ditambah dan dihapus. */
function daftarBaris(awal, buatBaris, teksTambah) {
  const baris = new Set();
  const wadah = h('div');
  const tambah = (v) => {
    const b = buatBaris(v);
    const el = h('div', { class: b.kelas || 'baris-isian' }, b.el, tombol(b.kelas ? 'Hapus kelompok ini' : 'Hapus', () => { baris.delete(b); el.remove(); }, 'polos bahaya'));
    baris.add(b);
    wadah.append(el);
  };
  awal.forEach(tambah);
  return { el: h('div', { class: 'daftar-baris' }, wadah, tombol(teksTambah, () => tambah(null))), baca: () => [...baris].map((b) => b.baca()) };
}

async function kecilkanFoto(berkas) {
  const g = await createImageBitmap(berkas).catch(() => { throw new Error('Berkas itu bukan foto yang bisa dibaca.'); });
  const skala = Math.min(1, 640 / Math.max(g.width, g.height));
  const c = h('canvas', { width: Math.round(g.width * skala), height: Math.round(g.height * skala) });
  c.getContext('2d').drawImage(g, 0, 0, c.width, c.height);
  return new Promise((r) => { c.toBlob(r, 'image/jpeg', 0.82); });
}

function ubahMenu(m, kategori, barang) {
  const nama = isian('Nama menu', { value: m?.nama || '', maxlength: 60 });
  const kat = isian('Kategori', { pilihan: [['', 'Tanpa kategori'], ...kategori.map((k) => [k.id, k.nama])], value: m?.kategori_id || '' });
  const harga = isian('Harga (Rp)', { value: m ? String(m.harga) : '', inputmode: 'numeric' });
  const foto = isian('Foto (opsional)', { type: 'file', accept: 'image/*' });
  const hapusFoto = centang('Hapus foto sekarang', false);
  const tersedia = centang('Tersedia untuk dipesan', m ? m.tersedia : true);
  const aktif = centang('Tampilkan di tablet kasir', m ? m.aktif : true);
  const pilihan = daftarBaris(m?.pilihan || [], (g) => {
    const n = h('input', { value: g?.nama || '', placeholder: 'Nama, misalnya Bagian', maxlength: 40, 'aria-label': 'Nama pilihan' });
    const w = centang('Wajib dipilih', g ? g.wajib : true);
    const opsi = daftarBaris(g?.opsi || [null], (o) => {
      const on = h('input', { value: o?.nama || '', placeholder: 'Opsi, misalnya Dada', maxlength: 40, 'aria-label': 'Nama opsi' });
      const oh = h('input', { value: o?.harga ? String(o.harga) : '', placeholder: 'Tambahan Rp', inputmode: 'numeric', class: 'pendek', 'aria-label': 'Tambahan harga' });
      return { el: [on, oh], baca: () => ({ nama: on.value, harga: oh.value.trim() ? bilangan(oh) : 0 }) };
    }, 'Tambah opsi');
    return { kelas: 'grup', el: h('div', null, h('div', { class: 'baris-isian' }, n, w.el), opsi.el), baca: () => ({ nama: n.value, wajib: w.input.checked, opsi: opsi.baca() }) };
  }, 'Tambah kelompok pilihan');
  const resep = daftarBaris(m?.resep || [], (r) => {
    const b = h('select', { 'aria-label': 'Barang' }, h('option', { value: '' }, 'Pilih barang'), barang.filter((x) => x.aktif || x.id === r?.barang_id).map((x) => h('option', { value: x.id }, `${x.nama} (${x.satuan})`)));
    b.value = r?.barang_id || '';
    const j = h('input', { value: r ? String(r.jumlah) : '1', inputmode: 'decimal', class: 'pendek', 'aria-label': 'Jumlah per porsi' });
    return { el: [b, j], baca: () => ({ barang_id: b.value, jumlah: bilangan(j) }) };
  }, 'Tambah barang');
  let id = m?.id;
  dialog(m ? `Ubah ${m.nama}` : 'Tambah menu', [nama.el, h('div', { class: 'dua-isian' }, kat.el, harga.el), foto.el, m?.ada_foto && hapusFoto.el, tersedia.el, aktif.el,
    h('h3', null, 'Pilihan'), h('small', null, 'Contoh: Bagian (Dada, Paha), Masak (Goreng, Bakar), Sambal (Biasa, Pedas).'), pilihan.el,
    h('h3', null, 'Barang yang berkurang per porsi'), h('small', null, 'Isi untuk barang yang mudah dihitung, misalnya 1 potong ayam. Bumbu dan minyak cukup lewat stok opname.'), resep.el], {
    lebar: true, simpan: async () => {
      const berkas = foto.input.files[0] && await kecilkanFoto(foto.input.files[0]);
      const isi = { nama: nama.input.value, kategori_id: kat.input.value || null, harga: bilangan(harga.input), tersedia: tersedia.input.checked, aktif: aktif.input.checked, pilihan: pilihan.baca(), resep: resep.baca() };
      id = (await kirim(id ? `/menu/${id}` : '/menu', isi, id ? 'PUT' : 'POST')).id;
      if (berkas) await api(`/menu/${id}/foto`, { metode: 'PUT', foto: berkas });
      else if (hapusFoto.input.checked) await kirim(`/menu/${id}/foto`, {}, 'DELETE');
      kabar('Menu tersimpan.');
      buka();
    },
  });
}

const STATUS_PROMO = { berlaku: ['Berlaku', 'baik'], menunggu: ['Belum mulai', ''], berakhir: ['Berakhir', 'buruk'], nonaktif: ['Nonaktif', ''] };
const tglPendek = (s) => namaHari(s, { day: 'numeric', month: 'short', year: 'numeric' });
const masaPromo = (p) => (p.mulai && p.sampai ? `${tglPendek(p.mulai)} sampai ${tglPendek(p.sampai)}` : p.mulai ? `Mulai ${tglPendek(p.mulai)}` : p.sampai ? `Sampai ${tglPendek(p.sampai)}` : 'Tanpa batas');
const nilaiPromo = (p) => (p.jenis === 'rupiah' ? rp(p.nilai) : `${p.nilai}%${p.maks_potongan ? `, paling banyak ${rp(p.maks_potongan)}` : ''}`);
async function promo() {
  const d = await api('/promo');
  return [h('div', { class: 'judul' }, h('h1', null, 'Kode promo'), tombol('Tambah promo', () => ubahPromo(), 'utama')),
    kartu(null, tabel([['Kode', (p) => h('b', null, p.kode)], ['Potongan', nilaiPromo], ['Minimal belanja', (p) => (p.min_belanja ? rp(p.min_belanja) : '-'), 'kanan'], ['Masa berlaku', masaPromo],
      ['Dipakai', (p) => `${angka(p.dipakai)} kali`, 'kanan'], ['Total potongan', (p) => rp(p.potongan), 'kanan'],
      ['Status', (p) => h('span', { class: `cap ${STATUS_PROMO[p.status][1]}` }, STATUS_PROMO[p.status][0])],
      ['', (p) => tombol('Ubah', () => ubahPromo(p)), 'kanan']], d, 'Belum ada kode promo. Kode yang dibuat di sini dimasukkan kasir saat pembayaran.', (p) => ubahPromo(p)))];
}
function ubahPromo(p) {
  const opsional = (input) => (input.value.trim() ? bilangan(input) : null);
  const kode = isian('Kode promo', { value: p?.kode || '', maxlength: 20, placeholder: 'Misalnya HEMAT10', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' }, 'Huruf dan angka tanpa spasi. Huruf besar dan kecil dianggap sama.');
  const jenis = isian('Jenis potongan', { pilihan: [['persen', 'Persen (%)'], ['rupiah', 'Rupiah (Rp)']], value: p?.jenis || 'persen' });
  const nilai = isian('Besar potongan', { value: p ? String(p.nilai) : '', inputmode: 'numeric' });
  const maks = isian('Potongan paling banyak (Rp, opsional)', { value: p?.maks_potongan ? String(p.maks_potongan) : '', inputmode: 'numeric' }, 'Potongan persen dibulatkan ke bawah ke kelipatan Rp100.');
  const min = isian('Minimal belanja (Rp, opsional)', { value: p?.min_belanja ? String(p.min_belanja) : '', inputmode: 'numeric' });
  const mulai = isian('Mulai tanggal (opsional)', { type: 'date', value: p?.mulai || '' });
  const sampai = isian('Sampai tanggal (opsional)', { type: 'date', value: p?.sampai || '' });
  const aktif = centang('Promo aktif', p ? p.aktif : true);
  const segarkan = () => { maks.el.hidden = jenis.input.value !== 'persen'; };
  jenis.input.addEventListener('change', segarkan);
  segarkan();
  dialog(p ? `Ubah ${p.kode}` : 'Tambah promo', [kode.el, h('div', { class: 'dua-isian' }, jenis.el, nilai.el), maks.el, min.el, h('div', { class: 'dua-isian' }, mulai.el, sampai.el), aktif.el], { simpan: async () => {
    const isi = { kode: kode.input.value, jenis: jenis.input.value, nilai: bilangan(nilai.input), maks_potongan: opsional(maks.input), min_belanja: opsional(min.input), mulai: mulai.input.value, sampai: sampai.input.value, aktif: aktif.input.checked };
    await kirim(p ? `/promo/${p.id}` : '/promo', isi, p ? 'PUT' : 'POST');
    kabar('Promo tersimpan.');
    buka();
  } });
}

async function inventaris() {
  const barang = await api('/barang');
  return [h('div', { class: 'judul' }, h('h1', null, 'Inventaris'), tombol('Tambah barang', () => ubahBarang(), 'utama')),
    kartu(null, tabel([['Barang', (b) => h('b', null, b.nama)], ['Sisa', (b) => h('span', { class: b.stok < 0 ? 'merah' : '' }, `${angka(b.stok)} ${b.satuan}`), 'kanan'], ['Minimum', (b) => angka(b.minimum), 'kanan'],
      ['Status', (b) => (!b.aktif ? h('span', { class: 'cap' }, 'Nonaktif') : b.menipis ? h('span', { class: 'cap buruk' }, 'Hampir habis') : h('span', { class: 'cap baik' }, 'Cukup'))],
      ['', (b) => h('div', { class: 'tombol-tombol' }, tombol('Masuk', () => gerakan(b, 'masuk')), tombol('Opname', () => gerakan(b, 'opname')), tombol('Rusak', () => gerakan(b, 'rusak')), tombol('Riwayat', () => riwayat(b), 'polos'), tombol('Ubah', () => ubahBarang(b), 'polos')), 'kanan']], barang, 'Belum ada barang. Mulai dari yang mudah dihitung, misalnya ayam, lele, dan minuman.'))];
}
function ubahBarang(b) {
  const nama = isian('Nama barang', { value: b?.nama || '', maxlength: 60 });
  const satuan = isian('Satuan', { value: b?.satuan || '', maxlength: 20, placeholder: 'potong, ekor, kg, liter' });
  const min = isian('Batas minimum', { value: b ? String(b.minimum) : '0', inputmode: 'decimal' }, 'Peringatan muncul saat stok sama dengan atau di bawah angka ini.');
  const awal = isian('Stok sekarang', { value: '0', inputmode: 'decimal' });
  const aktif = centang('Masih dipakai', b ? b.aktif : true);
  dialog(b ? `Ubah ${b.nama}` : 'Tambah barang', [nama.el, satuan.el, min.el, b ? aktif.el : awal.el], { simpan: async () => {
    const isi = { nama: nama.input.value, satuan: satuan.input.value, minimum: bilangan(min.input), aktif: aktif.input.checked };
    if (b) await kirim(`/barang/${b.id}`, isi, 'PUT');
    else await kirim('/barang', { ...isi, stok_awal: bilangan(awal.input) });
    kabar('Barang tersimpan.');
    buka();
  } });
}
function gerakan(b, jenis) {
  const [judul, label] = { masuk: ['Barang masuk', 'Jumlah masuk'], opname: ['Stok opname', 'Jumlah hasil hitungan'], rusak: ['Barang rusak atau terbuang', 'Jumlah yang dibuang'] }[jenis];
  const jumlah = isian(`${label} (${b.satuan})`, { inputmode: 'decimal', autofocus: true });
  const harga = isian('Total harga beli (Rp)', { inputmode: 'numeric' }, 'Harga seluruh barang yang masuk, bukan per satuan.');
  const alasan = isian(jenis === 'masuk' ? 'Catatan (opsional)' : 'Alasan', { maxlength: 200, placeholder: jenis === 'opname' ? 'Misalnya hitung fisik mingguan' : '' });
  dialog(`${judul}: ${b.nama}`, [h('p', null, `Stok tercatat sekarang ${angka(b.stok)} ${b.satuan}.`), jumlah.el, jenis === 'masuk' && harga.el, alasan.el], { simpan: async () => {
    const r = await kirim(`/barang/${b.id}/gerakan`, { jenis, jumlah: bilangan(jumlah.input), alasan: alasan.input.value, ...(jenis === 'masuk' && { harga_beli: bilangan(harga.input) }) });
    kabar(`Stok ${b.nama} sekarang ${angka(r.stok)} ${b.satuan}.`);
    buka();
  } });
}
const JENIS = { masuk: 'Masuk', rusak: 'Rusak', opname: 'Opname', terjual: 'Terjual', batal: 'Batal jual' };
async function riwayat(b) {
  const r = await api(`/barang/${b.id}/riwayat`);
  dialog(`Riwayat ${b.nama}`, tabel([['Waktu', (g) => kapan(g.waktu)], ['Jenis', (g) => JENIS[g.jenis]], ['Jumlah', (g) => `${g.jumlah > 0 ? '+' : ''}${angka(g.jumlah)}`, 'kanan'],
    ['Keterangan', (g) => [g.nomor, g.alasan, g.harga_beli && rp(g.harga_beli)].filter(Boolean).join(', ') || '-'], ['Oleh', (g) => g.oleh || '-']], r, 'Belum ada perubahan stok.'), { lebar: true });
}

const lap = { jenis: 'harian', tanggal: null, dari: null, sampai: null };
async function laporan() {
  lap.tanggal ||= hariIni();
  lap.sampai ||= hariIni();
  lap.dari ||= geser(lap.sampai, -6);
  const q = lap.jenis === 'stok' ? `dari=${lap.dari}&sampai=${lap.sampai}` : `tanggal=${lap.tanggal}`;
  const d = await api(`/laporan/${lap.jenis}?${q}`);
  const tab = (v, t) => tombol(t, () => { lap.jenis = v; buka(); }, '', { 'aria-pressed': String(lap.jenis === v) });
  const tanggal = (kunci, label) => h('input', { type: 'date', value: lap[kunci], 'aria-label': label, onchange: (e) => { if (e.target.value) { lap[kunci] = e.target.value; buka(); } } });
  const langkah = lap.jenis === 'mingguan' ? 7 : 1;
  const pindah = (n) => () => { lap.tanggal = geser(lap.tanggal, n); buka(); };
  const unduh = (f, t) => h('a', { class: 'tb', href: `/api/portal/laporan/${lap.jenis}?${q}&format=${f}`, download: true }, t);
  return [h('div', { class: 'judul' }, h('h1', null, 'Laporan'), unduh('pdf', 'Unduh PDF'), unduh('xlsx', 'Unduh Excel')),
    h('div', { class: 'saring' }, h('div', { class: 'tab' }, tab('harian', 'Harian'), tab('mingguan', 'Mingguan'), tab('stok', 'Stok')),
      lap.jenis === 'stok' ? [tanggal('dari', 'Dari tanggal'), h('span', null, 'sampai'), tanggal('sampai', 'Sampai tanggal')]
        : [tombol('Sebelumnya', pindah(-langkah)), tanggal('tanggal', 'Tanggal'), tombol('Berikutnya', pindah(langkah))]),
    { harian: isiHarian, mingguan: isiMingguan, stok: isiStok }[lap.jenis](d)];
}
const kolomLaris = [['Menu', (m) => m.nama], ['Terjual', (m) => angka(m.jumlah), 'kanan'], ['Sebelum promo', (m) => rp(m.omzet), 'kanan']];
const kartuPromo = (d) => kartu('Promo terpakai', tabel([['Kode', (p) => h('b', null, p.kode)], ['Dipakai', (p) => angka(p.jumlah), 'kanan'], ['Potongan', (p) => rp(p.potongan), 'kanan'], ['Omzet', (p) => rp(p.omzet), 'kanan']], d.promo, 'Tidak ada promo yang dipakai.'));
const ketPotongan = (d) => (d.potongan ? `Setelah potongan promo ${rp(d.potongan)}` : null);
const selisihKas = (n) => (n === null ? '-' : n === 0 ? 'Cocok' : h('b', { class: 'merah' }, `${n < 0 ? 'Kurang' : 'Lebih'} ${rp(Math.abs(n))}`));
const isiHarian = (d) => [h('h2', { class: 'periode' }, namaHari(d.tanggal)),
  h('div', { class: 'deret' }, angkaBesar('Omzet', rp(d.omzet), ketPotongan(d)), angkaBesar('Transaksi', angka(d.jumlah)), angkaBesar('Tunai', rp(d.tunai)), angkaBesar('QRIS', rp(d.qris))),
  h('div', { class: 'dua-kolom' }, kartu('Menu terlaris', tabel(kolomLaris, d.terlaris, 'Belum ada penjualan.')),
    kartu('Pembatalan', tabel([['Nomor', (b) => b.nomor], ['Alasan', (b) => `${b.batal_alasan}${b.sudah_dibayar ? '' : ' (belum dibayar)'}`], ['Oleh', (b) => b.oleh || '-'], ['Total', (b) => rp(b.total), 'kanan']], d.pembatalan, 'Tidak ada pembatalan.')), kartuPromo(d)),
  kartu('Shift dan selisih kas', tabel([['Kasir', (s) => s.kasir], ['Buka', (s) => jamWita(s.buka)], ['Tutup', (s) => (s.tutup ? jamWita(s.tutup) : 'Berjalan')], ['Modal', (s) => rp(s.modal_awal), 'kanan'], ['Seharusnya', (s) => rp(s.kas_seharusnya), 'kanan'], ['Di laci', (s) => (s.uang_akhir === null ? '-' : rp(s.uang_akhir)), 'kanan'], ['Selisih', (s) => selisihKas(s.selisih), 'kanan'], ['Catatan', (s) => s.catatan || '-']], d.shift, 'Tidak ada shift.'))];
function isiMingguan(d) {
  const lalu = d.minggu_lalu.omzet;
  const beda = d.omzet - lalu;
  const banding = lalu ? `${beda >= 0 ? 'Naik' : 'Turun'} ${angka(Math.abs(Math.round((beda / lalu) * 100)))}% dari ${rp(lalu)}` : 'Minggu sebelumnya belum ada penjualan';
  const jam = (j) => `${String(j.jam).padStart(2, '0')}.00`;
  return [h('h2', { class: 'periode' }, `${namaHari(d.mulai)} sampai ${namaHari(d.akhir)}`),
    h('div', { class: 'deret' }, angkaBesar('Omzet minggu ini', rp(d.omzet), banding), angkaBesar('Transaksi', angka(d.jumlah), `Minggu sebelumnya ${angka(d.minggu_lalu.jumlah)}`), angkaBesar('Tunai', rp(d.tunai)), angkaBesar('QRIS', rp(d.qris))),
    h('div', { class: 'dua-kolom' },
      kartu('Omzet per hari', grafik(d.per_hari, { label: (x, panjang) => namaHari(x.tanggal, panjang ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short' }), nilai: (x) => x.omzet, format: (x) => rp(x.omzet), keterangan: 'Grafik omzet per hari, rincian ada di tabel' }),
        tabel([['Hari', (x) => namaHari(x.tanggal, { weekday: 'long', day: 'numeric', month: 'short' })], ['Transaksi', (x) => angka(x.jumlah), 'kanan'], ['Omzet', (x) => rp(x.omzet), 'kanan']], d.per_hari)),
      kartu('Jam ramai', d.per_jam.length > 0 && grafik(d.per_jam, { label: (x, panjang) => (panjang ? `Pukul ${jam(x)}` : String(x.jam).padStart(2, '0')), nilai: (x) => x.jumlah, format: (x) => `${x.jumlah} transaksi`, keterangan: 'Grafik jumlah transaksi per jam, rincian ada di tabel' }),
        tabel([['Mulai pukul', jam], ['Transaksi', (x) => angka(x.jumlah), 'kanan'], ['Omzet', (x) => rp(x.omzet), 'kanan']], d.per_jam, 'Belum ada penjualan.'))),
    h('div', { class: 'dua-kolom' }, kartu('Menu terlaris', tabel(kolomLaris, d.terlaris, 'Belum ada penjualan.')), kartuPromo(d))];
}
const isiStok = (d) => kartu(null, tabel([['Barang', (b) => h('b', null, b.nama)], ['Masuk', (b) => angka(b.masuk), 'kanan'], ['Terpakai', (b) => angka(b.terpakai), 'kanan'], ['Rusak', (b) => angka(b.rusak), 'kanan'], ['Opname', (b) => angka(b.penyesuaian), 'kanan'], ['Sisa sekarang', (b) => `${angka(b.stok)} ${b.satuan}`, 'kanan'], ['Belanja', (b) => rp(b.belanja), 'kanan'],
  ['Status', (b) => h('span', { class: `cap ${b.menipis ? 'buruk' : 'baik'}` }, b.menipis ? 'Hampir habis' : 'Cukup')]], d.barang, 'Belum ada barang.'));

const cariTx = { dari: null, sampai: null, status: '', cari: '' };
const STATUS = { tersimpan: ['Belum bayar', ''], lunas: ['Lunas', 'baik'], batal: ['Batal', 'buruk'] };
const capStatus = (s) => h('span', { class: `cap ${STATUS[s][1]}` }, STATUS[s][0]);
async function transaksi() {
  cariTx.sampai ||= hariIni();
  cariTx.dari ||= cariTx.sampai;
  const d = await api(`/transaksi?${new URLSearchParams(cariTx).toString().replace('status=&', '')}`);
  const saring = (kunci, el) => { el.addEventListener('change', () => { cariTx[kunci] = el.value; buka(); }); return el; };
  const pilihStatus = h('select', { 'aria-label': 'Status' }, h('option', { value: '' }, 'Semua status'), Object.entries(STATUS).map(([v, [t]]) => h('option', { value: v }, t)));
  pilihStatus.value = cariTx.status;
  return [h('h1', null, 'Transaksi'),
    h('div', { class: 'saring' }, saring('dari', h('input', { type: 'date', value: cariTx.dari, 'aria-label': 'Dari tanggal' })), h('span', null, 'sampai'), saring('sampai', h('input', { type: 'date', value: cariTx.sampai, 'aria-label': 'Sampai tanggal' })), saring('status', pilihStatus), saring('cari', h('input', { type: 'search', value: cariTx.cari, placeholder: 'Cari nomor, meja, atau menu', 'aria-label': 'Cari' }))),
    d.terpotong && h('p', { class: 'peringatan' }, 'Hanya 500 transaksi terbaru yang ditampilkan. Persempit tanggalnya untuk melihat yang lain.'),
    kartu(null, tabel([['Nomor', (t) => h('b', null, t.nomor)], ['Waktu', (t) => kapan(t.waktu)], ['Pesanan', (t) => (t.jenis === 'bungkus' ? 'Bungkus' : t.meja ? `Meja ${t.meja}` : 'Makan di tempat')], ['Kasir', (t) => t.kasir], ['Status', (t) => capStatus(t.status)], ['Bayar', (t) => ({ tunai: 'Tunai', qris: 'QRIS' }[t.cara_bayar] || '-')], ['Total', (t) => rp(t.total), 'kanan'], ['', (t) => tombol('Rincian', () => rincianTx(t.id)), 'kanan']], d.transaksi, 'Tidak ada transaksi pada tanggal ini.', (t) => rincianTx(t.id)))];
}
async function rincianTx(id) {
  const t = await api(`/transaksi/${id}`);
  const dlg = dialog(t.nomor, [h('p', null, `${kapan(t.waktu)}, ${t.kasir}, ${t.perangkat} `, capStatus(t.status)),
    t.status === 'batal' && h('p', { class: 'peringatan' }, `Dibatalkan ${kapan(t.batal_pada)} oleh ${t.batal_nama || '-'}: ${t.batal_alasan}`),
    tabel([['Item', (i) => [h('b', null, i.nama), h('small', null, ' ' + [...i.pilihan, i.catatan].filter(Boolean).join(', '))]], ['Jumlah', (i) => i.jumlah, 'kanan'], ['Harga', (i) => rp(i.harga), 'kanan'], ['Subtotal', (i) => rp(i.harga * i.jumlah), 'kanan']], t.item),
    t.potongan > 0 && h('p', null, `Subtotal ${rp(t.total + t.potongan)}, promo ${t.promo_kode} memotong ${rp(t.potongan)}`),
    h('p', { class: 'total' }, h('span', null, 'Total'), h('strong', null, rp(t.total))),
    t.cara_bayar && h('p', null, t.cara_bayar === 'tunai' ? `Tunai ${rp(t.uang_diterima)}, kembalian ${rp(t.uang_diterima - t.total)}` : 'Dibayar dengan QRIS'),
    t.status === 'lunas' && tombol('Batalkan transaksi', () => {
      dlg.close();
      const alasan = isian('Alasan', { maxlength: 200, autofocus: true });
      const stok = centang('Kembalikan bahan ke stok', true);
      dialog(`Batalkan ${t.nomor}?`, [h('p', null, `${rp(t.total)} akan keluar dari omzet. Transaksi tetap tersimpan di riwayat.`), alasan.el, stok.el], { bahaya: true, teksSimpan: 'Batalkan transaksi', simpan: async () => {
        await kirim(`/transaksi/${id}/batal`, { alasan: alasan.input.value, kembalikan_stok: stok.input.checked });
        kabar('Transaksi dibatalkan.');
        buka();
      } });
    }, 'bahaya')], { lebar: true });
}

async function pengguna() {
  const d = await api('/pengguna');
  return [h('div', { class: 'judul' }, h('h1', null, 'Pengguna'), tombol('Tambah pengguna', () => ubahPengguna(), 'utama')),
    kartu(null, tabel([['Nama', (u) => h('b', null, u.nama)], ['Peran', (u) => (u.peran === 'admin' ? 'Admin' : 'Kasir')], ['Nama pengguna', (u) => u.username || '-'], ['Status', (u) => h('span', { class: `cap ${u.aktif ? 'baik' : ''}` }, u.aktif ? 'Aktif' : 'Nonaktif')], ['', (u) => tombol('Ubah', () => ubahPengguna(u)), 'kanan']], d))];
}
function ubahPengguna(u) {
  const nama = isian('Nama', { value: u?.nama || '', maxlength: 40 });
  const peran = isian('Peran', { pilihan: [['kasir', 'Kasir'], ['admin', 'Admin']], value: u?.peran || 'kasir' });
  const pin = isian(u ? 'PIN baru (kosongkan kalau tetap)' : 'PIN 6 angka', { inputmode: 'numeric', maxlength: 6, autocomplete: 'off' }, 'Dipakai untuk masuk di tablet. PIN admin juga dipakai untuk menyetujui pembatalan.');
  const username = isian('Nama pengguna portal', { value: u?.username || '', maxlength: 50, autocapitalize: 'none', autocomplete: 'off' });
  const sandi = isian(u ? 'Kata sandi baru (kosongkan kalau tetap)' : 'Kata sandi', { type: 'password', autocomplete: 'new-password' }, 'Minimal 10 karakter.');
  const aktif = centang('Akun aktif', u ? u.aktif : true);
  const khusus = h('div', null, username.el, sandi.el);
  const segarkan = () => { khusus.hidden = peran.input.value !== 'admin'; };
  peran.input.addEventListener('change', segarkan);
  segarkan();
  dialog(u ? `Ubah ${u.nama}` : 'Tambah pengguna', [nama.el, peran.el, khusus, pin.el, u && aktif.el], { simpan: async () => {
    await kirim(u ? `/pengguna/${u.id}` : '/pengguna', { nama: nama.input.value, peran: peran.input.value, username: username.input.value, sandi: sandi.input.value, pin: pin.input.value, aktif: aktif.input.checked }, u ? 'PUT' : 'POST');
    kabar('Pengguna tersimpan.');
    buka();
  } });
}

async function perangkat() {
  const d = await api('/perangkat');
  return [h('div', { class: 'judul' }, h('h1', null, 'Perangkat'), tombol('Tambah perangkat', tambahPerangkat, 'utama')),
    kartu(null, tabel([['Kode', (p) => h('b', null, p.kode)], ['Nama', (p) => p.nama], ['Terakhir tersambung', (p) => kapan(p.terakhir)], ['Status', (p) => h('span', { class: `cap ${p.aktif ? 'baik' : ''}` }, p.aktif ? 'Aktif' : 'Dicabut')],
      ['', (p) => p.aktif && tombol('Cabut akses', () => dialog(`Cabut akses ${p.nama}?`, h('p', null, 'Tablet tidak bisa lagi mengirim atau mengambil data sampai disambungkan ulang dengan kode baru. Pastikan semua transaksi sudah terkirim kalau tabletnya masih ada.'), { bahaya: true, teksSimpan: 'Cabut akses', simpan: async () => { await kirim(`/perangkat/${p.id}/cabut`); buka(); } }), 'bahaya'), 'kanan']], d, 'Belum ada tablet yang tersambung.')),
    kartu('Memasang aplikasi di tablet', h('p', null, 'Di tablet, buka alamat ini untuk mengunduh aplikasinya:'), h('p', null, h('a', { href: '/unduh/kasir-lalapan.apk' }, `${location.origin}/unduh/kasir-lalapan.apk`)))];
}
function tambahPerangkat() {
  const nama = isian('Nama perangkat', { value: 'Tablet kasir', maxlength: 40 });
  dialog('Tambah perangkat', nama.el, { teksSimpan: 'Buat kode', simpan: async () => {
    const r = await kirim('/perangkat/kode', { nama: nama.input.value });
    const d = dialog('Kode pemasangan', [h('p', null, 'Masukkan kode ini di aplikasi kasir pada tablet.'), h('p', { class: 'kode' }, r.kode), h('p', null, `Alamat server: ${location.origin}`), h('p', null, `Kode berlaku sampai pukul ${jamWita(r.kedaluwarsa)} dan hanya bisa dipakai sekali.`)]);
    d.addEventListener('close', () => buka());
  } });
}

async function pengaturan() {
  const d = await api('/pengaturan');
  const nama = isian('Nama warung', { value: d.nama_warung, maxlength: 60 });
  const alamat = isian('Alamat', { value: d.alamat, maxlength: 150 });
  const telepon = isian('Telepon', { value: d.telepon, maxlength: 30 });
  const catatan = isian('Catatan di bawah struk', { value: d.catatan_struk, maxlength: 150 });
  const jam = isian('Hari usaha berganti pukul', { pilihan: Array.from({ length: 13 }, (_, i) => [String(i), `${String(i).padStart(2, '0')}.00 WITA`]), value: String(d.jam_ganti_hari) }, 'Kalau warung buka lewat tengah malam, pilih jam setelah tutup. Penjualan sebelum jam itu masuk laporan hari sebelumnya. Perubahan berlaku untuk transaksi baru.');
  const galat = h('p', { class: 'galat', role: 'alert' });
  return [h('h1', null, 'Pengaturan'), h('section', { class: 'kartu sempit' }, h('form', { onsubmit: async (e) => {
    e.preventDefault();
    galat.textContent = '';
    try {
      await kirim('/pengaturan', { nama_warung: nama.input.value, alamat: alamat.input.value, telepon: telepon.input.value, catatan_struk: catatan.input.value, jam_ganti_hari: Number(jam.input.value) }, 'PUT');
      kabar('Pengaturan tersimpan.');
    } catch (x) {
      galat.textContent = x.message;
    }
  } }, nama.el, alamat.el, telepon.el, catatan.el, jam.el, galat, h('button', { class: 'tb utama' }, 'Simpan')))];
}

// ---------- Kerangka ----------
const HALAMAN = { beranda: ['Beranda', beranda], menu: ['Menu', menu], promo: ['Promo', promo], inventaris: ['Inventaris', inventaris], laporan: ['Laporan', laporan], transaksi: ['Transaksi', transaksi], pengguna: ['Pengguna', pengguna], perangkat: ['Perangkat', perangkat], pengaturan: ['Pengaturan', pengaturan] };
const kini = () => (HALAMAN[location.hash.slice(1)] ? location.hash.slice(1) : 'beranda');
let utama;
let urutan = 0;

function kerangka() {
  utama = h('main', { id: 'utama' });
  akar.replaceChildren(h('div', { class: 'kerangka' }, h('aside', null, h('nav', { 'aria-label': 'Menu utama' }, Object.entries(HALAMAN).map(([id, [n]]) => h('a', { href: `#${id}`, 'data-hal': id }, n))),
    h('div', { class: 'akun' }, h('span', null, saya.nama), tombol('Keluar', async () => {
      await kirim('/keluar').catch(() => {});
      saya = null;
      layarMasuk();
    }, 'polos'))), utama));
  buka();
}
async function buka() {
  if (!saya) return;
  const id = kini();
  const nomor = ++urutan;
  document.querySelectorAll('[data-hal]').forEach((a) => (a.dataset.hal === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = `${HALAMAN[id][0]} - Portal Admin Kasir`;
  let isi;
  try {
    isi = await HALAMAN[id][1]();
  } catch (e) {
    isi = [h('h1', null, HALAMAN[id][0]), h('p', { class: 'peringatan' }, e.message), tombol('Coba lagi', buka)];
  }
  if (nomor === urutan && saya) utama.replaceChildren(h('div', { class: 'halaman' }, isi));
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); buka(); });

try {
  saya = await api('/saya');
  kerangka();
} catch {
  layarMasuk();
}
