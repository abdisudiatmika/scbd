#!/bin/sh
# Mencadangkan database ke /cadangan dan menyimpannya 30 hari. "terus": ulangi setiap 24 jam.
set -u
umask 022
cadangkan() {
  nama="kasir-$(date -u -d "@$(($(date +%s) + 28800))" +%Y%m%d-%H%M).dump"
  if pg_dump -Fc -f "/cadangan/$nama.sementara" && pg_restore -l "/cadangan/$nama.sementara" >/dev/null; then
    mv "/cadangan/$nama.sementara" "/cadangan/$nama"
    find /cadangan -name 'kasir-*.dump' -mtime +30 -delete
    echo "Cadangan dibuat: $nama"
  else
    rm -f "/cadangan/$nama.sementara"
    echo "GAGAL membuat cadangan" >&2
    return 1
  fi
}
if [ "${1:-}" = terus ]; then
  while :; do
    if cadangkan; then sleep 86400; else sleep 600; fi
  done
else
  cadangkan
fi
