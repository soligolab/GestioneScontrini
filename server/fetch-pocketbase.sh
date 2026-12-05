#!/usr/bin/env bash
# Scarica PocketBase nella versione fissata qui sotto e ne verifica lo SHA256.
# Uso: ./fetch-pocketbase.sh   (da qualsiasi cartella; il binario finisce accanto allo script)
set -euo pipefail

VERSION="0.40.6"
ARCH="linux_amd64"
# Dal file checksums.txt ufficiale della release
SHA256="0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f"

DIR="$(cd "$(dirname "$0")" && pwd)"
ZIP="$DIR/pocketbase.zip"
URL="https://github.com/pocketbase/pocketbase/releases/download/v${VERSION}/pocketbase_${VERSION}_${ARCH}.zip"

if [[ -x "$DIR/pocketbase" ]] && "$DIR/pocketbase" --version 2>/dev/null | grep -q "$VERSION"; then
  echo "PocketBase $VERSION già presente."
  exit 0
fi

echo "Scarico PocketBase $VERSION ($ARCH)…"
curl -fsSL -o "$ZIP" "$URL"
echo "$SHA256  $ZIP" | sha256sum -c --quiet -
if command -v unzip >/dev/null; then
  unzip -o -q "$ZIP" pocketbase -d "$DIR"
else
  python3 -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extract('pocketbase', sys.argv[2])" "$ZIP" "$DIR"
fi
chmod +x "$DIR/pocketbase"
rm -f "$ZIP"
"$DIR/pocketbase" --version
