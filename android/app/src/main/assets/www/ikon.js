// Ikon garis 24x24. Isinya tetap, tidak pernah memuat data dari luar.
const GAMBAR = {
  menu: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
  nota: '<path d="M5 3h14v18l-2.5-1.8L14 21l-2-1.8L10 21l-2.5-1.8L5 21z"/><path d="M9 8h6M9 12h6"/>',
  riwayat: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.5l3.5 2"/>',
  laci: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M15 14.5h2.5"/>',
  lainnya: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  cari: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  kunci: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  tunai: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  qris: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2.5v2.5M20 14v6h-3M14 20v-.01"/>',
  makanan: '<path d="M3 12h18a9 9 0 0 1-5.5 8h-7A9 9 0 0 1 3 12z"/><path d="M8.5 8.5c-1.5-1.5 1-2.5 0-4M13 8.5c-1.5-1.5 1-2.5 0-4"/>',
  minuman: '<path d="M6 8h12l-1.5 13h-9z"/><path d="M12 8l1.5-5H17M7 13h10"/>',
};
export function ikon(nama) {
  const el = document.createElement('span');
  el.className = 'ikon';
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GAMBAR[nama]}</svg>`;
  return el;
}
export const ikonKategori = (nama) => ikon(/minum|\bes\b|jus|teh|kopi/i.test(nama || '') ? 'minuman' : 'makanan');
