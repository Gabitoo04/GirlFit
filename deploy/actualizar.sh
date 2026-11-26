#!/usr/bin/env bash
# =============================================
# GIRL FIT - Actualizar el servidor con lo último de GitHub (main)
# =============================================
# Uso (por SSH):  sudo bash /opt/girlfit/deploy/actualizar.sh
# Hace: respaldo de la base → baja los cambios → instala dependencias si cambiaron → migraciones pendientes
# → compila el panel → reinicia (unos segundos sin servicio). Si algo falla, se detiene sin reiniciar.
# Corre como administrador (para reiniciar el servicio); todo lo demás lo hace el usuario girlfit.
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Córrelo con sudo:  sudo bash /opt/girlfit/deploy/actualizar.sh"; exit 1; fi
cd /opt/girlfit
como() { sudo -u girlfit -H "$@"; }

echo "==> Respaldo de la base"
como npm run respaldo --silent

ANTES=$(como git rev-parse HEAD)
echo "==> Bajando cambios"
como git pull --ff-only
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
