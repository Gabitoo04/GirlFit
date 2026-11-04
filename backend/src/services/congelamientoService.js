// =============================================
// GIRL FIT - Congelamiento de membresías (pausa por viaje, lesión, etc.)
// =============================================
// Congelar N días: la membresía (y las renovaciones ya pagadas que vienen después) se corren N días,
// y la asistencia se bloquea mientras dure. Se puede terminar antes: se devuelven los días no usados.
const { sequelize } = require('../models');
const { QueryTypes } = require('sequelize');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias, FECHA } = require('../utils/constantes');

const MAX_DIAS = parseInt(process.env.CONGELAMIENTO_MAX_DIAS, 10) || 30; // días calendario

const consulta = (sql, replacements, t, type = QueryTypes.SELECT) => sequelize.query(sql, { replacements, transaction: t, type });

// Días de congelamiento de cada membresía comprada: el máximo lo fija su membresía del catálogo
// (membresias.dias_congelamiento; las antiguas sin catalogo_id se reconocen por el nombre; sin coincidencia se usa
// el máximo general) y se descuentan los días ya usados (los anulados no cuentan; los terminados antes, solo lo usado).
async function cupoCongelamiento(ids, t) {
  if (!ids.length) return new Map();
  const filas = await consulta(
    `SELECT cm.id,
            COALESCE(cat.dias_congelamiento, (SELECT b.dias_congelamiento FROM membresias b WHERE b.nombre = cm.tipo AND b.estado <> 'Eliminado' LIMIT 1)) AS maximo,
            (SELECT COALESCE(SUM(g.dias), 0) FROM congelamientos g WHERE g.membresia_id = cm.id AND g.estado IN ('Activo', 'Terminado')) AS usados
       FROM clientes_membresias cm LEFT JOIN membresias cat ON cat.id = cm.catalogo_id
      WHERE cm.id IN (?)`, [ids], t);
  return new Map(filas.map(f => {
    const maximo = f.maximo === null || f.maximo === undefined ? MAX_DIAS : Math.min(MAX_DIAS, Number(f.maximo));
    const usados = Number(f.usados || 0);
    return [f.id, { maximo, usados, quedan: Math.max(0, maximo - usados) }];
  }));
}

