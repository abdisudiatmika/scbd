import { setTimeout as tunggu } from 'node:timers/promises';
import { buatAplikasi } from './aplikasi.js';
import { buatDb } from './db.js';

const db = buatDb(process.env.DATABASE_URL);
for (let n = 1; ; n++) {
  try {
    await db.migrasi();
    break;
  } catch (e) {
    if (n >= 15 || !['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', '57P03'].includes(e.code)) throw e;
    console.log('Menunggu database...');
    await tunggu(2000);
  }
}
const app = await buatAplikasi({ db, kukiAman: process.env.KUKI_TANPA_HTTPS !== '1' });
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT || 3000) });
for (const s of ['SIGINT', 'SIGTERM']) {
  process.on(s, async () => {
    await app.close();
    await db.tutup();
    process.exit(0);
  });
}
