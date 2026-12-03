#!/usr/bin/env bash
# =============================================
# GIRL FIT - Actualizar el servidor con lo último de GitHub (main)
# =============================================
# Uso (por SSH):  sudo bash /opt/girlfit/deploy/actualizar.sh            (lo último de main)
#                 sudo bash /opt/girlfit/deploy/actualizar.sh <commit>   (hasta ese commit; lo usa GitHub Actions)
# Hace: respaldo de la base → baja los cambios → instala dependencias si cambiaron → migraciones pendientes
# → compila el panel → reinicia (unos segundos sin servicio) → comprueba que responda. Si algo falla, vuelve solo a
# la versión que estaba corriendo.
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
# Con su propio nombre (girlfit_db_actualizacion_*): no desplaza a los respaldos de cada noche
como node backend/tools/respaldo-bd.js --actualizacion

ANTES=$(como git rev-parse HEAD)
echo "==> Bajando cambios"
como git fetch --quiet origin main
# Despliegue automático: GitHub pasa el commit que pasó las pruebas y solo se sube hasta ese, nunca uno sin probar.
# Sin commit (a mano), se sube lo último de main.
COMMIT="${1:-}"
if [[ -n "$COMMIT" ]]; then
  if [[ ! "$COMMIT" =~ ^[0-9a-f]{40}$ ]]; then echo "Commit no válido."; exit 1; fi
  if como git merge-base --is-ancestor "$COMMIT" HEAD; then echo "Ese commit ya está en el servidor."; exit 0; fi
fi

PANEL=frontend/panel-react
DEPS=0
REINICIADO=0
TERMINO=0
# Si algo falla después de bajar el código, se vuelve al que estaba corriendo: así el sistema sigue igual y volver a
# correr este script reintenta la actualización (antes quedaba el código nuevo bajado, el script decía "No hay
# cambios nuevos" y el siguiente reinicio arrancaba sin migraciones ni panel compilado).
# Las migraciones ya aplicadas no se deshacen (son agregados: el código anterior funciona con ellas).
deshacer() {
  [[ $TERMINO == 1 ]] && return
  echo "!!! La actualización falló: se vuelve a $(como git log --oneline -1 "$ANTES")"
  como git reset --hard --quiet "$ANTES"
  rm -rf "$PANEL/dist-nuevo"
  [[ $DEPS == 1 ]] && como npm install --no-audit --no-fund
  if [[ $REINICIADO == 1 ]]; then
    # Ya corría el código nuevo y no arrancó: se compila el panel anterior y se reinicia con el código anterior
    como npm --prefix "$PANEL" run build -- --outDir dist-nuevo && cambiar_panel
    systemctl restart girlfit
  fi
  echo "!!! Sistema de vuelta en la versión anterior. Revisa: sudo journalctl -u girlfit -n 80"
}
trap deshacer EXIT

# Panel nuevo a una carpeta aparte y cambio en un instante: mientras compila (o si la compilación falla) el panel
# que está en uso no se toca. Se conservan los archivos del panel anterior para quien lo tenga abierto.
cambiar_panel() {
  if [[ -d "$PANEL/dist/assets" ]]; then como cp -rn "$PANEL/dist/assets/." "$PANEL/dist-nuevo/assets/"; fi
  rm -rf "$PANEL/dist-viejo"
  if [[ -d "$PANEL/dist" ]]; then mv "$PANEL/dist" "$PANEL/dist-viejo"; fi
  mv "$PANEL/dist-nuevo" "$PANEL/dist"
  rm -rf "$PANEL/dist-viejo"
}

if [[ -n "$COMMIT" ]]; then como git merge --ff-only --quiet "$COMMIT"; else como git merge --ff-only --quiet origin/main; fi
DESPUES=$(como git rev-parse HEAD)
if [[ "$ANTES" == "$DESPUES" ]]; then TERMINO=1; echo "No hay cambios nuevos."; exit 0; fi
como git log --oneline "$ANTES..$DESPUES"

if como git diff --name-only "$ANTES" "$DESPUES" | grep -q 'package-lock.json\|package.json'; then
  echo "==> Instalando dependencias nuevas"
  DEPS=1
  como npm install --no-audit --no-fund
fi

echo "==> Migraciones pendientes"
como npm run migrar

echo "==> Compilando el panel"
como npm --prefix "$PANEL" run build -- --outDir dist-nuevo
cambiar_panel

echo "==> Reiniciando"
REINICIADO=1
systemctl restart girlfit
# Que de verdad arranque y responda (un error al iniciar dejaría al gimnasio sin sistema)
for i in $(seq 1 30); do
  codigo=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/login || true)
  if [[ "$codigo" =~ ^[234] ]]; then break; fi
  sleep 2
done
if [[ ! "$codigo" =~ ^[234] ]]; then echo "El sistema no respondió en 60 s (código: ${codigo:-ninguno})."; exit 1; fi
TERMINO=1
systemctl status girlfit --no-pager | head -5
echo "Actualizado a $(como git log --oneline -1)"
