#!/usr/bin/env bash
# =============================================
# GIRL FIT - Actualizar el servidor con lo último de GitHub (main)
# =============================================
# Uso (por SSH):  sudo -u girlfit bash /opt/girlfit/deploy/actualizar.sh
# Hace: respaldo de la base → baja los cambios → instala dependencias si cambiaron → migraciones pendientes
# → compila el panel → reinicia (unos segundos sin servicio). Si algo falla, se detiene sin reiniciar.
set -euo pipefail
cd /opt/girlfit

echo "==> Respaldo de la base"
npm run respaldo --silent

ANTES=$(git rev-parse HEAD)
echo "==> Bajando cambios"
git pull --ff-only
DESPUES=$(git rev-parse HEAD)
if [[ "$ANTES" == "$DESPUES" ]]; then echo "No hay cambios nuevos."; exit 0; fi
git log --oneline "$ANTES..$DESPUES"

if git diff --name-only "$ANTES" "$DESPUES" | grep -q 'package-lock.json\|package.json'; then
  echo "==> Instalando dependencias nuevas"
  npm install --no-audit --no-fund
fi

echo "==> Migraciones pendientes"
npm run migrar

echo "==> Compilando el panel"
npm run build:panel

echo "==> Reiniciando"
sudo /usr/bin/systemctl restart girlfit
sleep 3
sudo /usr/bin/systemctl status girlfit --no-pager | head -5
echo "Actualizado a $(git log --oneline -1)"
