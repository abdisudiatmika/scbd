// Membuat akun admin pertama, atau mengganti sandi dan PIN admin yang lupa.
// Data dibaca dari input: username, nama, sandi, PIN, masing-masing satu baris.
import { cek, hashRahasia } from './alat.js';
import { buatDb } from './db.js';

let masukan = '';
for await (const b of process.stdin) masukan += b;
const [username, nama, sandi, pin] = masukan.split(/\r?\n/);
const db = buatDb(process.env.DATABASE_URL);
try {
  const nilai = [
    cek.teks(username, 'Nama pengguna', { maks: 50 }).toLowerCase(), cek.teks(nama, 'Nama', { maks: 40 }),
    await hashRahasia(cek.sandi(sandi)), await hashRahasia(cek.pin(pin)),
  ];
  await db.migrasi();
  const { rows } = await db.query(
    `INSERT INTO pengguna (username, nama, peran, sandi_hash, pin_hash) VALUES ($1, $2, 'admin', $3, $4)
     ON CONFLICT (username) DO UPDATE SET nama = $2, peran = 'admin', sandi_hash = $3, pin_hash = $4, aktif = true,
       pin_versi = pengguna.pin_versi + 1 RETURNING id`, nilai);
  await db.query('DELETE FROM sesi WHERE pengguna_id = $1', [rows[0].id]);
  console.log(`Akun admin "${nilai[0]}" siap dipakai.`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await db.tutup();
}
