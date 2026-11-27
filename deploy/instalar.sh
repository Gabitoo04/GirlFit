#!/usr/bin/env bash
# =============================================
# GIRL FIT - Instalación en un servidor Ubuntu 24.04 nuevo (Azure, Oracle, Google, etc.)
# =============================================
# Uso (por SSH, una sola vez):
#   curl -o instalar.sh <enlace>  (o copiarlo con scp)
#   sudo bash instalar.sh girlfit.eastus.cloudapp.azure.com
#
# Deja: Node 24, MariaDB (la misma base que XAMPP), Caddy (HTTPS automático), el sistema como servicio
# que arranca solo y se reinicia si se cae, respaldo diario 23:30 y la hora de Lima.
# Se puede volver a correr: lo que ya está hecho no se repite.
set -euo pipefail

DOMINIO="${1:-}"
if [[ -z "$DOMINIO" ]]; then echo "Uso: sudo bash instalar.sh <dominio>"; exit 1; fi
if [[ $EUID -ne 0 ]]; then echo "Córrelo con sudo."; exit 1; fi

REPO="git@github.com:Gabitoo04/GirlFit.git"
DIR=/opt/girlfit
APP_USER=girlfit
DB=girlfit_db
paso() { echo; echo "==> $*"; }

paso "Hora de Lima"
timedatectl set-timezone America/Lima

paso "Memoria de intercambio (2 GB) para que compilar el panel no se quede sin RAM"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

paso "Paquetes del sistema"
apt-get update -y
apt-get install -y git curl unzip ca-certificates gnupg ufw fail2ban mariadb-server mariadb-client debian-keyring debian-archive-keyring apt-transport-https

paso "Node.js 24"
if ! node -v 2>/dev/null | grep -q '^v24'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

paso "Caddy (HTTPS con certificado automático)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

paso "Usuario del sistema ($APP_USER)"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/$APP_USER --shell /bin/bash "$APP_USER"

paso "Llave para leer el repositorio privado de GitHub"
LLAVE=/home/$APP_USER/.ssh/id_ed25519
if [[ ! -f $LLAVE ]]; then
  sudo -u $APP_USER mkdir -p /home/$APP_USER/.ssh
  sudo -u $APP_USER ssh-keygen -t ed25519 -N '' -C "girlfit-servidor" -f $LLAVE >/dev/null
  sudo -u $APP_USER sh -c "ssh-keyscan github.com >> /home/$APP_USER/.ssh/known_hosts 2>/dev/null"
fi
if [[ ! -d $DIR/.git ]]; then
  if ! sudo -u $APP_USER ssh -o BatchMode=yes -T git@github.com 2>&1 | grep -q 'successfully authenticated'; then
    echo
    echo "Agrega esta llave en GitHub → repositorio GirlFit → Settings → Deploy keys → Add deploy key"
    echo "(solo lectura, sin marcar 'Allow write access'):"
    echo
    cat $LLAVE.pub
    echo
    read -r -p "Cuando la hayas agregado, pulsa Enter para seguir... " _
  fi
  mkdir -p $DIR && chown $APP_USER:$APP_USER $DIR
  sudo -u $APP_USER git clone "$REPO" $DIR
fi

