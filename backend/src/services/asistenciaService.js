const { pool } = require('../config/db');

// La tabla asistencias no tiene columna de método: se guarda en observaciones ("... mediante: X")
const METODOS = ['Manual', 'Facial', 'Biométrico'];

class AsistenciaService {
  // foto: { jpeg, caja } del reconocimiento facial, solo para los correos (aviso al apoderado y alerta de permanencia; no se guarda)
  async registrarIngreso(cliente_id, metodo, { foto = null } = {}) {
    if (!METODOS.includes(metodo)) metodo = 'Manual';
    try {
      // 0. ¿Ya está dentro? Un ingreso de hoy sin salida bloquea otro ingreso. Si recepción ya marcó su salida,
      //    puede volver a entrar el mismo día (reingreso).
      const [ingresosHoy] = await pool.execute(`
        SELECT id, DATE_FORMAT(fecha_hora, '%H:%i') AS hora, salida_en FROM asistencias
        WHERE cliente_id = ?
        AND DATE(fecha_hora) = CURDATE()
        AND estado = 'Ingreso Exitoso'
        ORDER BY fecha_hora DESC
      `, [cliente_id]);

      const abierto = ingresosHoy.find(i => !i.salida_en);
      if (abierto) {
        // La cámara la vuelve a ver: no es otra asistencia. Si ya pasó el límite de permanencia, se le avisa (una vez)
        if (metodo === 'Facial') {
          const permanencia = require('./permanenciaService');
          const alerta = permanencia.revisar(abierto.id, cliente_id, { foto });
          if (process.env.CORREO_SIMULADO === '1') await alerta; // pruebas: se espera para poder revisar el correo
        }
        return { estado: 'Duplicado', notas: `Ya registró su ingreso hoy a las ${abierto.hora} y sigue dentro. Si salió y volvió, registra primero su salida en Asistencias.` };
      }
      const reingreso = ingresosHoy.length > 0;

      // 0b. Membresía congelada (pausa): no puede ingresar mientras dure
      const [congelada] = await pool.execute(`
        SELECT DATE_FORMAT(g.hasta, '%d/%m/%Y') AS hasta FROM congelamientos g
        JOIN clientes_membresias cm ON cm.id = g.membresia_id
        WHERE cm.cliente_id = ? AND g.estado = 'Activo' AND CURDATE() BETWEEN g.desde AND g.hasta
        LIMIT 1
      `, [cliente_id]);
      if (congelada.length > 0) {
        const notasCong = `Membresía congelada hasta el ${congelada[0].hasta}. Intento mediante: ${metodo}`;
        await pool.execute(
          "INSERT INTO asistencias (cliente_id, estado, observaciones) VALUES (?, 'Denegado por Membresia', ?)",
          [cliente_id, notasCong]
        );
        return { estado: 'Denegado', notas: `Membresía congelada hasta el ${congelada[0].hasta}` };
      }

      // 1. Verificar si el cliente tiene membresía activa
      const [membresias] = await pool.execute(`
        SELECT id FROM clientes_membresias
        WHERE cliente_id = ?
        AND estado = 'Activa'
        AND fecha_inicio <= CURDATE()
        AND fecha_vencimiento >= CURDATE()
      `, [cliente_id]);

      let estadoDb = 'Ingreso Exitoso';
      let notas = (reingreso ? 'Reingreso correcto mediante: ' : 'Ingreso correcto mediante: ') + metodo;
      let estadoLogico = 'Aprobado';

      if (membresias.length === 0) {
        estadoDb = 'Denegado por Membresia';
        notas = 'Membresía inactiva o vencida. Intento mediante: ' + metodo;
        estadoLogico = 'Denegado';
      }

      // 2. Registrar la asistencia en la BD
      const [resultado] = await pool.execute(`
        INSERT INTO asistencias (cliente_id, estado, observaciones)
        VALUES (?, ?, ?)
      `, [cliente_id, estadoDb, notas]);

      // Tiempo real: "Mi cuenta" abierta muestra la asistencia al instante (también la facial, que no pasa por HTTP)
      require('../sockets/web').avisarWeb(['cuentas', 'aforo']); // y el aforo en vivo de la web

      // Menor con aviso autorizado: correo al apoderado con la hora (y la foto, si fue facial). No se espera.
      if (estadoLogico === 'Aprobado') {
        const aviso = require('./apoderadoService').avisarIngreso(resultado.insertId, cliente_id, { metodo, foto });
        if (process.env.CORREO_SIMULADO === '1') await aviso; // correo simulado (pruebas): se espera para poder revisarlo
      }

      return { estado: estadoLogico, notas, registro: resultado.insertId };
    } catch (e) {
      console.error("Error en AsistenciaService:", e);
      throw e;
    }
  }

  async obtenerAsistenciasHoy() {
    const [rows] = await pool.execute(`
      SELECT a.id, a.fecha_hora, DATE_FORMAT(a.salida_en, '%H:%i') AS salida, a.estado, a.observaciones, c.nombre, c.documento,
             IF(a.observaciones LIKE '%mediante: %', SUBSTRING_INDEX(a.observaciones, 'mediante: ', -1), NULL) AS metodo
      FROM asistencias a
      JOIN clientes c ON a.cliente_id = c.id
      WHERE DATE(a.fecha_hora) = CURDATE()
      ORDER BY a.fecha_hora DESC
    `);
    return rows;
  }
}
// Salida marcada en recepción: el aforo de la web deja de contarla al instante
AsistenciaService.prototype.registrarSalida = async function (id) {
  const [r] = await pool.execute(
    "UPDATE asistencias SET salida_en = NOW() WHERE id = ? AND estado = 'Ingreso Exitoso' AND salida_en IS NULL AND DATE(fecha_hora) = CURDATE()", [id]);
  if (!r.affectedRows) {
    const { AppError } = require('../utils/errores');
    throw new AppError('Solo se registra la salida de un ingreso de hoy que aún no tenga salida.');
  }
  const [[a]] = await pool.execute(
    "SELECT a.id, c.nombre, DATE_FORMAT(a.salida_en, '%H:%i') AS salida FROM asistencias a JOIN clientes c ON c.id = a.cliente_id WHERE a.id = ?", [id]);
  require('../sockets/web').avisarWeb(['aforo', 'cuentas']);
  return a;
};

module.exports = new AsistenciaService();