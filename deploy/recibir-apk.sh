#!/usr/bin/env bash
# =============================================
# GIRL FIT - Publicar en el servidor un APK que llega por la entrada estándar
# =============================================
# Lo usa GitHub Actions (workflow "APK de la app") a través de actualizar.sh apk. También a mano:
#   sudo bash /opt/girlfit/deploy/recibir-apk.sh [versión] < "GIRL FIT.apk"
# La versión (p. ej. 1.2.21) se guarda junto al APK: la app la usa para avisar "Hay una nueva versión".
# Comprueba que sea un APK (empieza con PK) y de tamaño razonable, guarda el anterior como respaldo y lo reemplaza.
# La web lo ofrece al instante (no hace falta reiniciar).
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Córrelo con sudo."; exit 1; fi
DIR=/opt/girlfit/apk
DESTINO="$DIR/GIRL FIT.apk"
MAX=$((200 * 1024 * 1024))
install -d -o girlfit -g girlfit "$DIR"
NUEVO=$(mktemp "$DIR/.nuevo-XXXXXX.apk")
trap 'rm -f "$NUEVO"' EXIT
head -c $((MAX + 1)) > "$NUEVO"
TAM=$(stat -c %s "$NUEVO")
if (( TAM > MAX )); then echo "El archivo es demasiado grande."; exit 1; fi
if (( TAM < 1024 * 1024 )) || [[ "$(head -c 2 "$NUEVO")" != "PK" ]]; then echo "No es un APK válido."; exit 1; fi
if [[ -f "$DESTINO" ]]; then cp -p "$DESTINO" "$DIR/GIRL FIT anterior.apk"; fi
chown girlfit:girlfit "$NUEVO"; chmod 644 "$NUEVO"
mv -f "$NUEVO" "$DESTINO"
trap - EXIT
VERSION="${1:-}"
if [[ "$VERSION" =~ ^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}$ ]]; then
  echo "$VERSION" > "$DESTINO.version"; chown girlfit:girlfit "$DESTINO.version"
else
  rm -f "$DESTINO.version"   # sin versión conocida, la app no avisa
fi
echo "APK publicado: $(du -h "$DESTINO" | cut -f1) (el anterior quedó como 'GIRL FIT anterior.apk')"
