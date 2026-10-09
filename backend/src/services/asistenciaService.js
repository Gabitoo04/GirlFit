const { pool } = require('../config/db');

// La tabla asistencias no tiene columna de método: se guarda en observaciones ("... mediante: X")
const METODOS = ['Manual', 'Facial', 'Biométrico'];

class AsistenciaService {
  async registrarIngreso(cliente_id, metodo) {
    if (!METODOS.includes(metodo)) metodo = 'Manual';
    try {
      // 0. Verificar si ya registró asistencia exitosa HOY
      const [yaIngreso] = await pool.execute(`
        SELECT id FROM asistencias 
        WHERE cliente_id = ? 
        AND DATE(fecha_hora) = CURDATE() 
        AND estado = 'Ingreso Exitoso'
      `, [cliente_id]);

      if (yaIngreso.length > 0) {
        return { estado: 'Duplicado', notas: 'El cliente ya registró asistencia el día de hoy.' };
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
      let notas = 'Ingreso correcto mediante: ' + metodo;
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

      return { estado: estadoLogico, notas, registro: resultado.insertId };
    } catch (e) {
      console.error("Error en AsistenciaService:", e);
      throw e;
    }
  }

  async obtenerAsistenciasHoy() {
    const [rows] = await pool.execute(`
      SELECT a.id, a.fecha_hora, a.estado, a.observaciones, c.nombre, c.documento,
             IF(a.observaciones LIKE '%mediante: %', SUBSTRING_INDEX(a.observaciones, 'mediante: ', -1), NULL) AS metodo
      FROM asistencias a
      JOIN clientes c ON a.cliente_id = c.id
      WHERE DATE(a.fecha_hora) = CURDATE()
      ORDER BY a.fecha_hora DESC
    `);
    return rows;
  }
}
module.exports = new AsistenciaService();