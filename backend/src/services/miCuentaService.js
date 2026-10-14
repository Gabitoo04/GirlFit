// =============================================
// GIRL FIT - "Mi cuenta" de las clientas (página web)
// =============================================
// Ingreso sin contraseña: DNI + celular o correo registrado (igual que la renovación en línea) y luego un
// código de 6 dígitos al correo de la clienta. Con el código correcto, la sesión guarda su id
// (req.session.clienteId) y solo puede ver SUS datos: membresía, rutina asignada, asistencias y pagos.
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

async function socia(documento) {
  const dni = validar.dni(documento);
  const [[c]] = await pool.query("SELECT id, nombre, documento, correo, telefono FROM clientes WHERE documento = ? AND estado = 'Activo'", [dni]);
  return c || null;
}

// Paso 1: DNI + celular o correo -> código al correo registrado
async function solicitarCodigo({ documento, contacto }, ip) {
  const c = await socia(documento);
  const dato = validar.texto(contacto).toLowerCase();
  if (!dato) throw new AppError('Escribe tu celular o tu correo registrado.');
  const cel = dato.replace(/[\s-]/g, '').replace(/^\+?51(?=9\d{8}$)/, '');
  const coincide = c && ((c.telefono && c.telefono === cel) || (c.correo && c.correo.toLowerCase() === dato));
  if (!coincide) throw new AppError('No encontramos una socia con ese DNI y ese celular o correo. Si eres socia, acércate a recepción.', 404);
  if (!c.correo) throw new AppError('No tienes un correo registrado. Acércate a recepción para agregarlo y podrás entrar a tu cuenta.', 409);
  const { vence_minutos } = await verificacion.solicitar(c.correo, ip);
  return { correo: enmascarar(c.correo), vence_minutos };
}

// Paso 2: DNI + código -> id de la clienta (el controlador lo guarda en la sesión)
async function ingresar({ documento, codigo }) {
  const c = await socia(documento);
  if (!c || !c.correo) throw new AppError('Primero pide el código con tu DNI.', 404);
  await verificacion.verificar(c.correo, codigo);
  return c.id;
}

const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

async function resumen(clienteId) {
  const [[c]] = await pool.query("SELECT id, nombre, correo, telefono, consentimiento_biometrico FROM clientes WHERE id = ? AND estado = 'Activo'", [clienteId]);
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
    `SELECT DATE_FORMAT(fecha_hora, '%Y-%m-%d %H:%i') AS fecha, estado FROM asistencias
     WHERE cliente_id = ? ORDER BY fecha_hora DESC LIMIT 10`, [clienteId]);
  const [[{ mes }]] = await pool.query(
    "SELECT COUNT(*) AS mes FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' AND fecha_hora >= DATE_FORMAT(CURDATE(), '%Y-%m-01')", [clienteId]);
  const [pagos] = await pool.query(
    `SELECT DATE_FORMAT(fecha_pago, '%Y-%m-%d') AS fecha, concepto, monto, metodo_pago, estado, comprobante FROM pagos
     WHERE cliente_id = ? ORDER BY fecha_pago DESC, id DESC LIMIT 10`, [clienteId]);

  return {
    nombre: c.nombre, correo: c.correo, celular: c.telefono, biometria: !!c.consentimiento_biometrico,
    membresia, rutina, asistencias_mes: Number(mes), asistencias,
    pagos: pagos.map(p => ({ ...p, monto: Number(p.monto) }))
  };
}

module.exports = { solicitarCodigo, ingresar, resumen, enmascarar };
