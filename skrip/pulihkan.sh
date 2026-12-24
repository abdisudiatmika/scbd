#!/usr/bin/env bash
# Mengganti isi database dengan berkas cadangan. Contoh: ./skrip/pulihkan.sh cadangan/kasir-20261224-0300.dump
set -euo pipefail
cd "$(dirname "$0")/.."
berkas=${1:?Sebutkan berkas cadangannya, misalnya cadangan/kasir-20261224-0300.dump}
nama=$(basename "$berkas")
[ -f "cadangan/$nama" ] || { echo "Berkas cadangan/$nama tidak ada."; exit 1; }
echo "Semua data sekarang akan diganti dengan isi $nama."
read -rp 'Ketik PULIHKAN untuk melanjutkan: ' jawab
[ "$jawab" = PULIHKAN ] || { echo 'Dibatalkan.'; exit 1; }
echo 'Mencadangkan keadaan sekarang lebih dulu...'
docker compose exec -T cadangan sh /cadangkan.sh
docker compose stop app
docker compose exec -T cadangan pg_restore --clean --if-exists --single-transaction --no-owner -d kasir "/cadangan/$nama"
docker compose start app
echo 'Selesai. Data sudah dipulihkan.'
