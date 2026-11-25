// =============================================
// GIRL FIT - "Trae a tu amiga" (referidos)
// =============================================
// Cada socia tiene su código (lo ve y lo comparte desde la app o Mi cuenta). Si una amiga se inscribe con ese código y
// su inscripción queda pagada (recepción, web o app), LAS DOS ganan días gratis (los elige el panel en Comunidad):
//   - la amiga: se suman a la membresía con la que se inscribió;
//   - la que invitó: se suman a su membresía vigente; si no tiene, quedan "a favor" (clientes.dias_regalo) y se suman
//     solos a su próxima membresía.
// Si el pago de la amiga se anula, los días se quitan (referidos.estado = 'Anulado'). Solo para quien se inscribe por
// primera vez (no para reinscripciones) y nadie puede usar su propio código.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias } = require('../utils/constantes');

const POR_DEFECTO = { activo: true, dias_invita: 7, dias_amiga: 7 };
function config() {
  const c = require('./configWebService').leer();
  return {
    activo: c.referidos_activo !== false,
    dias_invita: Number.isInteger(c.referidos_dias_invita) ? c.referidos_dias_invita : POR_DEFECTO.dias_invita,
    dias_amiga: Number.isInteger(c.referidos_dias_amiga) ? c.referidos_dias_amiga : POR_DEFECTO.dias_amiga
  };
}
function guardarConfig(d = {}) {
  const { entero } = require('../utils/validar');
  const valores = {
    referidos_activo: d.activo !== false && d.activo !== 'false',
    referidos_dias_invita: entero(d.dias_invita, { campo: 'Los días para quien invita', min: 0, max: 60 }),
    referidos_dias_amiga: entero(d.dias_amiga, { campo: 'Los días para la amiga', min: 0, max: 60 })
  };
  if (valores.referidos_activo && !valores.referidos_dias_invita && !valores.referidos_dias_amiga) throw new AppError('Pon al menos 1 día de regalo para alguna de las dos.');
  require('./configWebService').guardarAjustes(valores);
  return config();
}

const limpiarCodigo = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
// Sin letras que se confunden (O/0, I/1)
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const azar = (n) => Array.from({ length: n }, () => LETRAS[require('crypto').randomInt(LETRAS.length)]).join('');

// El código de una socia (se crea la primera vez que lo pide): "ANA" + 4 al azar, p. ej. ANA7K2Q
async function codigoDe(clienteId) {
  const [[c]] = await pool.query("SELECT id, nombres, nombre, codigo_referido FROM clientes WHERE id = ? AND estado = 'Activo'", [clienteId]);
  if (!c) throw new AppError('No encontramos a la clienta.', 404);
  if (c.codigo_referido) return c.codigo_referido;
  const base = String(c.nombres || c.nombre || 'GF').split(/\s+/)[0].normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'GF';
  for (let i = 0; i < 8; i++) {
    const codigo = base + azar(4);
    try {
      const [r] = await pool.query('UPDATE clientes SET codigo_referido = ? WHERE id = ? AND codigo_referido IS NULL', [codigo, c.id]);
      if (r.affectedRows) return codigo;
      const [[otra]] = await pool.query('SELECT codigo_referido FROM clientes WHERE id = ?', [c.id]);
      if (otra.codigo_referido) return otra.codigo_referido;
    } catch (e) { if (e.code !== 'ER_DUP_ENTRY') throw e; }
  }
  throw new AppError('No se pudo crear el código. Intenta de nuevo.', 500);
}

// Quién es la dueña de un código (para mostrar "Te invitó Ana" antes de inscribirse). null si no existe.
async function duenaDe(codigo) {
  const limpio = limpiarCodigo(codigo);
  if (limpio.length < 4) return null;
  const [[c]] = await pool.query("SELECT id, nombres, nombre FROM clientes WHERE codigo_referido = ? AND estado = 'Activo'", [limpio]);
  return c ? { id: c.id, codigo: limpio, nombre: String(c.nombres || c.nombre || '').split(/\s+/)[0] } : null;
}

// Antes de inscribir: el código existe, el programa está activo y la amiga es nueva (nunca tuvo membresía)
async function validarParaInscripcion(codigo, documento) {
  if (!limpiarCodigo(codigo)) return null;
  const c = config();
  if (!c.activo) throw new AppError('"Trae a tu amiga" no está activo por ahora. Borra el código para continuar.');
  const duena = await duenaDe(codigo);
  if (!duena) throw new AppError('Ese código de amiga no existe. Revísalo o déjalo vacío.');
  const [[yaSocia]] = await pool.query(
    `SELECT c.id, (SELECT COUNT(*) FROM clientes_membresias m WHERE m.cliente_id = c.id) AS membresias FROM clientes c WHERE c.documento = ?`, [String(documento || '')]);
  if (yaSocia && yaSocia.id === duena.id) throw new AppError('No puedes usar tu propio código de amiga.');
  if (yaSocia && Number(yaSocia.membresias) > 0) throw new AppError('El código de amiga es solo para quien se inscribe por primera vez. Borra el código para continuar.');
  return duena;
}

