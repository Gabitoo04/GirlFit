// =============================================
// GIRL FIT - Datos de demostración (para presentar el sistema)
// =============================================
// Uso (desde backend/):
//   npm run demo            -> crea clientas, membresías, pagos, asistencias y rutinas de ejemplo
//   npm run demo -- --borrar -> borra SOLO lo creado por este script
// Todo lo de demo se reconoce por: DNI que empieza en 990, correo @demo.girlfit.pe y rutinas "(demo)".
// No toca productos, usuarios ni configuración. Volver a ejecutarlo reemplaza los datos demo anteriores.
// Las clientas demo no tienen rostro registrado (no se inventan datos biométricos).
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../.env') });
const mysql = require('mysql2/promise');

const BORRAR = process.argv.includes('--borrar');
// Nombres y apellidos por separado, como los guarda el sistema (las dos últimas palabras son apellidos)
const partes = (completo) => require('../src/utils/validar').dividirNombre(completo);
const DOMINIO = '@demo.girlfit.pe';

const CLIENTAS = [
  ['Valeria Quispe Huamán', 27], ['Camila Rojas Torres', 31], ['Lucía Mendoza Flores', 24], ['Andrea Castillo Vega', 35],
  ['María Fernanda Ríos Paredes', 29], ['Daniela Chávez Salazar', 42], ['Sofía Gutiérrez Ramos', 22], ['Ximena Vargas Soto', 38],
  ['Alejandra Torres Medina', 26], ['Fiorella Cárdenas Luna', 33], ['Gabriela Espinoza Rivas', 45], ['Nicole Herrera Campos', 19],
  ['Ariana Poma Ccahua', 16, { nombre: 'Elena Ccahua Mamani', documento: '41567890', parentesco: 'Madre' }],
  ['Milagros Sánchez Ortiz', 15, { nombre: 'Jorge Sánchez Ruiz', documento: '40876543', parentesco: 'Padre' }]
];
const METODOS = ['Efectivo', 'Efectivo', 'Yape', 'Yape', 'Plin', 'Tarjeta', 'Transferencia'];
const RUTINAS = [
  { nombre: 'Glúteo y pierna (demo)', dias: [{ diaSemana: 1, musculos: [{ nombre: 'Glúteo', ejercicios: ['Hip thrust', 'Patada de glúteo en polea'] }, { nombre: 'Pierna', ejercicios: ['Sentadilla con barra', 'Prensa de piernas'] }] }, { diaSemana: 4, musculos: [{ nombre: 'Pierna', ejercicios: ['Peso muerto rumano', 'Zancadas'] }] }] },
  { nombre: 'Tren superior tonificación (demo)', dias: [{ diaSemana: 2, musculos: [{ nombre: 'Espalda', ejercicios: ['Jalón al pecho', 'Remo con mancuerna'] }, { nombre: 'Hombro', ejercicios: ['Press militar con mancuernas', 'Elevaciones laterales'] }] }, { diaSemana: 5, musculos: [{ nombre: 'Bíceps', ejercicios: ['Curl con mancuernas'] }, { nombre: 'Tríceps', ejercicios: ['Extensión en polea'] }] }] },
  { nombre: 'Principiante full body (demo)', dias: [1, 3, 5].map(d => ({ diaSemana: d, musculos: [{ nombre: 'Pierna', ejercicios: ['Sentadilla goblet'] }, { nombre: 'Pecho', ejercicios: ['Press de pecho en máquina'] }, { nombre: 'Abdomen', ejercicios: ['Plancha'] }] })) },
  { nombre: 'Core y abdomen (demo)', dias: [{ diaSemana: 3, musculos: [{ nombre: 'Abdomen', ejercicios: ['Plancha', 'Crunch en polea', 'Elevación de piernas'] }] }, { diaSemana: 6, musculos: [{ nombre: 'Abdomen', ejercicios: ['Russian twist', 'Dead bug'] }] }] }
];
const NOMBRE_DIA = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

const pad = (n) => String(n).padStart(2, '0');
const fecha = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const diasDesdeHoy = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const conHora = (d, h, m) => `${fecha(d)} ${pad(h)}:${pad(m)}:00`;
let semilla = 20261009; // aleatorio reproducible: misma demo cada vez
const azar = () => (semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648;
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));

