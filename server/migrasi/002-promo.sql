-- Promo tidak pernah dihapus, hanya dinonaktifkan, karena transaksi lama merujuk ke sini.
CREATE TABLE promo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode text NOT NULL CONSTRAINT promo_kode_unik UNIQUE,
  jenis text NOT NULL CHECK (jenis IN ('persen', 'rupiah')),
  nilai integer NOT NULL CHECK (nilai > 0),
  maks_potongan integer CHECK (maks_potongan > 0),
  min_belanja integer NOT NULL DEFAULT 0 CHECK (min_belanja >= 0),
  mulai date,
  sampai date,
  aktif boolean NOT NULL DEFAULT true,
  dibuat timestamptz NOT NULL DEFAULT now(),
  CHECK (jenis <> 'persen' OR nilai <= 100),
  CHECK (sampai >= mulai)
);

-- total adalah jumlah yang dibayar pelanggan, yaitu setelah potongan.
ALTER TABLE transaksi
  ADD COLUMN promo_id uuid REFERENCES promo(id),
  ADD COLUMN promo_kode text,
  ADD COLUMN potongan integer NOT NULL DEFAULT 0 CHECK (potongan >= 0);
CREATE INDEX transaksi_promo ON transaksi (promo_id) WHERE promo_id IS NOT NULL;
