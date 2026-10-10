// =============================================
// GIRL FIT - Logos y configuración de la página web (archivos en disco)
// =============================================
const fs = require('fs');
const path = require('path');
const { AppError } = require('../utils/errores');

const LOGOS_DIR = path.join(__dirname, '../../../frontend/img/logos');
const LOGO_ACTIVO = path.join(__dirname, '../../../frontend/img/logo.png');
const CONFIG_FILE = path.join(__dirname, '../config/config_web.json');
const CAMPOS = ['whatsapp', 'instagram', 'tiktok', 'facebook', 'telefono', 'correo'];
const MAX_LOGO = 3 * 1024 * 1024;

fs.mkdirSync(LOGOS_DIR, { recursive: true });
// Solo el nombre del archivo: evita rutas como ../../app.js
const rutaLogo = (nombre) => path.join(LOGOS_DIR, path.basename(String(nombre || '')));

function listarLogos() {
  return fs.readdirSync(LOGOS_DIR).filter(f => /\.(png|jpe?g)$/i.test(f));
}

function subirLogo(base64) {
  const m = String(base64 || '').match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!m) throw new AppError('El logo debe ser una imagen (PNG, JPG, WEBP o GIF).');
  const datos = Buffer.from(m[2], 'base64');
  if (datos.length > MAX_LOGO) throw new AppError('El logo es muy pesado (máximo 3 MB).');
  const nombre = `logo_${Date.now()}.png`;
  fs.writeFileSync(path.join(LOGOS_DIR, nombre), datos);
  return nombre;
}

function activarLogo(nombre) {
  const origen = rutaLogo(nombre);
  if (!fs.existsSync(origen)) throw new AppError('Archivo no encontrado', 404);
  fs.copyFileSync(origen, LOGO_ACTIVO);
}

function eliminarLogo(nombre) {
  const origen = rutaLogo(nombre);
  if (fs.existsSync(origen)) fs.unlinkSync(origen);
}

function leer() {
  return fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) : {};
}

// Solo guarda los campos conocidos (texto corto), no lo que el navegador quiera enviar
function guardar(datos) {
  const limpio = {};
  for (const c of CAMPOS) limpio[c] = String((datos || {})[c] || '').trim().slice(0, 300);
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(limpio, null, 2));
  return limpio;
}

module.exports = { listarLogos, subirLogo, activarLogo, eliminarLogo, leer, guardar };
