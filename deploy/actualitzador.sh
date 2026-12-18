#!/usr/bin/env bash
# Actualitzador de Classificat (s'executa al SERVIDOR, no dins el contenidor).
#
# L'aplicació demana l'actualització creant data/actualitzar.flag (botó del
# superadmin a «Servidor»). Aquest script l'executa una unitat systemd que
# vigila el fitxer (deploy/instala-actualitzador.sh). No accepta cap paràmetre
# ni llegeix res del senyal: sempre fa exactament el mateix.
#
# Estat → data/actualitzacio.json · Registre → data/actualitzacio.log
set -u

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$REPO/data"
FLAG="$DATA/actualitzar.flag"
ESTAT="$DATA/actualitzacio.json"
LOG="$DATA/actualitzacio.log"

[ -f "$FLAG" ] || exit 0

# Una sola actualització alhora.
exec 9>"$DATA/.actualitzador.lock"
flock -n 9 || exit 0

# `git` es nega a treballar en un repositori d'un altre usuari («dubious
# ownership»), i si el féssim com a root deixaríem fitxers de root dins el
# repositori i no tindríem les credencials de l'usuari. Per això, si l'script
# corre com a root (systemd) i el repositori és d'un altre usuari, el git es
# fa com a aquest usuari. `docker compose` sí que ha de ser root/docker.
PROPIETARI="$(stat -c %U "$REPO")"
git_del_propietari() {
  if [ "$(id -u)" -eq 0 ] && [ "$PROPIETARI" != "root" ]; then
    runuser -u "$PROPIETARI" -- env HOME="$(getent passwd "$PROPIETARI" | cut -d: -f6)" git -C "$REPO" "$@"
  else
    git -C "$REPO" "$@"
  fi
}

ara() { date -Iseconds; }
# Els valors són sempre fixos (cap text extern): no cal escapar res al JSON.
escriu_estat() { # estat, pas, final
  printf '{"estat":"%s","inici":"%s","final":"%s","pas":"%s"}\n' "$1" "$INICI" "$3" "$2" > "$ESTAT"
}

INICI="$(ara)"
rm -f "$FLAG"
: > "$LOG"
escriu_estat en_curs "git pull" ""

cd "$REPO" || { escriu_estat error "carpeta del repositori" "$(ara)"; exit 1; }

{
  echo "=== $(ara) · git pull ==="
  if ! git_del_propietari pull --ff-only; then
    echo "!!! git pull ha fallat (canvis locals o conflicte?)"
    escriu_estat error "git pull" "$(ara)"
    exit 1
  fi

  echo "=== $(ara) · docker compose up -d --build ==="
  escriu_estat en_curs "docker compose up --build" ""
  if ! docker compose up -d --build; then
    echo "!!! docker compose ha fallat; la versió anterior continua en marxa"
    escriu_estat error "docker compose" "$(ara)"
    exit 1
  fi

  echo "=== $(ara) · fet ==="
  escriu_estat fet "" "$(ara)"
} >> "$LOG" 2>&1
