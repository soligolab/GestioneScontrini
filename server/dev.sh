#!/usr/bin/env bash
# Avvia PocketBase in locale per lo sviluppo (http://127.0.0.1:8090, pannello su /_/).
# Dati in server/pb_data (ignorata da git). L'interfaccia web in sviluppo gira con `pnpm dev` in web/.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
"$DIR/fetch-pocketbase.sh" >/dev/null
exec "$DIR/pocketbase" serve \
  --dev \
  --http 127.0.0.1:8090 \
  --dir "$DIR/pb_data" \
  --migrationsDir "$DIR/pb_migrations" \
  --hooksDir "$DIR/pb_hooks" \
  --publicDir "$DIR/pb_public" \
  "$@"
