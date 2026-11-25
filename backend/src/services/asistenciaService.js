const { pool } = require('../config/db');

// La tabla asistencias no tiene columna de método: se guarda en observaciones ("... mediante: X")
const METODOS = ['Manual', 'Facial', 'Biométrico'];

class AsistenciaService {
  // foto: { jpeg, caja } del reconocimiento facial, solo para los correos (aviso al apoderado y alerta de permanencia; no se guarda)
  async registrarIngreso(cliente_id, metodo, { foto = null } = {}) {
    if (!METODOS.includes(metodo)) metodo = 'Manual';
    try {
      // La cámara no cuenta como clienta a quien es del personal y está en su turno (llega a trabajar, no a entrenar)
      if (metodo === 'Facial') {
        const desde = await require('./asistenciaPersonalService').clientaEnTurno(cliente_id);
        if (desde) return { estado: 'Personal', notas: `Está en su turno de trabajo desde las ${desde}: no se cuenta como clienta.` };
      }
      // 0. Una asistencia por día: si ya ingresó hoy, no se registra otra. Si la cámara la vuelve a ver y ya pasó el
      //    límite de permanencia (3 horas), se le avisa por correo (una vez), también si ya tiene su salida
      //    automática: que la cámara la vea quiere decir que sigue en el gimnasio.
      const [ingresosHoy] = await pool.execute(`
        SELECT id, DATE_FORMAT(fecha_hora, '%H:%i') AS hora, salida_en, TIMESTAMPDIFF(MINUTE, fecha_hora, NOW()) AS minutos FROM asistencias
        WHERE cliente_id = ?
        AND fecha_hora >= CURDATE() AND fecha_hora < CURDATE() + INTERVAL 1 DAY
        AND estado = 'Ingreso Exitoso'
        ORDER BY fecha_hora
        LIMIT 1
      `, [cliente_id]);
      if (ingresosHoy.length) {
        const ingreso = ingresosHoy[0];
        if (metodo === 'Facial') {
          const permanencia = require('./permanenciaService');
          const alerta = permanencia.revisar(ingreso.id, cliente_id, { foto });
          if (process.env.CORREO_SIMULADO === '1') await alerta; // pruebas: se espera para poder revisar el correo
          // La cámara la ve pasado el límite: en pantalla sale "Fuera de horario" en vez de "Ya se registró hoy"
          if (ingreso.minutos >= permanencia.LIMITE_MINUTOS) {
            return { estado: 'Duplicado', fueraHorario: true, notas: `Ingresó a las ${ingreso.hora}: lleva más de ${permanencia.textoLimite()}.` };
          }
        }
        return { estado: 'Duplicado', notas: `Ya registró su ingreso hoy a las ${ingreso.hora}. Solo se registra una asistencia por día.` };
      }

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

      // Tiempo real: "Mi cuenta" abierta muestra la asistencia al instante (también la facial, que no pasa por HTTP)
      require('../sockets/web').avisarWeb(['cuentas', 'aforo']); // y el aforo en vivo de la web

      // Menor con aviso autorizado: correo al apoderado con la hora (y la foto, si fue facial). No se espera.
      if (estadoLogico === 'Aprobado') {
        // Rachas y retos: ¿con esta visita ganó un premio? (no se espera)
        require('./retosService').evaluar(cliente_id).catch(e => console.error('Retos:', e.message));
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
    await cerrarSalidasAutomaticas(); // por si la tarea programada aún no pasó
    const [rows] = await pool.execute(`
      SELECT a.id, a.cliente_id, a.fecha_hora, DATE_FORMAT(a.salida_en, '%H:%i') AS salida, a.estado, a.observaciones, a.alerta_permanencia_en IS NOT NULL AS fuera_horario, c.nombre, c.documento,
             IF(a.observaciones LIKE '%mediante: %', SUBSTRING_INDEX(a.observaciones, 'mediante: ', -1), NULL) AS metodo
      FROM asistencias a
      JOIN clientes c ON a.cliente_id = c.id
      WHERE a.fecha_hora >= CURDATE() AND a.fecha_hora < CURDATE() + INTERVAL 1 DAY
      ORDER BY a.fecha_hora DESC
    `);
    return rows;
  }
}
// Salida marcada en recepción: el aforo de la web deja de contarla al instante
AsistenciaService.prototype.registrarSalida = async function (id) {
  const [r] = await pool.execute(
    "UPDATE asistencias SET salida_en = NOW() WHERE id = ? AND estado = 'Ingreso Exitoso' AND salida_en IS NULL AND fecha_hora >= CURDATE() AND fecha_hora < CURDATE() + INTERVAL 1 DAY", [id]);
  if (!r.affectedRows) {
    const { AppError } = require('../utils/errores');
    throw new AppError('Solo se registra la salida de un ingreso de hoy que aún no tenga salida.');
  }
  const [[a]] = await pool.execute(
    "SELECT a.id, c.nombre, DATE_FORMAT(a.salida_en, '%H:%i') AS salida FROM asistencias a JOIN clientes c ON c.id = a.cliente_id WHERE a.id = ?", [id]);
  require('../sockets/web').avisarWeb(['aforo', 'cuentas']);
  return a;
};

// Salida automática: un ingreso sin salida se cierra solo HORAS_SALIDA horas después (las clientas no marcan su
// salida; el aforo de la web y Mi cuenta se actualizan). La revisa la tarea programada cada 5 minutos.
// Solo mira los ingresos de hoy y de ayer (usa el índice de fecha y no recorre todo el historial); al arrancar el
// servidor se pasa { todas: true } una vez, por si estuvo apagado varios días y quedaron ingresos más viejos abiertos.
const HORAS_SALIDA = Number(process.env.SALIDA_AUTOMATICA_HORAS) || 3;
async function cerrarSalidasAutomaticas({ todas = false } = {}) {
  const desde = todas ? '' : 'AND fecha_hora >= CURDATE() - INTERVAL 1 DAY';
  const [r] = await pool.execute(
    `UPDATE asistencias SET salida_en = fecha_hora + INTERVAL ? HOUR
     WHERE estado = 'Ingreso Exitoso' AND salida_en IS NULL ${desde} AND fecha_hora <= NOW() - INTERVAL ? HOUR`, [HORAS_SALIDA, HORAS_SALIDA]);
  if (r.affectedRows) require('../sockets/web').avisarWeb(['aforo', 'cuentas']);
  return r.affectedRows;
}

const servicio = new AsistenciaService();
// Un candado por clienta: dos lecturas de huella o cámara a la vez (o un doble clic) no registran dos ingresos
const registrarSinCandado = servicio.registrarIngreso.bind(servicio);
servicio.registrarIngreso = (clienteId, ...resto) =>
  require('../utils/candado').conCandado('asistencia:' + (Number(clienteId) || 0), () => registrarSinCandado(clienteId, ...resto));
servicio.cerrarSalidasAutomaticas = cerrarSalidasAutomaticas;
servicio.HORAS_SALIDA = HORAS_SALIDA;
module.exports = servicio;