#!/usr/bin/env bash
# Genera dist/classificat-portable/ per al SO on s'executa (Mac, Linux o Git Bash a Windows).
# El binari de better-sqlite3 i el Node inclòs són d'AQUEST sistema: cal executar-ho a cada SO.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="dist/classificat-portable"

npm ci
npm run build

rm -rf "$OUT"; mkdir -p "$OUT/app" "$OUT/node"
cp -r .next/standalone/. "$OUT/app/"
mkdir -p "$OUT/app/.next"; cp -r .next/static "$OUT/app/.next/static"
cp -r public "$OUT/app/public"
mkdir -p "$OUT/app/db"; cp -r db/migrations "$OUT/app/db/migrations"   # les migracions es llegeixen en arrencar
rm -rf "$OUT/app/.data" "$OUT/app/dades"

NODE_BIN="$(command -v node)"
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) cp "$NODE_BIN" "$OUT/node/node.exe"; cp launcher/iniciar.bat "$OUT/" ;;
  *) mkdir -p "$OUT/node/bin"; cp "$NODE_BIN" "$OUT/node/bin/node"; cp launcher/iniciar.sh "$OUT/"; chmod +x "$OUT/iniciar.sh" ;;
esac
echo "Llest: $OUT  (comprimeix-la i passa-la)"
