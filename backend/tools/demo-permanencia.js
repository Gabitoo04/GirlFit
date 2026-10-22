// =============================================
// GIRL FIT - Preparar la demostración de la alerta de permanencia
// =============================================
// Deja a una clienta como si hubiera entrado hace un poco más del límite (3 horas), sin alerta enviada aún.
// Después basta con que pase frente a la cámara (Asistencia Facial) para que le llegue el correo con su foto
// y su asistencia quede "Fuera de horario".
//   npm run demo:permanencia -- gabriel        (nombre, DNI o correo)
// Solo cambia la asistencia de HOY de esa clienta (o crea una si no tiene).
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../.env') });
const { pool } = require('../src/config/db');
const { LIMITE_MINUTOS, textoLimite } = require('../src/services/permanenciaService');

async function main() {
  const busqueda = process.argv.slice(2).join(' ').trim();
  if (!busqueda) throw new Error('Indica a la clienta: npm run demo:permanencia -- gabriel');

  const [clientes] = await pool.query(
    `SELECT id, nombre, correo, (SELECT COUNT(*) FROM patrones_faciales p WHERE p.cliente_id = c.id) AS rostros
     FROM clientes c WHERE estado = 'Activo' AND (nombre LIKE ? OR documento = ? OR correo = ?)`,
    [`%${busqueda}%`, busqueda, busqueda]);
  if (!clientes.length) throw new Error(`No hay ninguna clienta activa que coincida con "${busqueda}".`);
  const exacta = clientes.filter(c => c.nombre.toLowerCase().split(/\s+/).includes(busqueda.toLowerCase()));
  const lista = exacta.length === 1 ? exacta : clientes;
  if (lista.length > 1) throw new Error(`Hay varias coincidencias, sé más específico:\n  ${lista.map(c => c.nombre).join('\n  ')}`);
  const c = lista[0];

  const minutos = LIMITE_MINUTOS + 5;
  const [[{ desdeMedianoche }]] = await pool.query('SELECT TIMESTAMPDIFF(MINUTE, CURDATE(), NOW()) AS desdeMedianoche');
  if (desdeMedianoche < minutos) {
    throw new Error(`Ahora no se puede: el ingreso "de hace ${textoLimite()}" caería ayer (es una asistencia por día).\n` +
      `Pruébalo después de las ${Math.floor(minutos / 60)}:${String(minutos % 60).padStart(2, '0')} a. m., o arranca el servidor con un límite menor para probar.`);
  }

  const [[hoy]] = await pool.query(
    "SELECT id FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' AND DATE(fecha_hora) = CURDATE() ORDER BY id LIMIT 1", [c.id]);
  if (hoy) {
    await pool.query(
      'UPDATE asistencias SET fecha_hora = NOW() - INTERVAL ? MINUTE, salida_en = NULL, alerta_permanencia_en = NULL WHERE id = ?', [minutos, hoy.id]);
  } else {
    await pool.query(
      "INSERT INTO asistencias (cliente_id, fecha_hora, estado, observaciones) VALUES (?, NOW() - INTERVAL ? MINUTE, 'Ingreso Exitoso', 'Ingreso correcto mediante: Facial')",
      [c.id, minutos]);
  }
  const [[{ hora }]] = await pool.query("SELECT DATE_FORMAT(NOW() - INTERVAL ? MINUTE, '%H:%i') AS hora", [minutos]);

  console.log(`Listo: ${c.nombre} figura con ingreso hoy a las ${hora} (más de ${textoLimite()}).`);
  if (!c.correo) console.log('Ojo: no tiene correo registrado, el aviso solo llegará a recepción (campana) o a su apoderado.');
  if (!c.rostros) console.log('Ojo: no tiene rostro registrado, la cámara no la va a reconocer.');
  console.log('Ahora abre Asistencia Facial y que pase frente a la cámara: le llegará el correo con su foto.');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
