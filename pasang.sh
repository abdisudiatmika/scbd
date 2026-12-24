#!/usr/bin/env bash
# Memasang atau memperbarui server kasir di mini PC. Aman dijalankan berulang.
set -euo pipefail
cd "$(dirname "$0")"

if ! docker compose version >/dev/null 2>&1; then
  echo 'Docker belum terpasang, atau akun ini belum boleh memakainya.'
  echo 'Panduan: https://docs.docker.com/engine/install/ lalu jalankan: sudo usermod -aG docker "$USER" dan masuk ulang.'
  exit 1
fi

if [ ! -f .env ]; then
  read -rp 'Token Cloudflare Tunnel (kosongkan untuk uji coba di jaringan lokal): ' token
  umask 077
  {
    echo "DB_SANDI=$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')"
    echo "TUNNEL_TOKEN=$token"
    if [ -n "$token" ]; then
      echo 'COMPOSE_PROFILES=tunnel'
    else
      echo 'ALAMAT_LOKAL=0.0.0.0'
      echo 'KUKI_TANPA_HTTPS=1'
    fi
  } > .env
  umask 022
fi

mkdir -p cadangan unduh
chmod 700 cadangan
docker compose up -d --build --wait db app
docker compose up -d

jumlah_admin=$(docker compose exec -T db psql -U kasir -d kasir -tAc "SELECT count(*) FROM pengguna WHERE peran = 'admin' AND aktif" </dev/null)
if [ "$jumlah_admin" = 0 ]; then
  echo
  echo 'Buat akun admin pertama.'
  until
    read -rp 'Nama pengguna: ' pengguna || exit 1
    read -rp 'Nama lengkap: ' nama
    read -rsp 'Kata sandi (minimal 10 karakter): ' sandi; echo
    read -rsp 'PIN 6 angka untuk tablet: ' pin; echo
    printf '%s\n%s\n%s\n%s\n' "$pengguna" "$nama" "$sandi" "$pin" | docker compose exec -T app node src/buat-admin.js
  do echo 'Coba lagi.'; done
fi

echo
echo 'Server kasir berjalan.'
if grep -q '^TUNNEL_TOKEN=.' .env; then
  echo 'Buka portal lewat alamat yang Anda atur di Cloudflare.'
else
  echo "Mode uji coba. Buka http://$(hostname -I | awk '{print $1}'):3000 dari perangkat di jaringan yang sama."
fi
