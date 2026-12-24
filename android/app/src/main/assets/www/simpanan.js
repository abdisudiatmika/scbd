// Di APK, data disimpan di SQLite lewat jembatan Android. Di browser (untuk uji coba) memakai localStorage.
const asli = window.Android;
const AWALAN = 'kasir:';

export const simpanan = {
  baca(kunci) {
    const s = asli ? asli.baca(kunci) : localStorage.getItem(AWALAN + kunci);
    return s ? JSON.parse(s) : null;
  },
  tulis(kunci, nilai) {
    const s = JSON.stringify(nilai);
    if (asli) {
      if (!asli.simpan(kunci, s)) throw new Error('Penyimpanan tablet penuh atau rusak. Data belum tersimpan.');
    } else localStorage.setItem(AWALAN + kunci, s);
  },
  hapus(kunci) {
    if (asli) asli.hapus(kunci);
    else localStorage.removeItem(AWALAN + kunci);
  },
  semua(awalan) {
    if (asli) return JSON.parse(asli.semua(awalan)).map((s) => JSON.parse(s));
    return Object.keys(localStorage).filter((k) => k.startsWith(AWALAN + awalan)).map((k) => JSON.parse(localStorage.getItem(k)));
  },
};