// Membresía vigente más lejana de una clienta (a la que se le suman los días)
async function vigente(clienteId, con) {
  const [[m]] = await con.query(
    "SELECT id FROM clientes_membresias WHERE cliente_id = ? AND estado = 'Activa' AND fecha_vencimiento >= CURDATE() ORDER BY fecha_vencimiento DESC, id DESC LIMIT 1", [clienteId]);
  return m ? m.id : null;
}
const sumarAMembresia = (con, id, dias, nota) => con.query(
  "UPDATE clientes_membresias SET fecha_vencimiento = fecha_vencimiento + INTERVAL ? DAY, observaciones = CONCAT_WS(' | ', observaciones, ?) WHERE id = ?", [dias, nota, id]);

// Tras la inscripción (ya guardada): registra la invitación y, si el pago está cobrado, entrega los días
async function registrar({ referidoraId, referidaId, pagoId, membresiaId }) {
  const c = config();
  const [r] = await pool.query(
    `INSERT IGNORE INTO referidos (referidora_id, referida_id, pago_id, membresia_referida_id, dias_referidora, dias_referida) VALUES (?, ?, ?, ?, ?, ?)`,
    [referidoraId, referidaId, pagoId, membresiaId, c.dias_invita, c.dias_amiga]);
  if (r.insertId) await otorgar(r.insertId);
  return r.insertId || null;
}

// Entrega los días de una invitación cuyo pago ya está cobrado (si no, queda Pendiente)
async function otorgar(referidoId) {
  const con = await pool.getConnection();
  try {
    await con.beginTransaction();
    const [[r]] = await con.query(
      `SELECT r.*, p.estado AS estado_pago, a.nombre AS amiga, b.nombre AS invito FROM referidos r JOIN pagos p ON p.id = r.pago_id
         JOIN clientes a ON a.id = r.referida_id JOIN clientes b ON b.id = r.referidora_id WHERE r.id = ? FOR UPDATE`, [referidoId]);
    if (!r || r.estado !== 'Pendiente' || r.estado_pago !== 'Pagado') { await con.rollback(); return false; }
    if (r.dias_referida > 0 && r.membresia_referida_id) {
      await sumarAMembresia(con, r.membresia_referida_id, r.dias_referida, `+${r.dias_referida} días por "Trae a tu amiga" (la invitó ${r.invito})`);
    }
    let como = null, membresiaInvito = null;
    if (r.dias_referidora > 0) {
      membresiaInvito = await vigente(r.referidora_id, con);
      if (membresiaInvito) {
        await sumarAMembresia(con, membresiaInvito, r.dias_referidora, `+${r.dias_referidora} días por "Trae a tu amiga" (invitó a ${r.amiga})`);
        como = 'Membresia';
      } else {
        await con.query('UPDATE clientes SET dias_regalo = dias_regalo + ? WHERE id = ?', [r.dias_referidora, r.referidora_id]);
        como = 'A favor';
      }
    }
    await con.query("UPDATE referidos SET estado = 'Otorgado', otorgado_en = NOW(), como = ?, membresia_referidora_id = ? WHERE id = ?", [como, membresiaInvito, r.id]);
    await con.commit();
    require('../sockets/web').avisarWeb(['cuentas']);
    return true;
  } catch (e) { await con.rollback(); throw e; } finally { con.release(); }
}

// Pagos que se aprobaron después (p. ej. un Yape revisado): entrega lo pendiente
async function otorgarPendientes() {
  const [filas] = await pool.query("SELECT r.id FROM referidos r JOIN pagos p ON p.id = r.pago_id WHERE r.estado = 'Pendiente' AND p.estado = 'Pagado'");
  for (const f of filas) await otorgar(f.id);
  return filas.length;
}

