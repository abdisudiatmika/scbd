import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';

pg.types.setTypeParser(1700, Number); // numeric
pg.types.setTypeParser(20, Number); // bigint
pg.types.setTypeParser(1082, (v) => v); // date tetap YYYY-MM-DD

export function buatDb(url) {
  const kolam = new pg.Pool({ connectionString: url, max: 10 });
  kolam.on('error', (e) => console.error('Koneksi database terputus:', e.message));

  async function transaksi(fn) {
    const k = await kolam.connect();
    try {
      await k.query('BEGIN');
      const hasil = await fn(k);
      await k.query('COMMIT');
      return hasil;
    } catch (e) {
      await k.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      k.release();
    }
  }

  async function migrasi() {
    const dir = new URL('../migrasi/', import.meta.url);
    const berkas = (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort();
    await transaksi(async (k) => {
      await k.query('SELECT pg_advisory_xact_lock(727274)');
      await k.query('CREATE TABLE IF NOT EXISTS migrasi (nama text PRIMARY KEY, waktu timestamptz NOT NULL DEFAULT now())');
      const sudah = new Set((await k.query('SELECT nama FROM migrasi')).rows.map((r) => r.nama));
      for (const nama of berkas) {
        if (sudah.has(nama)) continue;
        await k.query(await readFile(new URL(nama, dir), 'utf8'));
        await k.query('INSERT INTO migrasi (nama) VALUES ($1)', [nama]);
      }
    });
  }

  return { query: (...a) => kolam.query(...a), transaksi, migrasi, tutup: () => kolam.end() };
}