async function borrarDemo(c) {
  const [ids] = await c.query(`SELECT id FROM clientes WHERE documento LIKE '990%' AND correo LIKE ?`, ['%' + DOMINIO]);
  const lista = ids.map(r => r.id);
  if (lista.length) {
    await c.query('DELETE FROM transacciones_pasarela WHERE cliente_id IN (?)', [lista]);
    await c.query('DELETE FROM pagos WHERE cliente_id IN (?)', [lista]);
    await c.query('DELETE FROM asistencias WHERE cliente_id IN (?)', [lista]);
    await c.query('DELETE FROM avisos_vencimiento WHERE membresia_id IN (SELECT id FROM clientes_membresias WHERE cliente_id IN (?))', [lista]);
    await c.query('DELETE FROM congelamientos WHERE membresia_id IN (SELECT id FROM clientes_membresias WHERE cliente_id IN (?))', [lista]);
    await c.query('DELETE FROM clientes_membresias WHERE cliente_id IN (?)', [lista]);
    await c.query('DELETE FROM clientes WHERE id IN (?)', [lista]); // consentimientos y biometría en cascada
  }
  const [r] = await c.query("DELETE FROM rutinas WHERE nombre LIKE '%(demo)'");
  return { clientas: lista.length, rutinas: r.affectedRows };
}

