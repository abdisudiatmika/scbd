CREATE TABLE pengaturan (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nama_warung text NOT NULL DEFAULT 'Warung Lalapan',
  alamat text NOT NULL DEFAULT '',
  telepon text NOT NULL DEFAULT '',
  catatan_struk text NOT NULL DEFAULT 'Terima kasih, selamat menikmati!',
  jam_ganti_hari integer NOT NULL DEFAULT 0 CHECK (jam_ganti_hari BETWEEN 0 AND 12)
);
INSERT INTO pengaturan (id) VALUES (1);

CREATE TABLE pengguna (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama text NOT NULL,
  username text UNIQUE,
  peran text NOT NULL CHECK (peran IN ('kasir', 'admin')),
  sandi_hash text,
  pin_hash text,
  pin_versi integer NOT NULL DEFAULT 1,
  aktif boolean NOT NULL DEFAULT true,
  dibuat timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sesi (
  token_hash text PRIMARY KEY,
  pengguna_id uuid NOT NULL REFERENCES pengguna(id) ON DELETE CASCADE,
  dibuat timestamptz NOT NULL DEFAULT now(),
  terakhir timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE perangkat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama text NOT NULL,
  kode text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  aktif boolean NOT NULL DEFAULT true,
  dibuat timestamptz NOT NULL DEFAULT now(),
  terakhir timestamptz
);

CREATE TABLE kode_pasang (
  kode_hash text PRIMARY KEY,
  nama text NOT NULL,
  kedaluwarsa timestamptz NOT NULL
);

CREATE TABLE kategori (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama text NOT NULL UNIQUE,
  urutan integer NOT NULL DEFAULT 0
);

CREATE TABLE menu (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama text NOT NULL,
  kategori_id uuid REFERENCES kategori(id) ON DELETE SET NULL,
  harga integer NOT NULL CHECK (harga >= 0),
  pilihan jsonb NOT NULL DEFAULT '[]',
  tersedia boolean NOT NULL DEFAULT true,
  aktif boolean NOT NULL DEFAULT true,
  foto bytea,
  foto_versi integer NOT NULL DEFAULT 0
);

CREATE TABLE barang (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama text NOT NULL,
  satuan text NOT NULL,
  minimum numeric(12,3) NOT NULL DEFAULT 0,
  stok numeric(12,3) NOT NULL DEFAULT 0,
  aktif boolean NOT NULL DEFAULT true
);

CREATE TABLE resep (
  menu_id uuid NOT NULL REFERENCES menu(id) ON DELETE CASCADE,
  barang_id uuid NOT NULL REFERENCES barang(id),
  jumlah numeric(12,3) NOT NULL CHECK (jumlah > 0),
  PRIMARY KEY (menu_id, barang_id)
);

CREATE TABLE shift (
  id uuid PRIMARY KEY,
  perangkat_id uuid NOT NULL REFERENCES perangkat(id),
  kasir_id uuid NOT NULL REFERENCES pengguna(id),
  buka timestamptz NOT NULL,
  tutup timestamptz,
  modal_awal integer NOT NULL CHECK (modal_awal >= 0),
  uang_akhir integer CHECK (uang_akhir >= 0),
  catatan text NOT NULL DEFAULT '',
  ditutup_oleh uuid REFERENCES pengguna(id),
  hari_usaha date NOT NULL
);

CREATE TABLE transaksi (
  id uuid PRIMARY KEY,
  nomor text NOT NULL,
  versi integer NOT NULL,
  perangkat_id uuid NOT NULL REFERENCES perangkat(id),
  kasir_id uuid NOT NULL REFERENCES pengguna(id),
  shift_id uuid NOT NULL REFERENCES shift(id),
  jenis text NOT NULL CHECK (jenis IN ('makan', 'bungkus')),
  meja text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('tersimpan', 'lunas', 'batal')),
  total integer NOT NULL,
  cara_bayar text CHECK (cara_bayar IN ('tunai', 'qris')),
  uang_diterima integer,
  waktu timestamptz NOT NULL,
  dibayar_pada timestamptz,
  hari_usaha date NOT NULL,
  batal_pada timestamptz,
  batal_oleh uuid REFERENCES pengguna(id),
  batal_alasan text,
  batal_shift_id uuid REFERENCES shift(id),
  diterima timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'lunas' OR (dibayar_pada IS NOT NULL AND cara_bayar IS NOT NULL)),
  CHECK (status <> 'batal' OR (batal_pada IS NOT NULL AND batal_alasan IS NOT NULL))
);
CREATE INDEX transaksi_hari ON transaksi (hari_usaha);
CREATE INDEX transaksi_shift ON transaksi (shift_id);
CREATE INDEX transaksi_batal_shift ON transaksi (batal_shift_id) WHERE batal_shift_id IS NOT NULL;

