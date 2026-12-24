import PDFDocument from 'pdfkit';
import writeXlsx from 'write-excel-file/node';

const rp = (n) => (n < 0 ? '-' : '') + 'Rp' + Math.abs(Math.round(n)).toLocaleString('id-ID');
const angka = (n) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 3 });
const tgl = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const jam = (d) => (d ? new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Makassar' }) : '-');

// Kolom: [judul, jenis, bobot lebar]. Jenis: teks, rp, atau angka.
const TERLARIS = (rows) => ({
  judul: 'Menu terlaris', kolom: [['Menu', 'teks', 4], ['Terjual', 'angka', 1.5], ['Sebelum promo', 'rp', 2]], baris: rows.map((m) => [m.nama, m.jumlah, m.omzet]),
});
const PROMO = (rows) => ({
  judul: 'Promo terpakai', kolom: [['Kode', 'teks', 3], ['Dipakai', 'angka', 1.5], ['Potongan', 'rp', 2], ['Omzet', 'rp', 2]], baris: rows.map((p) => [p.kode, p.jumlah, p.potongan, p.omzet]),
});
const RINGKASAN = (baris) => ({ judul: 'Ringkasan', kolom: [['Keterangan', 'teks', 4], ['Nilai', 'rp', 2]], baris });

export const tabelHarian = (d) => ({
  judul: 'Laporan Harian', periode: tgl(d.tanggal),
  bagian: [
    RINGKASAN([['Omzet', d.omzet], ['Tunai', d.tunai], ['QRIS', d.qris], ['Potongan promo', d.potongan]]),
    { judul: 'Jumlah transaksi', kolom: [['Keterangan', 'teks', 4], ['Jumlah', 'angka', 2]], baris: [['Lunas', d.jumlah], ['Dibatalkan', d.pembatalan.length]] },
    TERLARIS(d.terlaris),
    PROMO(d.promo),
    {
      judul: 'Shift dan kas', kolom: [['Kasir', 'teks', 2], ['Buka', 'teks', 1], ['Tutup', 'teks', 1], ['Modal', 'rp', 1.6], ['Seharusnya', 'rp', 1.8], ['Di laci', 'rp', 1.8], ['Selisih', 'rp', 1.6]],
      baris: d.shift.map((s) => [s.kasir, jam(s.buka), jam(s.tutup), s.modal_awal, s.kas_seharusnya, s.uang_akhir, s.selisih]),
    },
    {
      judul: 'Pembatalan', kolom: [['Nomor', 'teks', 1.6], ['Jam', 'teks', 1], ['Oleh', 'teks', 1.5], ['Alasan', 'teks', 3], ['Total', 'rp', 1.5]],
      baris: d.pembatalan.map((b) => [b.nomor, jam(b.batal_pada), b.oleh || '-', b.batal_alasan, b.total]),
    },
  ],
});
export const tabelMingguan = (d) => ({
  judul: 'Laporan Mingguan', periode: `${tgl(d.mulai)} sampai ${tgl(d.akhir)}`,
  bagian: [
    RINGKASAN([['Omzet minggu ini', d.omzet], ['Omzet minggu sebelumnya', d.minggu_lalu.omzet], ['Selisih', d.omzet - d.minggu_lalu.omzet], ['Tunai', d.tunai], ['QRIS', d.qris], ['Potongan promo', d.potongan]]),
    { judul: 'Omzet per hari', kolom: [['Hari', 'teks', 4], ['Transaksi', 'angka', 1.5], ['Omzet', 'rp', 2]], baris: d.per_hari.map((h) => [tgl(h.tanggal), h.jumlah, h.omzet]) },
    TERLARIS(d.terlaris),
    PROMO(d.promo),
    { judul: 'Jam ramai', kolom: [['Jam', 'teks', 4], ['Transaksi', 'angka', 1.5], ['Omzet', 'rp', 2]], baris: d.per_jam.map((j) => [`${String(j.jam).padStart(2, '0')}.00 - ${String(j.jam).padStart(2, '0')}.59`, j.jumlah, j.omzet]) },
  ],
});
export const tabelStok = (d) => ({
  judul: 'Laporan Stok', periode: d.dari === d.sampai ? tgl(d.dari) : `${tgl(d.dari)} sampai ${tgl(d.sampai)}`,
  bagian: [{
    judul: 'Barang', kolom: [['Barang', 'teks', 2.4], ['Satuan', 'teks', 1.2], ['Masuk', 'angka', 1.1], ['Terpakai', 'angka', 1.2], ['Rusak', 'angka', 1.1], ['Opname', 'angka', 1.1], ['Sisa kini', 'angka', 1.2], ['Belanja', 'rp', 1.6], ['Status', 'teks', 1.2]],
    baris: d.barang.map((b) => [b.nama, b.satuan, b.masuk, b.terpakai, b.rusak, b.penyesuaian, b.stok, b.belanja, b.menipis ? 'Menipis' : 'Cukup']),
  }],
});

export function keXlsx(warung, isi) {
  const lebar = Math.max(...isi.bagian.map((b) => b.kolom.length));
  return writeXlsx(isi.bagian.map((b) => ({
    sheet: b.judul.slice(0, 31),
    columns: Array.from({ length: lebar }, (_, i) => ({ width: i === 0 ? 30 : 16 })),
    data: [
      [{ value: `${warung.nama_warung} - ${isi.judul}`, fontWeight: 'bold', fontSize: 13 }],
      [{ value: isi.periode }],
      [],
      b.kolom.map(([nama, jenis]) => ({ value: nama, fontWeight: 'bold', backgroundColor: '#fbe6d3', align: jenis === 'teks' ? 'left' : 'right' })),
      ...b.baris.map((r) => r.map((v, i) => {
        if (v === null || v === undefined) return null;
        const jenis = b.kolom[i][1];
        if (jenis === 'teks') return { value: String(v), type: String };
        return { value: v, type: Number, format: jenis === 'rp' ? '"Rp"#,##0' : '#,##0.###' };
      })),
    ],
  }))).toBuffer();
}

export function kePdf(warung, isi) {
  return new Promise((selesai, gagal) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: `${isi.judul} ${isi.periode}` } });
    const potongan = [];
    doc.on('data', (c) => potongan.push(c)).on('end', () => selesai(Buffer.concat(potongan))).on('error', gagal);
    const kiri = 40;
    const lebar = doc.page.width - 80;
    const bawah = doc.page.height - 60;
    doc.font('Helvetica-Bold').fontSize(17).fillColor('#5a3117').text(warung.nama_warung);
    if (warung.alamat) doc.font('Helvetica').fontSize(9).fillColor('#6f5a4c').text(warung.alamat);
    doc.moveDown(0.6).font('Helvetica-Bold').fontSize(13).fillColor('#2b1a10').text(isi.judul);
    doc.font('Helvetica').fontSize(10).text(isi.periode);

    for (const b of isi.bagian) {
      const bobot = b.kolom.reduce((n, k) => n + k[2], 0);
      const w = b.kolom.map((k) => (k[2] / bobot) * lebar);
      const baris = (isiBaris, tebal) => {
        doc.font(tebal ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
        const teks = isiBaris.map((v, i) => {
          if (v === null || v === undefined) return '-';
          return tebal || b.kolom[i][1] === 'teks' ? String(v) : b.kolom[i][1] === 'rp' ? rp(v) : angka(v);
        });
        const tinggi = Math.max(...teks.map((t, i) => doc.heightOfString(t, { width: w[i] - 8 }))) + 8;
        if (doc.y + tinggi > bawah) {
          doc.addPage();
          if (!tebal) baris(b.kolom.map((k) => k[0]), true);
        }
        const y = doc.y;
        if (tebal) doc.rect(kiri, y, lebar, tinggi).fill('#fbe6d3');
        doc.font(tebal ? 'Helvetica-Bold' : 'Helvetica').fillColor('#2b1a10');
        let x = kiri;
        teks.forEach((t, i) => {
          doc.text(t, x + 4, y + 4, { width: w[i] - 8, align: b.kolom[i][1] === 'teks' ? 'left' : 'right' });
          x += w[i];
        });
        doc.moveTo(kiri, y + tinggi).lineTo(kiri + lebar, y + tinggi).lineWidth(0.5).strokeColor('#e8dcd1').stroke();
        doc.x = kiri;
        doc.y = y + tinggi;
      };
      if (doc.y + 70 > bawah) doc.addPage();
      doc.moveDown(1.2).font('Helvetica-Bold').fontSize(11).fillColor('#5a3117').text(b.judul, kiri);
      doc.moveDown(0.3);
      baris(b.kolom.map((k) => k[0]), true);
      if (b.baris.length) b.baris.forEach((r) => baris(r, false));
      else doc.moveDown(0.4).font('Helvetica').fontSize(9).fillColor('#6f5a4c').text('Tidak ada data.', kiri + 4);
    }
    const hal = doc.bufferedPageRange();
    for (let i = 0; i < hal.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(8).fillColor('#6f5a4c').text(`Halaman ${i + 1} dari ${hal.count}`, kiri, doc.page.height - 36, { width: lebar, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}
