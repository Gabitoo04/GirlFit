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
async function clientaConDni(dni) {
  const [[c]] = await pool.query("SELECT id, nombre FROM clientes WHERE documento = ? AND estado <> 'Eliminado' LIMIT 1", [dni]);
  return c || null;
}

async function consultar(numero) {
  const dni = String(numero || '').trim();
  if (!/^\d{8}$/.test(dni)) throw new AppError('DNI inválido');

  const clienta = await clientaConDni(dni);
  if (clienta) throw new AppError('Esta clienta ya está inscrita.', 409, { ya_inscrita: true, cliente_id: clienta.id, nombre: clienta.nombre });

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

module.exports = { consultar, datosOficiales, PROVEEDORES };
