#!/usr/bin/env bash
# =============================================
# GIRL FIT - Actualización automática sin GitHub Actions
# =============================================
# La corre cada 5 minutos el temporizador girlfit-revisar.timer (como administrador). Mira si main tiene algo nuevo
# en GitHub y, si lo hay, corre actualizar.sh con ese commit (respaldo, migraciones, panel y reinicio). Sirve cuando
# GitHub Actions no tiene minutos; si Actions ya lo actualizó, no hace nada. Las pruebas se corren en la laptop antes
# de subir. Si una actualización falla, ese commit no se reintenta (no llena el disco de respaldos): se espera al siguiente.
# Ver lo que hizo:  sudo journalctl -u girlfit-revisar -n 50
set -euo pipefail
cd /opt/girlfit
como() { sudo -u girlfit -H "$@"; }
FALLIDO=/var/lib/girlfit-ultimo-fallido

como git fetch --quiet origin main
NUEVO=$(como git rev-parse origin/main)
if como git merge-base --is-ancestor "$NUEVO" HEAD; then exit 0; fi # ya está en el servidor
if [[ -f "$FALLIDO" && "$(cat "$FALLIDO")" == "$NUEVO" ]]; then exit 0; fi

echo "Cambios nuevos en GitHub: actualizando a $NUEVO"
if bash /opt/girlfit/deploy/actualizar.sh "$NUEVO"; then
  rm -f "$FALLIDO"
else
  echo "$NUEVO" > "$FALLIDO"
  echo "La actualización falló; no se reintenta este commit. Revisar y correr a mano: sudo bash /opt/girlfit/deploy/actualizar.sh"
  exit 1
fi