// Se anuló el pago de la inscripción de la amiga: se quitan los días que se entregaron
async function revertirPorPago(pagoId) {
  const [filas] = await pool.query("SELECT id FROM referidos WHERE pago_id = ? AND estado <> 'Anulado'", [pagoId]);
  for (const { id } of filas) {
    const con = await pool.getConnection();
    try {
      await con.beginTransaction();
      const [[r]] = await con.query('SELECT * FROM referidos WHERE id = ? FOR UPDATE', [id]);
      if (r.estado === 'Otorgado') {
        if (r.dias_referida > 0 && r.membresia_referida_id) {
          await sumarAMembresia(con, r.membresia_referida_id, -r.dias_referida, `−${r.dias_referida} días: se anuló el pago de la inscripción`);
        }
        if (r.como === 'Membresia' && r.membresia_referidora_id) {
          await sumarAMembresia(con, r.membresia_referidora_id, -r.dias_referidora, `−${r.dias_referidora} días: se anuló la inscripción de su amiga`);
        } else if (r.como === 'A favor') {
          await con.query('UPDATE clientes SET dias_regalo = GREATEST(0, dias_regalo - ?) WHERE id = ?', [r.dias_referidora, r.referidora_id]);
        }
      }
      await con.query("UPDATE referidos SET estado = 'Anulado', anulado_en = NOW() WHERE id = ?", [id]);
      await con.commit();
    } catch (e) { await con.rollback(); throw e; } finally { con.release(); }
  }
  if (filas.length) require('../sockets/web').avisarWeb(['cuentas']);
  return filas.length;
}

// Días a favor: al crear una membresía nueva se suman a su vencimiento y vuelven a 0 (dentro de esa transacción)
async function usarDiasAFavor(clienteId, transaction) {
  const { sequelize } = require('../models');
  const [[c]] = await sequelize.query('SELECT dias_regalo FROM clientes WHERE id = ? FOR UPDATE', { replacements: [clienteId], transaction });
  const dias = c ? Number(c.dias_regalo) || 0 : 0;
  if (dias > 0) await sequelize.query('UPDATE clientes SET dias_regalo = 0 WHERE id = ?', { replacements: [clienteId], transaction });
  return dias;
}

// Lo que ve la socia en la app: su código, el enlace para compartir y a quiénes invitó
async function deClienta(clienteId, base = '') {
  const c = config();
  if (!c.activo) return { activo: false };
  const codigo = await codigoDe(clienteId);
  const [filas] = await pool.query(
    `SELECT r.estado, r.dias_referidora, r.como, DATE_FORMAT(r.creado_en, '%Y-%m-%d') AS fecha, a.nombres, a.nombre
       FROM referidos r JOIN clientes a ON a.id = r.referida_id WHERE r.referidora_id = ? ORDER BY r.id DESC LIMIT 50`, [clienteId]);
  const [[yo]] = await pool.query('SELECT dias_regalo FROM clientes WHERE id = ?', [clienteId]);
  const amigas = filas.map(f => ({ nombre: String(f.nombres || f.nombre || '').split(/\s+/)[0], fecha: f.fecha, estado: f.estado, dias: f.estado === 'Otorgado' ? f.dias_referidora : 0 }));
  return {
    activo: true, codigo, dias_invita: c.dias_invita, dias_amiga: c.dias_amiga,
    enlace: `${base}/paginaweb/pages/membresias.html?amiga=${codigo}`,
    amigas, dias_ganados: amigas.reduce((t, a) => t + a.dias, 0), dias_a_favor: Number(yo.dias_regalo) || 0
  };
}

// Panel → Comunidad: todas las invitaciones con su resumen
async function listar() {
  const [filas] = await pool.query(
    `SELECT r.id, r.estado, r.dias_referidora, r.dias_referida, r.como, DATE_FORMAT(r.creado_en, '%Y-%m-%d %H:%i') AS fecha,
            b.id AS invito_id, b.nombre AS invito, b.documento AS invito_dni, a.id AS amiga_id, a.nombre AS amiga, a.documento AS amiga_dni, p.comprobante, p.monto
       FROM referidos r JOIN clientes a ON a.id = r.referida_id JOIN clientes b ON b.id = r.referidora_id LEFT JOIN pagos p ON p.id = r.pago_id
      ORDER BY r.id DESC LIMIT 500`);
  const otorgados = filas.filter(f => f.estado === 'Otorgado');
  const porSocia = new Map();
  otorgados.forEach(f => porSocia.set(f.invito_id, { nombre: f.invito, n: ((porSocia.get(f.invito_id) || {}).n || 0) + 1 }));
  return {
    config: config(), filas: filas.map(f => ({ ...f, monto: f.monto === null ? null : Number(f.monto) })),
    resumen: {
      inscritas: otorgados.length, ingresos: Math.round(otorgados.reduce((t, f) => t + Number(f.monto || 0), 0) * 100) / 100,
      mejores: [...porSocia.values()].sort((x, y) => y.n - x.n).slice(0, 5)
    }
  };
}

module.exports = { config, guardarConfig, codigoDe, duenaDe, validarParaInscripcion, registrar, otorgar, otorgarPendientes, revertirPorPago, usarDiasAFavor, deClienta, listar, limpiarCodigo, sumarDias, fechaLocal };
