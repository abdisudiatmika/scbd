import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cek } from './alat.js';
import rutePerangkat from './perangkat.js';
import rutePortal from './portal.js';

/** Alamat halaman di dalam APK. Halaman lain tidak boleh memanggil API perangkat. */
export const ASAL_APLIKASI = 'https://kasir.aplikasi.internal';

export async function buatAplikasi({ db, kukiAman = true, log = true, dirUnduh = '/unduh' }) {
  const app = Fastify({ logger: log, bodyLimit: 256 * 1024 });
  await app.register(fastifyCookie);

  app.addHook('onRequest', async (req, res) => {
    res.headers({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
      'content-security-policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    if (req.url.startsWith('/api/')) res.header('cache-control', 'no-store');
    if (req.url.startsWith('/api/perangkat/') && req.headers.origin === ASAL_APLIKASI) {
      res.headers({ 'access-control-allow-origin': ASAL_APLIKASI, vary: 'Origin' });
      if (req.method === 'OPTIONS') {
        return res.headers({
          'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '7200',
        }).code(204).send();
      }
    }
  });

  app.setErrorHandler((e, req, res) => {
    let status = e.statusCode || 500;
    let pesan = e.message;
    if (e.code === '23505') [status, pesan] = [409, e.constraint === 'promo_kode_unik' ? 'Kode promo itu sudah ada.' : 'Nama itu sudah dipakai.'];
    else if (e.code === '23503') [status, pesan] = [400, 'Data yang dirujuk tidak ditemukan.'];
    else if (status >= 500) {
      req.log.error(e);
      pesan = 'Ada gangguan di server. Coba lagi sebentar.';
    } else if (e.code?.startsWith('FST_')) pesan = status === 413 ? 'Data terlalu besar.' : 'Permintaan tidak valid.';
    res.code(status).send({ pesan });
  });

  app.options('/api/perangkat/*', async (_req, res) => res.code(204).send());
  app.get('/api/sehat', async () => {
    await db.query('SELECT 1');
    return { ok: true, aplikasi: 'kasir-lalapan' };
  });
  app.get('/api/foto/:id', async (req, res) => {
    const f = (await db.query('SELECT foto FROM menu WHERE id = $1', [cek.uuid(req.params.id, 'Foto')])).rows[0]?.foto;
    if (!f) return res.code(404).send({ pesan: 'Foto tidak ada.' });
    return res.type('image/jpeg').header('cache-control', 'public, max-age=31536000, immutable').send(f);
  });
  await app.register(rutePerangkat, { prefix: '/api/perangkat', db });
  await app.register(rutePortal, { prefix: '/api/portal', db, kukiAman });

  await app.register(fastifyStatic, { root: fileURLToPath(new URL('../portal/', import.meta.url)) });
  if (existsSync(dirUnduh)) await app.register(fastifyStatic, { root: dirUnduh, prefix: '/unduh/', decorateReply: false });
  return app;
}
