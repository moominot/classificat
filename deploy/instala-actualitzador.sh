#!/usr/bin/env bash
# Instal·la (una sola vegada, al servidor, com a root) la unitat systemd que
# vigila data/actualitzar.flag i executa deploy/actualitzador.sh.
#
#   sudo bash deploy/instala-actualitzador.sh
#
# Per desfer-ho:  sudo bash deploy/instala-actualitzador.sh --desinstala
set -eu

REPO="$(cd "$(dirname "$0")/.." && pwd)"
UNITAT=classificat-actualitzador
DIR=/etc/systemd/system

if [ "$(id -u)" -ne 0 ]; then
  echo "Cal executar-ho com a root (sudo)." >&2
  exit 1
fi

if [ "${1:-}" = "--desinstala" ]; then
  systemctl disable --now "$UNITAT.path" 2>/dev/null || true
  rm -f "$DIR/$UNITAT.path" "$DIR/$UNITAT.service"
  systemctl daemon-reload
  echo "Actualitzador desinstal·lat."
  exit 0
fi

command -v docker >/dev/null || { echo "No s'ha trobat docker." >&2; exit 1; }
command -v git >/dev/null || { echo "No s'ha trobat git." >&2; exit 1; }
command -v runuser >/dev/null || { echo "No s'ha trobat runuser (paquet util-linux)." >&2; exit 1; }
command -v flock >/dev/null || { echo "No s'ha trobat flock (paquet util-linux)." >&2; exit 1; }
mkdir -p "$REPO/data"
chmod +x "$REPO/deploy/actualitzador.sh"

cat > "$DIR/$UNITAT.service" <<UNIT
[Unit]
Description=Actualitza Classificat (git pull + docker compose up --build)

[Service]
Type=oneshot
WorkingDirectory=$REPO
ExecStart=$REPO/deploy/actualitzador.sh
UNIT

cat > "$DIR/$UNITAT.path" <<UNIT
[Unit]
Description=Vigila la petició d'actualització de Classificat

[Path]
PathExists=$REPO/data/actualitzar.flag
Unit=$UNITAT.service

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now "$UNITAT.path"
echo "Fet. Repositori: $REPO"
echo "Ara el superadmin pot actualitzar des de «Servidor» a l'aplicació."
