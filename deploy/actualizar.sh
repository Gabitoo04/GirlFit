#!/usr/bin/env bash
# =============================================
# GIRL FIT - Actualizar el servidor con lo último de GitHub (main)
# =============================================
# Uso (por SSH):  sudo bash /opt/girlfit/deploy/actualizar.sh            (lo último de main)
#                 sudo bash /opt/girlfit/deploy/actualizar.sh <commit>   (hasta ese commit; lo usa GitHub Actions)
# Hace: respaldo de la base → baja los cambios → instala dependencias si cambiaron → migraciones pendientes
# → compila el panel → reinicia (unos segundos sin servicio). Si algo falla, se detiene sin reiniciar.
# Corre como administrador (para reiniciar el servicio); todo lo demás lo hace el usuario girlfit.
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Córrelo con sudo:  sudo bash /opt/girlfit/deploy/actualizar.sh"; exit 1; fi
cd /opt/girlfit
# Una actualización a la vez (GitHub Actions, el temporizador girlfit-revisar y a mano pueden coincidir)
exec 9>/run/girlfit-actualizar.lock
flock -w 900 9 || { echo "Hay otra actualización en curso."; exit 1; }
# La llave de GitHub solo puede correr este script: con "apk" publica el APK que llega por la entrada (workflow apk.yml)
if [[ "${1:-}" == apk || "${1:-}" == apk\ * ]]; then exec bash /opt/girlfit/deploy/recibir-apk.sh ${1#apk}; fi
como() { sudo -u girlfit -H "$@"; }

echo "==> Respaldo de la base"
como npm run respaldo --silent

ANTES=$(como git rev-parse HEAD)
echo "==> Bajando cambios"
como git fetch --quiet origin main
# Despliegue automático: GitHub pasa el commit que pasó las pruebas y solo se sube hasta ese, nunca uno sin probar.
# Sin commit (a mano), se sube lo último de main.
COMMIT="${1:-}"
if [[ -n "$COMMIT" ]]; then
  if [[ ! "$COMMIT" =~ ^[0-9a-f]{40}$ ]]; then echo "Commit no válido."; exit 1; fi
  if como git merge-base --is-ancestor "$COMMIT" HEAD; then echo "Ese commit ya está en el servidor."; exit 0; fi
  como git merge --ff-only --quiet "$COMMIT"
else
  como git merge --ff-only --quiet origin/main
fi
DESPUES=$(como git rev-parse HEAD)
if [[ "$ANTES" == "$DESPUES" ]]; then echo "No hay cambios nuevos."; exit 0; fi
como git log --oneline "$ANTES..$DESPUES"

if como git diff --name-only "$ANTES" "$DESPUES" | grep -q 'package-lock.json\|package.json'; then
  echo "==> Instalando dependencias nuevas"
  como npm install --no-audit --no-fund
fi

echo "==> Migraciones pendientes"
como npm run migrar

echo "==> Compilando el panel"
como npm run build:panel

echo "==> Reiniciando"
systemctl restart girlfit
sleep 3
systemctl status girlfit --no-pager | head -5
echo "Actualizado a $(como git log --oneline -1)"
