// =============================================
// GIRL FIT - "Mi cuenta" de las clientas (página web)
// =============================================
// Ingreso sin contraseña: documento + celular o correo registrado (igual que la renovación en línea) y luego un
// código de 6 dígitos al correo. Con el código correcto, la sesión guarda las cuentas que puede ver
// (req.session.cuentas): la propia y la de los menores de los que es apoderado. Solo ve ESOS datos.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const verificacion = require('./verificacionCorreoService');
const { fechaLocal } = require('../utils/constantes');

// g***a@gmail.com: se muestra a dónde llegó el código sin revelar el correo completo
function enmascarar(correo) {
  const [usuario, dominio] = String(correo).split('@');
  return `${usuario[0]}${'*'.repeat(Math.max(1, usuario.length - 2))}${usuario.length > 1 ? usuario.slice(-1) : ''}@${dominio}`;
}

// Documento de quien ingresa: DNI de la socia o DNI/CE del apoderado
function documentoValido(v) {
  const d = String(v || '').trim().replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z0-9]{8,12}$/.test(d)) throw new AppError('Escribe tu DNI (8 dígitos) o carné de extranjería.');
  return d;
}

// ¿A qué cuentas puede entrar esta persona? Su propia cuenta (si es socia) y la de los menores de los que es
// apoderado. El código va al correo del dato que coincidió, y solo se abren las cuentas ligadas a ESE correo.
async function cuentasDe(documento, contacto) {
  const doc = documentoValido(documento);
  const dato = validar.texto(contacto).toLowerCase();
  if (!dato) throw new AppError('Escribe tu celular o tu correo registrado.');
  const cel = dato.replace(/[\s-]/g, '').replace(/^\+?51(?=9\d{8}$)/, '');
  const coincide = (tel, correo) => (tel && tel === cel) || (correo && correo.toLowerCase() === dato);

  const [[propia]] = await pool.query("SELECT id, nombre, correo, telefono FROM clientes WHERE documento = ? AND estado = 'Activo'", [doc]);
  const [menores] = await pool.query(
    "SELECT id, nombre, apoderado_correo, apoderado_telefono FROM clientes WHERE apoderado_documento = ? AND estado = 'Activo' ORDER BY nombre", [doc]);

  let destino;
  if (propia && coincide(propia.telefono, propia.correo)) destino = propia.correo || null;
  else {
    const m = menores.find(x => coincide(x.apoderado_telefono, x.apoderado_correo));
    if (m) destino = m.apoderado_correo || null;
  }
  if (destino === undefined) throw new AppError('No encontramos una socia o apoderado con ese documento y ese celular o correo. Si eres socia, acércate a recepción.', 404);
  if (!destino) throw new AppError('No tienes un correo registrado. Acércate a recepción para agregarlo y podrás entrar a tu cuenta.', 409);
  const mismo = (c) => c && c.toLowerCase() === destino.toLowerCase();
  const ids = [...(propia && mismo(propia.correo) ? [propia.id] : []), ...menores.filter(m => mismo(m.apoderado_correo)).map(m => m.id)];
  return { destino, ids };
}

// Paso 1: documento + celular o correo -> código al correo registrado
async function solicitarCodigo({ documento, contacto }, ip) {
  const { destino } = await cuentasDe(documento, contacto);
  const { vence_minutos } = await verificacion.solicitar(destino, ip);
  return { correo: enmascarar(destino), vence_minutos };
}

// Paso 2: mismo documento y contacto + código -> ids de las cuentas que puede ver (el controlador los guarda en la sesión)
async function ingresar({ documento, contacto, codigo }) {
  const { destino, ids } = await cuentasDe(documento, contacto).catch(() => { throw new AppError('Primero pide el código con tu documento.', 404); });
  await verificacion.verificar(destino, codigo);
  return ids;
}

// Nombres de las cuentas para el selector (propia y menores a cargo)
async function cuentas(ids) {
  if (!ids || !ids.length) return [];
  const [filas] = await pool.query(
    "SELECT id, nombre, apoderado_documento IS NOT NULL AND TIMESTAMPDIFF(YEAR, fecha_nacimiento, CURDATE()) < 18 AS menor FROM clientes WHERE id IN (?) AND estado = 'Activo'", [ids]);
  return ids.map(id => filas.find(f => f.id === id)).filter(Boolean).map(f => ({ id: f.id, nombre: f.nombre, menor: !!f.menor }));
}

const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

