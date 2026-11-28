#!/bin/sh
set -e

DIR="${UPLOADS_DIR:-/app/uploads}"
mkdir -p "$DIR"

if [ "$(id -u)" = "0" ]; then
  chown -R app:app "$DIR" 2>/dev/null || echo "aviso: nao foi possivel ajustar o dono de $DIR"
  exec su-exec app "$@"
fi

exec "$@"
