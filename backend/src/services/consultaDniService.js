// =============================================
// GIRL FIT - Consulta de DNI (RENIEC) con varios proveedores y memoria
// =============================================
// RENIEC no tiene API pública gratuita: se usan empresas que revenden la consulta con cuota mensual. Se prueban
// en orden (DNI_PROVEEDORES; por defecto factiliza, apisperu, decolecta) solo los que tengan su token en el .env:
// si uno agotó su cuota, no responde o falla, se pasa al siguiente. Si un proveedor dice que el DNI no existe,
// no se gastan consultas en los demás. Factiliza va primero porque es el único que trae la fecha de nacimiento.
// Cada DNI encontrado se guarda en dni_verificados: no se vuelve a consultar (ahorra cuota) y es la fuente del
// nombre oficial que el servidor usa al inscribir (el nombre que mande el navegador no se toma en cuenta).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');

const ESPERA_MS = 8000; // la inscripción no se queda colgada si un proveedor no responde
const limpio = (t) => String(t || '').replace(/\s+/g, ' ').trim().toUpperCase();

// Fecha de nacimiento como AAAA-MM-DD (los proveedores usan AAAA-MM-DD, DD/MM/AAAA o fecha ISO); si no viene, null
function fecha(v) {
  const t = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (!m) { const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); if (d) m = [null, d[3], d[2], d[1]]; }
  if (!m) return null;
  const [a, mes, dia] = [+m[1], +m[2], +m[3]];
  const f = new Date(a, mes - 1, dia);
  if (f.getFullYear() !== a || f.getMonth() !== mes - 1 || a < 1900 || f > new Date()) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