paso "Base de datos ($DB)"
ENV=$DIR/backend/.env
if [[ ! -f $ENV ]]; then
  DB_PASS=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)
  mariadb -e "CREATE DATABASE IF NOT EXISTS $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
              CREATE USER IF NOT EXISTS 'girlfit'@'localhost' IDENTIFIED BY '$DB_PASS';
              ALTER USER 'girlfit'@'localhost' IDENTIFIED BY '$DB_PASS';
              GRANT ALL PRIVILEGES ON $DB.* TO 'girlfit'@'localhost'; FLUSH PRIVILEGES;"
  if [[ $(mariadb -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB'") -eq 0 ]]; then
    mariadb --default-character-set=utf8mb4 $DB < $DIR/documentacion/database.sql
    NUEVA=1
  fi

  paso "Archivo de configuración (backend/.env)"
  sudo -u $APP_USER tee $ENV >/dev/null <<EOF
# Generado por deploy/instalar.sh. Completa lo marcado con ← (sudo -u girlfit nano $ENV)
DB_HOST=localhost
DB_PORT=3306
DB_USER=girlfit
DB_PASSWORD=$DB_PASS
DB_NAME=$DB
DB_TIMEZONE=-05:00
PORT=3000
SESSION_SECRET=$(openssl rand -hex 32)
APP_URL=https://$DOMINIO
WEB_URL_PUBLICA=https://$DOMINIO
MYSQLDUMP_PATH=/usr/bin/mariadb-dump
BACKUP_DIR=$DIR/backups
BACKUP_AVISOS=0

# ← Correos (Gmail con contraseña de aplicación)
GMAIL_USER=
GMAIL_APP_PASSWORD=
# ← Consulta de DNI
FACTILIZA_TOKEN=
APISPERU_TOKEN=
DECOLECTA_TOKEN=
# ← Pagos en línea (simulador, o mercadopago con las llaves TEST-)
PASARELA=simulador
MP_PUBLIC_KEY=
MP_ACCESS_TOKEN=
EOF
  chmod 600 $ENV
fi

paso "Dependencias, panel y modelos faciales"
cd $DIR
sudo -u $APP_USER npm install --no-audit --no-fund
sudo -u $APP_USER npm run build:panel
sudo -u $APP_USER npm run descargar-modelos
if [[ "${NUEVA:-0}" == 1 ]]; then
  # database.sql ya trae todos los cambios: las migraciones existentes se anotan como aplicadas
  sudo -u $APP_USER npm run migrar -- --marcar-aplicadas
fi
sudo -u $APP_USER mkdir -p $DIR/backups $DIR/logs

paso "Servicio girlfit (arranca solo y se reinicia si se cae)"
cp $DIR/deploy/girlfit.service /etc/systemd/system/girlfit.service
systemctl daemon-reload
systemctl enable --now girlfit
systemctl restart girlfit
# Actualización automática: cada 5 min mira si main tiene algo nuevo (no depende de los minutos de GitHub Actions)
cp $DIR/deploy/girlfit-revisar.service $DIR/deploy/girlfit-revisar.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now girlfit-revisar.timer

paso "Caddy → https://$DOMINIO"
sed "s/__DOMINIO__/$DOMINIO/" $DIR/deploy/Caddyfile > /etc/caddy/Caddyfile
systemctl reload caddy || systemctl restart caddy

paso "Cortafuegos (solo SSH, HTTP y HTTPS)"
if [[ -f /etc/iptables/rules.v4 ]] && grep -q REJECT /etc/iptables/rules.v4; then
  # Imágenes de Oracle Cloud: traen sus propias reglas de iptables (ufw choca con ellas). Se abren 80 y 443 antes del REJECT.
  for p in 443 80; do
    iptables -C INPUT -p tcp --dport $p -m state --state NEW -j ACCEPT 2>/dev/null ||
      iptables -I INPUT 5 -p tcp --dport $p -m state --state NEW -j ACCEPT
  done
  netfilter-persistent save >/dev/null
else
  ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
fi

paso "Respaldo diario 23:30"
echo "30 23 * * * $APP_USER cd $DIR && npm run respaldo >> $DIR/backups/respaldos.log 2>&1" > /etc/cron.d/girlfit-respaldo

echo
echo "============================================================"
echo " Listo: https://$DOMINIO"
echo "============================================================"
echo " Falta (en este orden):"
echo "  1. Completar claves:   sudo -u girlfit nano $ENV   y luego   sudo systemctl restart girlfit"
echo "  2. Primer Admin:       cd $DIR && sudo -u girlfit npm run crear-admin -- \"Nombre Apellido\" correo@gmail.com Clave1234"
echo "  3. Autorizar equipo:   cd $DIR && sudo -u girlfit npm run codigo-equipo -- \"Laptop recepción\"   → escribirlo en https://$DOMINIO/equipo"
echo "  Ver qué pasa:          sudo journalctl -u girlfit -f"
echo "  Actualizar después:    sudo bash $DIR/deploy/actualizar.sh"