async function crearDemo(c) {
  const [[admin]] = await c.query("SELECT id FROM usuarios WHERE estado = 'Activo' AND perfil = 'Admin' ORDER BY id LIMIT 1");
  const usuarioId = admin ? admin.id : null;
  const [planes] = await c.query("SELECT id, nombre, precio, duracion_dias FROM membresias WHERE estado = 'Activo' ORDER BY duracion_dias, precio");
  if (!planes.length) throw new Error('No hay planes activos en Membresías: crea al menos uno antes de cargar la demo.');

  // Situaciones variadas para que reportes, avisos y caja muestren algo
  const escenarios = ['vigente', 'vigente', 'vigente', 'vence_pronto', 'vigente', 'vencida', 'vigente', 'renovada', 'vigente', 'vence_pronto', 'vencida', 'vigente', 'vigente', 'renovada'];
  let pagos = 0, asistencias = 0;
  const activas = [];

  for (let i = 0; i < CLIENTAS.length; i++) {
    const [nombre, edad, apoderado] = CLIENTAS[i];
    const dni = `990${String(10001 + i).padStart(5, '0')}`;
    const nacimiento = diasDesdeHoy(-(edad * 365 + entre(20, 300)));
    const conConsentimiento = i % 3 !== 2; // la mayoría autoriza; algunas no (asistencia manual)
    const usuarioCorreo = nombre.split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const registro = diasDesdeHoy(-entre(35, 120));
    const [rc] = await c.query(
      `INSERT INTO clientes (documento, nombre, nombres, apellidos, telefono, correo, direccion, fecha_nacimiento, consentimiento_biometrico, estado, fecha_registro)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Activo', ?)`,
      [dni, nombre, partes(nombre).nombres, partes(nombre).apellidos, `9${entre(10000000, 99999999)}`, `${usuarioCorreo}.${dni.slice(-3)}${DOMINIO}`, `Av. Demo ${entre(100, 999)}, Lima`,
        fecha(nacimiento), conConsentimiento ? 1 : 0, conHora(registro, 10, 0)]);
    const clienteId = rc.insertId;
    // Menor: su apoderado con correo y celular (los exige la ley y el sistema avisa si faltan)
    if (apoderado) {
      await c.query('UPDATE clientes SET apoderado_nombre = ?, apoderado_documento = ?, apoderado_parentesco = ?, apoderado_correo = ?, apoderado_telefono = ? WHERE id = ?',
        [apoderado.nombre, apoderado.documento, apoderado.parentesco, `apoderado.${dni.slice(-3)}${DOMINIO}`, `9${entre(10000000, 99999999)}`, clienteId]);
    }
    if (conConsentimiento) {
      await c.query(
        `INSERT INTO consentimientos_biometricos (cliente_id, accion, version_texto, es_menor, edad, apoderado_nombre, apoderado_documento, apoderado_parentesco, registrado_por, creado_en)
         VALUES (?, 'Otorgado', 'v1-2026-10', ?, ?, ?, ?, ?, ?, ?)`,
        [clienteId, apoderado ? 1 : 0, edad, apoderado?.nombre || null, apoderado?.documento || null, apoderado?.parentesco || null, usuarioId, conHora(registro, 10, 5)]);
    }

    // Membresía según el escenario (inicio = vencimiento - duración del plan)
    const plan = planes[i % planes.length];
    const esc = escenarios[i];
    const venceEn = esc === 'vence_pronto' ? entre(1, 3) : esc === 'vencida' ? -entre(3, 12) : entre(8, Math.max(9, plan.duracion_dias - 3));
    const vence = diasDesdeHoy(venceEn);
    const inicio = diasDesdeHoy(venceEn - plan.duracion_dias);
    const membresias = [{ inicio, vence, estado: esc === 'vencida' ? 'Vencida' : 'Activa', concepto: 'Inscripcion' }];
    if (esc === 'renovada') { // renovó por adelantado: la nueva empieza cuando termina la actual
      membresias.push({ inicio: diasDesdeHoy(venceEn + 1), vence: diasDesdeHoy(venceEn + 1 + plan.duracion_dias), estado: 'Activa', concepto: 'Renovación', pagoEn: diasDesdeHoy(-entre(0, 4)) });
    }
    for (const m of membresias) {
      const [rm] = await c.query(
        `INSERT INTO clientes_membresias (cliente_id, catalogo_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones, fecha_registro) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [clienteId, plan.id, plan.nombre, plan.precio, fecha(m.inicio), fecha(m.vence), m.estado, m.concepto === 'Renovación' ? 'Renovación (demo)' : null, conHora(m.pagoEn || m.inicio, 9, 0)]);
      const pagadoEn = m.pagoEn || m.inicio;
      const [rp] = await c.query(
        `INSERT INTO pagos (cliente_id, membresia_id, concepto, monto, metodo_pago, canal, estado, fecha_pago, registrado_por) VALUES (?, ?, ?, ?, ?, 'Presencial', 'Pagado', ?, ?)`,
        [clienteId, rm.insertId, `${m.concepto} - ${plan.nombre}`, plan.precio, METODOS[entre(0, METODOS.length - 1)], conHora(pagadoEn, entre(7, 20), entre(0, 59)), usuarioId]);
      await c.query('UPDATE pagos SET comprobante = ? WHERE id = ?', ['NV-' + String(rp.insertId).padStart(6, '0'), rp.insertId]);
      pagos++;
    }
    if (esc !== 'vencida') activas.push({ clienteId, desde: inicio });
  }

  // Un pago anulado, para que Auditoría lo muestre
  const [[ultimo]] = await c.query(`SELECT p.id, p.membresia_id FROM pagos p JOIN clientes cl ON cl.id = p.cliente_id WHERE cl.correo LIKE ? AND p.concepto LIKE 'Renovación%' ORDER BY p.id DESC LIMIT 1`, ['%' + DOMINIO]);
  if (ultimo) {
    await c.query("UPDATE pagos SET estado = 'Cancelado', anulado_motivo = 'Cobro duplicado (demo)', anulado_por = ?, anulado_en = NOW() WHERE id = ?", [usuarioId, ultimo.id]);
    await c.query("UPDATE clientes_membresias SET estado = 'Cancelada', observaciones = 'Cancelada por anulación del pago (demo)' WHERE id = ?", [ultimo.membresia_id]);
  }

  // Asistencias de los últimos 21 días (más gente a primera hora y en la tarde)
  for (let d = -21; d <= 0; d++) {
    const dia = diasDesdeHoy(d);
    if (dia.getDay() === 0) continue; // domingo cerrado
    const hoy = d === 0;
    for (const a of activas) {
      if (dia < a.desde || azar() > 0.55) continue;
      const h = azar() < 0.5 ? entre(6, 9) : entre(17, 21);
      if (hoy && h > new Date().getHours()) continue;
      await c.query("INSERT INTO asistencias (cliente_id, fecha_hora, estado, observaciones) VALUES (?, ?, 'Ingreso Exitoso', 'Demo')", [a.clienteId, conHora(dia, h, entre(0, 59))]);
      asistencias++;
    }
  }

  for (const r of RUTINAS) {
    const grupos = [...new Set(r.dias.flatMap(d => d.musculos.map(m => m.nombre)))];
    await c.query("INSERT INTO rutinas (nombre, dias_semana, grupos_musculares, ejercicios, estado) VALUES (?, ?, ?, ?, 'Activa')",
      [r.nombre, r.dias.map(d => NOMBRE_DIA[d.diaSemana]).join(', '), grupos.join(', '), JSON.stringify(r.dias)]);
  }
  return { clientas: CLIENTAS.length, pagos, asistencias, rutinas: RUTINAS.length };
}

(async () => {
  const c = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost', port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'girlfit_db', charset: 'utf8mb4', timezone: '-05:00'
  });
  try {
    await c.beginTransaction();
    const borrado = await borrarDemo(c);
    let creado = null;
    if (!BORRAR) creado = await crearDemo(c);
    await c.commit();
    console.log(`BD: ${process.env.DB_NAME || 'girlfit_db'}`);
    console.log(`Demo anterior borrada: ${borrado.clientas} clientas, ${borrado.rutinas} rutinas`);
    if (creado) console.log(`Demo creada: ${creado.clientas} clientas, ${creado.pagos} pagos, ${creado.asistencias} asistencias, ${creado.rutinas} rutinas`);
  } catch (e) {
    await c.rollback();
    console.error('No se cargó nada (se deshizo todo):', e.message);
    process.exitCode = 1;
  } finally {
    await c.end();
  }
})();