// Cada proveedor devuelve { nombres, apellido_paterno, apellido_materno, fecha_nacimiento? } o null si el DNI no existe
const PROVEEDORES = {
  decolecta: {
    token: () => process.env.DECOLECTA_TOKEN,
    pedir: (dni, token) => fetch(`https://api.decolecta.com/v1/reniec/dni?numero=${dni}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }),
    leer: (d) => (d && d.first_name ? { nombres: d.first_name, apellido_paterno: d.first_last_name, apellido_materno: d.second_last_name } : null)
  },
  apisperu: {
    token: () => process.env.APISPERU_TOKEN,
    pedir: (dni, token) => fetch(`https://dniruc.apisperu.com/api/v1/dni/${dni}?token=${encodeURIComponent(token)}`,
      { headers: { Accept: 'application/json' } }),
    leer: (d) => (d && d.nombres && d.success !== false ? { nombres: d.nombres, apellido_paterno: d.apellidoPaterno, apellido_materno: d.apellidoMaterno } : null)
  },
  factiliza: {
    token: () => process.env.FACTILIZA_TOKEN,
    pedir: (dni, token) => fetch(`https://api.factiliza.com/v1/dni/info/${dni}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }),
    leer: (d) => {
      const x = d && (d.data || d);
      return x && x.nombres ? { nombres: x.nombres, apellido_paterno: x.apellido_paterno, apellido_materno: x.apellido_materno, fecha_nacimiento: x.fecha_nacimiento } : null;
    }
  }
};

function orden() {
  const pedidos = String(process.env.DNI_PROVEEDORES || 'factiliza,apisperu,decolecta').split(',').map(s => s.trim().toLowerCase());
  return pedidos.filter(n => PROVEEDORES[n] && PROVEEDORES[n].token());
}

const resultado = (fila, desdeMemoria) => ({
  numero: fila.documento, nombres: fila.nombres, apellido_paterno: fila.apellido_paterno, apellido_materno: fila.apellido_materno,
  nombre_completo: fila.nombre_completo, fecha_nacimiento: fila.fecha_nacimiento ? fecha(fila.fecha_nacimiento instanceof Date ? require('../utils/constantes').fechaLocal(fila.fecha_nacimiento) : fila.fecha_nacimiento) : null,
  proveedor: fila.proveedor, desde_memoria: desdeMemoria
});

async function enMemoria(dni) {
  const [[f]] = await pool.query('SELECT * FROM dni_verificados WHERE documento = ?', [dni]);
  return f || null;
}

// DNI que un proveedor dijo que no existen: hasta que acabe el día no se vuelven a consultar (un número mal escrito
// que se intenta varias veces no gasta la cuota). Vive en la memoria del servidor: al reiniciar se olvida.
const noExisten = new Map(); // dni -> 'AAAA-MM-DD'
const hoy = () => require('../utils/constantes').fechaLocal(new Date());
const NO_EXISTE = 'El DNI no existe en RENIEC o no tiene datos. Revisa el número o escribe el nombre a mano.';

// Si el DNI ya es de una clienta del sistema, se avisa sin gastar consulta (no se puede inscribir dos veces)
// Clienta del sistema con ese DNI (de cualquier estado, también dada de baja), con su última membresía
async function clientaConDni(dni) {
  const [[c]] = await pool.query(
    `SELECT c.id, c.nombre, c.nombres, c.apellidos, c.documento, c.telefono, c.correo, c.direccion, c.estado, c.nombre_verificado,
            DATE_FORMAT(c.fecha_nacimiento, '%Y-%m-%d') AS fecha_nacimiento,
            m.tipo AS membresia, DATE_FORMAT(m.fecha_vencimiento, '%Y-%m-%d') AS vence, m.estado AS estado_membresia
     FROM clientes c
     LEFT JOIN clientes_membresias m ON m.id = (SELECT id FROM clientes_membresias WHERE cliente_id = c.id AND estado <> 'Cancelada' ORDER BY fecha_vencimiento DESC LIMIT 1)
     WHERE c.documento = ? ORDER BY c.estado = 'Eliminado', c.id DESC LIMIT 1`, [dni]);
  return c || null;
}
// Nombres y apellidos guardados (los antiguos tienen solo "nombre": se separan dos palabras de apellido)
function partesNombre(c) {
  if (c.nombres || c.apellidos) return { nombres: c.nombres || '', apellidos: c.apellidos || '' };
  const p = String(c.nombre || '').trim().split(/\s+/);
  return p.length > 2 ? { nombres: p.slice(0, -2).join(' '), apellidos: p.slice(-2).join(' ') } : { nombres: p[0] || '', apellidos: p.slice(1).join(' ') };
}

// enPanel: la Inscripción del panel (resumen de la clienta inscrita o autollenado de la ex clienta, sin gastar consulta).
// La web la usa para comprobar el nombre oficial: ahí siempre se consulta como antes.
async function consultar(numero, { enPanel = false } = {}) {
  const dni = String(numero || '').trim();
  if (!/^\d{8}$/.test(dni)) throw new AppError('DNI inválido');

  // Ya está en el sistema: no se gasta la consulta (pedido de la dueña, 17/11/2026)
  const clienta = enPanel ? await clientaConDni(dni) : null;
  if (clienta && clienta.estado !== 'Eliminado') {
    throw new AppError('Esta clienta ya está inscrita.', 409, {
      ya_inscrita: true, cliente_id: clienta.id, nombre: clienta.nombre, documento: clienta.documento, telefono: clienta.telefono,
      correo: clienta.correo, estado: clienta.estado, membresia: clienta.membresia, vence: clienta.vence, estado_membresia: clienta.estado_membresia
    });
  }
  if (clienta) {
    // Fue clienta y la dieron de baja: se devuelven sus datos para no llenar todo de nuevo (al inscribirla se recicla)
    const { nombres, apellidos } = partesNombre(clienta);
    return {
      numero: dni, ex_clienta: true, nombre_verificado: !!clienta.nombre_verificado, nombres, apellidos, nombre_completo: clienta.nombre,
      fecha_nacimiento: clienta.fecha_nacimiento, telefono: clienta.telefono, correo: clienta.correo, direccion: clienta.direccion,
      membresia: clienta.membresia, vence: clienta.vence
    };
  }

  const guardado = await enMemoria(dni);
  if (guardado) return resultado(guardado, true);

  if (noExisten.get(dni) === hoy()) throw new AppError(NO_EXISTE, 404, { desde_memoria: true });

  const proveedores = orden();
  if (!proveedores.length) throw new AppError('Consulta de DNI no configurada (pon el token de Decolecta, Apisperu o Factiliza en el .env)', 503);

  const fallos = [];
  for (const nombre of proveedores) {
    const p = PROVEEDORES[nombre];
    let res;
    try {
      res = await Promise.race([p.pedir(dni, p.token()),
        new Promise((_, mal) => setTimeout(() => mal(Object.assign(new Error('tiempo'), { name: 'TimeoutError' })), ESPERA_MS))]);
    } catch (e) {
      fallos.push(`${nombre}: ${e.name === 'TimeoutError' ? 'no respondió' : 'sin conexión'}`);
      continue;
    }
    const datos = await res.json().catch(() => null);
    if (res.status === 404 || (res.ok && datos && !p.leer(datos))) {
      if (noExisten.size > 5000) noExisten.clear(); // por si acaso: no crece sin límite
      noExisten.set(dni, hoy());
      throw new AppError(NO_EXISTE, 404);
    }
    if (!res.ok) { // cuota agotada (402/429), token vencido (401/403) o caída del proveedor: se prueba el siguiente
      fallos.push(`${nombre}: ${res.status}`);
      console.warn(`[DNI] ${nombre} respondió ${res.status}; se prueba el siguiente proveedor`);
      continue;
    }
    const n = p.leer(datos);
    const fila = {
      documento: dni, nombres: limpio(n.nombres), apellido_paterno: limpio(n.apellido_paterno), apellido_materno: limpio(n.apellido_materno),
      fecha_nacimiento: fecha(n.fecha_nacimiento), proveedor: nombre
    };
    fila.nombre_completo = [fila.nombres, fila.apellido_paterno, fila.apellido_materno].filter(Boolean).join(' ');
    await pool.query(
      `INSERT INTO dni_verificados (documento, nombres, apellido_paterno, apellido_materno, nombre_completo, fecha_nacimiento, proveedor) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE nombres = VALUES(nombres), apellido_paterno = VALUES(apellido_paterno), apellido_materno = VALUES(apellido_materno),
         nombre_completo = VALUES(nombre_completo), fecha_nacimiento = VALUES(fecha_nacimiento), proveedor = VALUES(proveedor), consultado_en = NOW()`,
      [fila.documento, fila.nombres, fila.apellido_paterno, fila.apellido_materno, fila.nombre_completo, fila.fecha_nacimiento, fila.proveedor]);
    return resultado(fila, false);
  }
  console.warn('[DNI] Ningún proveedor respondió:', fallos.join('; '));
  throw new AppError('No se pudo consultar el DNI (los servicios de consulta no respondieron o agotaron su cuota del mes). Escribe el nombre a mano.', 502);
}

// Datos oficiales de un DNI ya consultado (o null): el servidor los usa en vez de los que escribió el navegador
async function datosOficiales(documento) {
  if (!/^\d{8}$/.test(String(documento || ''))) return null;
  const f = await enMemoria(String(documento));
  return f ? resultado(f, true) : null;
}

// Ley 29733 (guardar solo lo necesario) y protección de menores: RENIEC también da los nombres de menores de edad.
// Un DNI consultado que a los 30 días no es clienta, apoderado de una clienta, repartidor ni postulación pendiente
// se borra de verdad: es una copia temporal de datos de RENIEC, no un registro del gimnasio (como la biometría).
// Si más adelante esa persona se inscribe, se vuelve a consultar.
const DIAS_CONSULTA = 30;
async function borrarConsultasSinUso() {
  const [r] = await pool.query(
    `DELETE FROM dni_verificados
     WHERE consultado_en < NOW() - INTERVAL ? DAY
       AND documento NOT IN (SELECT documento FROM clientes WHERE documento IS NOT NULL)
       AND documento NOT IN (SELECT apoderado_documento FROM clientes WHERE apoderado_documento IS NOT NULL)
       AND documento NOT IN (SELECT dni FROM repartidores WHERE dni IS NOT NULL AND estado <> 'Eliminado')
       AND documento NOT IN (SELECT dni FROM postulaciones_repartidor WHERE dni IS NOT NULL AND estado = 'Pendiente')`, [DIAS_CONSULTA]);
  return r.affectedRows;
}

module.exports = { consultar, datosOficiales, borrarConsultasSinUso, DIAS_CONSULTA, PROVEEDORES };