async function resumen(clienteId) {
  const [[c]] = await pool.query(
    `SELECT id, nombre, correo, telefono, consentimiento_biometrico, apoderado_nombre, apoderado_parentesco, apoderado_correo, aviso_ingreso_apoderado,
            TIMESTAMPDIFF(YEAR, fecha_nacimiento, CURDATE()) AS edad
     FROM clientes WHERE id = ? AND estado = 'Activo'`, [clienteId]);
  if (!c) throw new AppError('Tu cuenta no está disponible. Acércate a recepción.', 404);
  const hoy = fechaLocal();

  // Membresía: la activa con vencimiento más lejano (o la última que tuvo)
  const [[m]] = await pool.query(
    `SELECT id, tipo, DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS desde, DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') AS vence, estado
     FROM clientes_membresias WHERE cliente_id = ? AND estado <> 'Cancelada'
     ORDER BY (estado = 'Activa') DESC, fecha_vencimiento DESC LIMIT 1`, [clienteId]);
  let membresia = null;
  if (m) {
    const [[cong]] = await pool.query(
      `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta FROM congelamientos
       WHERE membresia_id = ? AND estado = 'Activo' AND hasta >= ? ORDER BY desde LIMIT 1`, [m.id, hoy]);
    const dias = Math.round((new Date(m.vence + 'T00:00:00') - new Date(hoy + 'T00:00:00')) / 86400000);
    const situacion = m.estado !== 'Activa' || dias < 0 ? 'Vencida'
      : cong && cong.desde <= hoy ? 'Congelada' : dias <= 7 ? 'Por vencer' : 'Vigente';
    membresia = { plan: m.tipo, desde: m.desde, vence: m.vence, dias_restantes: Math.max(0, dias), situacion, congelamiento: cong || null };
  }

  // Rutina asignada (con los ejercicios por día si se armó con el armador)
  const [[r]] = await pool.query(
    `SELECT r.nombre, r.dias_semana, r.grupos_musculares, r.ejercicios, a.observaciones, DATE_FORMAT(a.desde, '%Y-%m-%d') AS desde
     FROM cliente_rutinas a JOIN rutinas r ON r.id = a.rutina_id
     WHERE a.cliente_id = ? AND a.estado = 'Activa' ORDER BY a.desde DESC LIMIT 1`, [clienteId]);
  let rutina = null;
  if (r) {
    let dias = null;
    try {
      const lista = JSON.parse(r.ejercicios || '');
      if (Array.isArray(lista)) dias = lista.sort((a, b) => a.diaSemana - b.diaSemana).map(d => ({ dia: DIAS[d.diaSemana] || 'Día', musculos: (d.musculos || []).map(x => ({ nombre: x.nombre, ejercicios: x.ejercicios || [] })) }));
    } catch (e) { dias = null; }
    rutina = { nombre: r.nombre, dias_semana: r.dias_semana, enfoque: r.grupos_musculares, indicaciones: r.observaciones, desde: r.desde, dias, texto: dias ? null : r.ejercicios };
  }

  const [asistencias] = await pool.query(
    `SELECT DATE_FORMAT(fecha_hora, '%Y-%m-%d %H:%i') AS fecha, DATE_FORMAT(salida_en, '%H:%i') AS salida, estado FROM asistencias
     WHERE cliente_id = ? ORDER BY fecha_hora DESC LIMIT 10`, [clienteId]);
  const [[{ mes }]] = await pool.query(
    "SELECT COUNT(*) AS mes FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' AND fecha_hora >= DATE_FORMAT(CURDATE(), '%Y-%m-01')", [clienteId]);
  const [pagos] = await pool.query(
    `SELECT DATE_FORMAT(fecha_pago, '%Y-%m-%d') AS fecha, concepto, monto, metodo_pago, estado, comprobante FROM pagos
     WHERE cliente_id = ? ORDER BY fecha_pago DESC, id DESC LIMIT 10`, [clienteId]);

  return {
    id: c.id, nombre: c.nombre, correo: c.correo, celular: c.telefono, biometria: !!c.consentimiento_biometrico,
    apoderado: c.apoderado_nombre && c.edad !== null && c.edad < 18
      ? { nombre: c.apoderado_nombre, parentesco: c.apoderado_parentesco, correo: c.apoderado_correo, aviso_ingreso: !!c.aviso_ingreso_apoderado } : null,
    membresia, rutina, asistencias_mes: Number(mes), asistencias,
    pagos: pagos.map(p => ({ ...p, monto: Number(p.monto) }))
  };
}

module.exports = { solicitarCodigo, ingresar, resumen, cuentas, enmascarar, cuentasDe };
