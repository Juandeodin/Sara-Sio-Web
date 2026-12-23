#!/bin/sh
set -e
# Las carpetas montadas desde CasaOS suelen crearse como root:
# se ajustan al usuario PUID:PGID (por defecto 1000, el de CasaOS) y se arranca sin privilegios.
PUID="${PUID:-1000}"
PGID="${PGID:-1000}"
mkdir -p "$DATA_DIR" "$MEDIA_DIR"
chown -R "$PUID:$PGID" "$DATA_DIR" "$MEDIA_DIR"
exec su-exec "$PUID:$PGID" "$@"