CREATE TABLE transaksi_item (
  transaksi_id uuid NOT NULL REFERENCES transaksi(id) ON DELETE CASCADE,
  urutan integer NOT NULL,
  menu_id uuid REFERENCES menu(id),
  nama text NOT NULL,
  harga integer NOT NULL,
  jumlah integer NOT NULL CHECK (jumlah > 0),
  pilihan jsonb NOT NULL DEFAULT '[]',
  catatan text NOT NULL DEFAULT '',
  PRIMARY KEY (transaksi_id, urutan)
);

CREATE TABLE gerakan_stok (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  barang_id uuid NOT NULL REFERENCES barang(id),
  jenis text NOT NULL CHECK (jenis IN ('masuk', 'rusak', 'opname', 'terjual', 'batal')),
  jumlah numeric(12,3) NOT NULL,
  harga_beli integer,
  alasan text NOT NULL DEFAULT '',
  pengguna_id uuid REFERENCES pengguna(id),
  transaksi_id uuid REFERENCES transaksi(id),
  waktu timestamptz NOT NULL DEFAULT now(),
  hari_usaha date NOT NULL
);
CREATE INDEX gerakan_barang ON gerakan_stok (barang_id, waktu DESC);
CREATE INDEX gerakan_hari ON gerakan_stok (hari_usaha);
CREATE INDEX gerakan_transaksi ON gerakan_stok (transaksi_id) WHERE transaksi_id IS NOT NULL;

CREATE TABLE jejak (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  waktu timestamptz NOT NULL DEFAULT now(),
  pengguna_id uuid REFERENCES pengguna(id),
  aksi text NOT NULL,
  rincian jsonb NOT NULL DEFAULT '{}'
);

-- Hari usaha dalam WITA. Penjualan sebelum jam pergantian masuk ke hari sebelumnya.
CREATE FUNCTION hari_usaha(t timestamptz) RETURNS date LANGUAGE sql STABLE AS $$
  SELECT ((t AT TIME ZONE 'Asia/Makassar') - make_interval(hours => jam_ganti_hari))::date FROM pengaturan WHERE id = 1
$$;

-- Kas seharusnya: modal + penjualan tunai shift ini - uang yang dikembalikan dari laci shift ini.
-- Transaksi yang dibatalkan setelah shift ditutup tidak mengubah hitungan shift itu.
CREATE VIEW shift_kas AS
SELECT s.*,
  s.modal_awal + s_tunai.jumlah - s_kembali.jumlah AS kas_seharusnya,
  s.uang_akhir - (s.modal_awal + s_tunai.jumlah - s_kembali.jumlah) AS selisih,
  s_tunai.jumlah AS tunai,
  s_qris.jumlah AS qris
FROM shift s
CROSS JOIN LATERAL (
  SELECT coalesce(sum(total), 0)::int AS jumlah FROM transaksi t
  WHERE t.shift_id = s.id AND t.cara_bayar = 'tunai' AND t.dibayar_pada IS NOT NULL
    AND (t.status = 'lunas' OR (s.tutup IS NOT NULL AND t.batal_pada > s.tutup))
) s_tunai
CROSS JOIN LATERAL (
  SELECT coalesce(sum(total), 0)::int AS jumlah FROM transaksi t
  WHERE t.shift_id = s.id AND t.cara_bayar = 'qris' AND t.dibayar_pada IS NOT NULL
    AND (t.status = 'lunas' OR (s.tutup IS NOT NULL AND t.batal_pada > s.tutup))
) s_qris
CROSS JOIN LATERAL (
  SELECT coalesce(sum(total), 0)::int AS jumlah FROM transaksi t
  WHERE t.batal_shift_id = s.id AND t.shift_id <> s.id AND t.cara_bayar = 'tunai' AND t.dibayar_pada IS NOT NULL
) s_kembali;
