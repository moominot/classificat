#!/usr/bin/env bash
# Llançador de Classificat (Mac / Linux).
# Estructura esperada: iniciar.sh, app/ (server.js), node/ (opcional), dades/ (es crea).
set -u
cd "$(dirname "$0")"
ROOT="$(pwd)"
if [ ! -f "$ROOT/app/server.js" ]; then
  echo "No es troba la carpeta app/: això sembla el CODI FONT, no el paquet."
  echo "Descarrega el fitxer classificat-<sistema>.tar.gz de la pàgina de Releases i executa'l d'allà."
  exit 1
fi
DATA_DIR="$ROOT/dades"
mkdir -p "$DATA_DIR"

NODE="node"
[ -x "$ROOT/node/bin/node" ] && NODE="$ROOT/node/bin/node"
[ -x "$ROOT/node/node" ] && NODE="$ROOT/node/node"
command -v "$NODE" >/dev/null 2>&1 || [ -x "$NODE" ] || { echo "No s'ha trobat Node.js (https://nodejs.org)."; exit 1; }

echo "=== Classificat ==="
echo

# ── Base de dades ────────────────────────────────────────────────────────────
NEW_DB=0
if [ -f "$DATA_DIR/classificat.db" ]; then
  echo "Ja hi ha una base de dades."
  echo "  1) Continuar amb l'actual"
  echo "  2) Importar-ne una d'un altre fitxer (es fa còpia de l'actual)"
  echo "  3) Començar de zero (es fa còpia de l'actual)"
  read -rp "Tria [1]: " opt; opt="${opt:-1}"
else
  echo "No hi ha cap base de dades."
  echo "  2) Importar-ne una d'un fitxer existent"
  echo "  3) Crear-ne una de nova"
  read -rp "Tria [3]: " opt; opt="${opt:-3}"
fi

case "$opt" in
  2)
    read -rp "Ruta del fitxer .db (pots arrossegar-lo aquí): " f
    f="${f%\"}"; f="${f#\"}"; f="${f%\'}"; f="${f#\'}"; f="${f/#\~/$HOME}"
    [ -f "$f" ] || { echo "No existeix: $f"; exit 1; }
    cp "$f" "$DATA_DIR/import-pendent.db"   # l'app el valida i l'aplica en arrencar
    echo "Importació preparada (si no és vàlida, l'app manté l'actual i ho indica al log)."
    [ -f "$DATA_DIR/classificat.db" ] || NEW_DB=0
    ;;
  3)
    if [ -f "$DATA_DIR/classificat.db" ]; then
      mkdir -p "$DATA_DIR/backups"
      mv "$DATA_DIR/classificat.db" "$DATA_DIR/backups/abans-de-zero-$(date +%Y%m%d-%H%M%S).db"
      rm -f "$DATA_DIR"/classificat.db-wal "$DATA_DIR"/classificat.db-shm
    fi
    NEW_DB=1
    ;;
esac

if [ "$NEW_DB" = 1 ]; then
  read -rsp "Contrasenya per a l'usuari 'admin' (superadmin): " pw; echo
  [ -n "$pw" ] || { echo "La contrasenya no pot ser buida."; exit 1; }
  export SUPERADMIN_PASSWORD="$pw"
fi

# ── Secret de sessió (es genera un cop i es conserva) ───────────────────────
if [ ! -s "$DATA_DIR/session.secret" ]; then
  "$NODE" -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > "$DATA_DIR/session.secret"
  chmod 600 "$DATA_DIR/session.secret"
fi
export SESSION_SECRET="$(cat "$DATA_DIR/session.secret")"

# ── Port i xarxa ─────────────────────────────────────────────────────────────
read -rp "Port [3000]: " PORT; PORT="${PORT:-3000}"
export PORT HOSTNAME=0.0.0.0 NODE_ENV=production DATA_DIR COOKIE_SECURE=false

# ── Tallafoc ─────────────────────────────────────────────────────────────────
if [ "$(uname)" = Linux ] && command -v ufw >/dev/null 2>&1; then
  read -rp "Obrir el port $PORT al tallafoc (ufw, cal sudo)? [s/N]: " fw
  [[ "$fw" =~ ^[sSyY]$ ]] && sudo ufw allow "$PORT"/tcp
elif [ "$(uname)" = Darwin ]; then
  echo "(macOS) Si surt «Vols permetre connexions entrants?», accepta-ho."
fi

# ── Adreces ──────────────────────────────────────────────────────────────────
echo
echo "Obre des d'aquest ordinador:  http://localhost:$PORT"
if [ "$(uname)" = Darwin ]; then
  IPS="$(ipconfig getifaddr en0 2>/dev/null; ipconfig getifaddr en1 2>/dev/null)"
else
  IPS="$(hostname -I 2>/dev/null)"
fi
for ip in $IPS; do echo "Des d'altres dispositius:     http://$ip:$PORT"; done
echo "(Atura el servidor amb Ctrl+C)"
echo

cd "$ROOT/app"
exec "$NODE" server.js