function diasEntre(desde, hasta) {
  const [a1, m1, d1] = desde.split('-').map(Number), [a2, m2, d2] = hasta.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

// Corre N días (positivo o negativo) la membresía y las que empiezan después de ella (renovaciones adelantadas)
async function correrMembresias(m, dias, t) {
  await consulta(
    `UPDATE clientes_membresias
       SET fecha_inicio = IF(id = ?, fecha_inicio, fecha_inicio + INTERVAL ? DAY),
           fecha_vencimiento = fecha_vencimiento + INTERVAL ? DAY
     WHERE cliente_id = ? AND estado = 'Activa' AND (id = ? OR fecha_inicio > ?)`,
    [m.id, dias, dias, m.cliente_id, m.id, m.fecha_vencimiento], t, QueryTypes.UPDATE
  );
}

class CongelamientoService {
  async congelar(membresiaId, { desde, dias, motivo }, usuarioId) {
    // Entero estricto: parseInt aceptaba "7.9" como 7 y "5e3" como 5
    dias = require('../utils/validar').entero(dias, { campo: 'Los días', min: 1, max: MAX_DIAS });
    desde = desde || fechaLocal();
    motivo = String(motivo || '').trim();
    if (!Number.isInteger(dias) || dias < 1 || dias > MAX_DIAS) throw new AppError(`Los días deben estar entre 1 y ${MAX_DIAS}.`);
    if (!FECHA.test(desde)) throw new AppError('Fecha de inicio inválida.');
    if (motivo.length < 3) throw new AppError('Indica el motivo del congelamiento.');
    const hoy = fechaLocal();
    if (desde < hoy) throw new AppError('El congelamiento no puede empezar en una fecha pasada.');
    require('../utils/validar').fecha(desde, { campo: 'La fecha de inicio del congelamiento', tipo: 'congelar' });

    return await sequelize.transaction(async (t) => {
      const [m] = await consulta(
        "SELECT cm.id, cm.cliente_id, cm.tipo, cm.estado, DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') fecha_inicio, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') fecha_vencimiento, c.nombre FROM clientes_membresias cm JOIN clientes c ON c.id = cm.cliente_id WHERE cm.id = ? FOR UPDATE",
        [membresiaId], t);
      if (!m) throw new AppError('Membresía no encontrada.', 404);
      if (m.estado !== 'Activa' || m.fecha_vencimiento < hoy) throw new AppError('Solo se pueden congelar membresías activas y vigentes.');
      if (desde > m.fecha_vencimiento) throw new AppError('El congelamiento debe empezar antes de que venza la membresía.');
      const cupo = (await cupoCongelamiento([m.id], t)).get(m.id);
      if (!cupo.maximo) throw new AppError(`La ${m.tipo} no permite congelar.`);
      if (dias > cupo.quedan) {
        throw new AppError(cupo.quedan
          ? `Le quedan ${cupo.quedan} día(s) de congelamiento (máximo ${cupo.maximo} con la ${m.tipo}; ya usó ${cupo.usados}).`
          : `Ya usó los ${cupo.maximo} días de congelamiento de la ${m.tipo}.`);
      }

      const hasta = sumarDias(desde, dias - 1);
      const [solapado] = await consulta(
        `SELECT g.id FROM congelamientos g JOIN clientes_membresias cm ON cm.id = g.membresia_id
          WHERE cm.cliente_id = ? AND g.estado = 'Activo' AND g.desde <= ? AND g.hasta >= ? LIMIT 1`,
        [m.cliente_id, hasta, desde], t);
      if (solapado) throw new AppError('La clienta ya tiene un congelamiento en esas fechas.');

      await correrMembresias(m, dias, t);
      const [id] = await consulta(
        'INSERT INTO congelamientos (membresia_id, desde, hasta, dias, motivo, registrado_por) VALUES (?, ?, ?, ?, ?, ?)',
        [m.id, desde, hasta, dias, motivo.slice(0, 255), usuarioId], t, QueryTypes.INSERT);
      return { id, membresia: m, desde, hasta, dias, nuevoVencimiento: sumarDias(m.fecha_vencimiento, dias) };
    });
  }

  // Terminar antes de tiempo: la clienta puede entrar desde hoy y se descuentan los días no usados.
  // Si aún no había empezado, se anula y se devuelven todos los días.
  async terminar(congelamientoId, usuarioId) {
    return await sequelize.transaction(async (t) => {
      const [g] = await consulta(
        "SELECT id, membresia_id, estado, dias, DATE_FORMAT(desde, '%Y-%m-%d') desde, DATE_FORMAT(hasta, '%Y-%m-%d') hasta FROM congelamientos WHERE id = ? FOR UPDATE",
        [congelamientoId], t);
      if (!g) throw new AppError('Congelamiento no encontrado.', 404);
      if (g.estado !== 'Activo') throw new AppError('Este congelamiento ya no está activo.');
      const hoy = fechaLocal();
      if (g.hasta < hoy) throw new AppError('El congelamiento ya terminó.');

      const [m] = await consulta(
        "SELECT id, cliente_id, DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') fecha_vencimiento FROM clientes_membresias WHERE id = ? FOR UPDATE",
        [g.membresia_id], t);

      // Si se termina el mismo día que empezó (o antes), no se usó ningún día: se anula
      const noIniciado = g.desde >= hoy;
      const diasNoUsados = noIniciado ? g.dias : diasEntre(hoy, g.hasta) + 1; // desde hoy puede entrar
      const nuevoHasta = noIniciado ? g.hasta : sumarDias(hoy, -1);
      // Las membresías "siguientes" se identifican respecto al vencimiento actual (ya corrido)
      await correrMembresias(m, -diasNoUsados, t);
      await consulta(
        'UPDATE congelamientos SET estado = ?, hasta = ?, dias = ?, terminado_por = ?, terminado_en = NOW() WHERE id = ?',
        [noIniciado ? 'Anulado' : 'Terminado', nuevoHasta, g.dias - diasNoUsados, usuarioId, g.id], t, QueryTypes.UPDATE);
      return { congelamiento: g, diasDevueltos: diasNoUsados, anulado: noIniciado, nuevoVencimiento: sumarDias(m.fecha_vencimiento, -diasNoUsados) };
    });
  }

  async listarPorMembresia(membresiaId) {
    return await consulta(
      `SELECT g.id, DATE_FORMAT(g.desde, '%Y-%m-%d') desde, DATE_FORMAT(g.hasta, '%Y-%m-%d') hasta, g.dias, g.motivo, g.estado,
              g.creado_en, ur.nombre registrado_por, g.terminado_en, ut.nombre terminado_por
         FROM congelamientos g
         LEFT JOIN usuarios ur ON ur.id = g.registrado_por
         LEFT JOIN usuarios ut ON ut.id = g.terminado_por
        WHERE g.membresia_id = ? ORDER BY g.desde DESC`, [membresiaId]);
  }

  // Congelamientos vigentes hoy o futuros, por membresía (para mostrarlos en el listado)
  async activosPorMembresia() {
    const filas = await consulta(
      `SELECT id, membresia_id, DATE_FORMAT(desde, '%Y-%m-%d') desde, DATE_FORMAT(hasta, '%Y-%m-%d') hasta, dias, motivo
         FROM congelamientos WHERE estado = 'Activo' AND hasta >= CURDATE()`, []);
    return new Map(filas.map(f => [f.membresia_id, f]));
  }
}

module.exports = new CongelamientoService();
module.exports.cupoCongelamiento = cupoCongelamiento;
module.exports.MAX_DIAS = MAX_DIAS;
