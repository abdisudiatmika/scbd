import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

export class Galat extends Error {
  constructor(status, pesan) {
    super(pesan);
    this.statusCode = status;
  }
}
const salah = (pesan) => new Galat(400, pesan);

export const cek = {
  teks(v, nama, { maks = 100, kosong = false } = {}) {
    if (v === undefined || v === null) v = '';
    if (typeof v !== 'string') throw salah(`${nama} tidak valid.`);
    v = v.trim();
    if (!v && !kosong) throw salah(`${nama} wajib diisi.`);
    if (v.length > maks) throw salah(`${nama} paling panjang ${maks} huruf.`);
    return v;
  },
  bulat(v, nama, { min = 0, maks = 1_000_000_000 } = {}) {
    if (!Number.isInteger(v) || v < min || v > maks) throw salah(`${nama} harus angka bulat ${min} atau lebih.`);
    return v;
  },
  angka(v, nama, { min = 0, maks = 100_000_000 } = {}) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > maks) throw salah(`${nama} harus angka ${min} atau lebih.`);
    return Math.round(v * 1000) / 1000;
  },
  uuid(v, nama) {
    if (typeof v !== 'string' || !/^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v)) throw salah(`${nama} tidak valid.`);
    return v.toLowerCase();
  },
  pilih(v, daftar, nama) {
    if (!daftar.includes(v)) throw salah(`${nama} tidak valid.`);
    return v;
  },
  waktu(v, nama) {
    const d = new Date(typeof v === 'string' ? v : NaN);
    if (Number.isNaN(d.getTime())) throw salah(`${nama} tidak valid.`);
    return new Date(Math.min(d.getTime(), Date.now()));
  },
  tanggal(v, nama) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || new Date(v + 'T00:00:00Z').toJSON()?.slice(0, 10) !== v) throw salah(`${nama} tidak valid.`);
    return v;
  },
  pin(v) {
    if (typeof v !== 'string' || !/^\d{6}$/.test(v)) throw salah('PIN harus 6 angka.');
    return v;
  },
  sandi(v) {
    if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw salah('Kata sandi minimal 10 karakter.');
    return v;
  },
  larik(v, nama, maks) {
    if (!Array.isArray(v) || v.length > maks) throw salah(`${nama} tidak valid.`);
    return v;
  },
};

export async function hashRahasia(teks) {
  const garam = randomBytes(16);
  const h = await scryptAsync(teks, garam, 32);
  return `${garam.toString('base64')}:${h.toString('base64')}`;
}

const HASH_PALSU = await hashRahasia(randomBytes(12).toString('hex'));

/** Selalu menghitung hash, supaya lama jawaban tidak membocorkan akun mana yang ada. */
export async function cocokRahasia(teks, simpanan) {
  const [garam, h] = (simpanan || HASH_PALSU).split(':');
  const hasil = await scryptAsync(String(teks), Buffer.from(garam, 'base64'), 32);
  return timingSafeEqual(hasil, Buffer.from(h, 'base64')) && Boolean(simpanan);
}

export const buatToken = () => randomBytes(32).toString('base64url');
export const sidik = (teks) => createHash('sha256').update(teks).digest('hex');

const HURUF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const buatKode = () => Array.from({ length: 8 }, () => HURUF[randomInt(HURUF.length)]).join('');

/** Pembatas percobaan gagal, disimpan di memori. */
export class Pembatas {
  constructor(maks, menit) {
    this.maks = maks;
    this.masa = menit * 60_000;
    this.data = new Map();
  }
  periksa(kunci) {
    const d = this.data.get(kunci);
    if (d && d.sampai > Date.now() && d.jumlah >= this.maks) {
      throw new Galat(429, `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((d.sampai - Date.now()) / 60_000)} menit.`);
    }
  }
  gagal(kunci) {
    const kini = Date.now();
    if (this.data.size > 5000) for (const [k, d] of this.data) if (d.sampai <= kini) this.data.delete(k);
    const d = this.data.get(kunci);
    if (d && d.sampai > kini) d.jumlah++;
    else this.data.set(kunci, { jumlah: 1, sampai: kini + this.masa });
  }
  berhasil(kunci) {
    this.data.delete(kunci);
  }
}

export const alamatIp = (req) => String(req.headers['cf-connecting-ip'] || req.ip).slice(0, 64);
export const catatJejak = (k, penggunaId, aksi, rincian) =>
  k.query('INSERT INTO jejak (pengguna_id, aksi, rincian) VALUES ($1, $2, $3)', [penggunaId, aksi, JSON.stringify(rincian)]);
