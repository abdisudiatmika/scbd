export const rp = (n) => (n < 0 ? '-' : '') + 'Rp' + String(Math.abs(Math.round(n || 0))).replace(/\B(?=(\d{3})+$)/g, '.');

/** Membuat elemen. Teks selalu menjadi text node, jadi isi dari server tidak pernah dibaca sebagai HTML. */
export function h(tag, atribut, ...anak) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(atribut || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const tambah = (a) => {
    if (Array.isArray(a)) a.forEach(tambah);
    else if (a !== null && a !== undefined && a !== false) el.append(a.nodeType ? a : String(a));
  };
  anak.forEach(tambah);
  return el;
}

export function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const s = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

const WITA = 8 * 3600000;
const dua = (n) => String(n).padStart(2, '0');
/** Jam dinding WITA, tidak bergantung pada zona waktu yang disetel di tablet. */
const wita = (t) => new Date(new Date(t).getTime() + WITA);
export const jamWita = (t) => `${dua(wita(t).getUTCHours())}.${dua(wita(t).getUTCMinutes())}`;
export const tanggalWita = (t) => `${dua(wita(t).getUTCDate())}/${dua(wita(t).getUTCMonth() + 1)}/${wita(t).getUTCFullYear()}`;
export const hariUsaha = (t, jamGanti) => new Date(new Date(t).getTime() + WITA - (jamGanti || 0) * 3600000).toISOString().slice(0, 10);
