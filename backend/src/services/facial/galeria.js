// =============================================
// GIRL FIT - Galería de rostros en memoria
// =============================================
// Carga los patrones del modelo activo en una matriz plana para comparar rápido
// (6 rostros contra 2500 patrones ≈ 10 ms). Los patrones nunca salen al navegador.
const { pool } = require('../../config/db');
const { CONFIG, nombreModelo } = require('./index');

const RECARGA_MAX_MS = 60 * 1000;

const VACIA = () => ({ matriz: new Float32Array(0), dim: 0, filas: [], nombres: new Map() });
let estado = { ...VACIA(), personal: VACIA(), cargadoEn: 0 };
let cargando = null;
let invalidada = true;

function matriz(vectores, filas, nombres) {
  const dim = vectores.length ? vectores[0].length : 0;
  const m = new Float32Array(vectores.length * dim);
  vectores.forEach((v, i) => m.set(v, i * dim));
  return { matriz: m, dim, filas, nombres };
}

async function cargar() {
  const [rows] = await pool.execute(
    `SELECT p.cliente_id, c.nombre, c.documento, p.descriptor_json
     FROM patrones_faciales p
     JOIN clientes c ON c.id = p.cliente_id
     WHERE p.modelo = ? AND c.estado = 'Activo' AND c.consentimiento_biometrico = 1`,
    [nombreModelo()]
  );
  const vectores = [], filas = [], nombres = new Map(), documentos = new Map();
  for (const r of rows) {
    if (r.documento) documentos.set(r.cliente_id, String(r.documento).trim());
    try {
      const v = JSON.parse(r.descriptor_json);
      if (!Array.isArray(v) || v.length === 0) continue;
      vectores.push(v); filas.push(r.cliente_id); nombres.set(r.cliente_id, r.nombre);
    } catch (e) { /* patrón corrupto: se ignora */ }
  }
  // Personal: un patrón por trabajador, sacado de su foto de perfil (solo si lo aceptó en Mi perfil; nunca las entrenadoras)
  const [personal] = await pool.execute(
    `SELECT id, nombre, descriptor_facial FROM usuarios
     WHERE estado = 'Activo' AND asistencia_facial = 1 AND descriptor_facial IS NOT NULL AND modelo_facial = ?
       AND perfil NOT LIKE 'Entrenador%'`,
    [nombreModelo()]
  );
  const vp = [], fp = [], np = new Map();
  for (const r of personal) {
    try {
      const v = JSON.parse(r.descriptor_facial);
      if (!Array.isArray(v) || v.length === 0) continue;
      vp.push(v); fp.push(r.id); np.set(r.id, r.nombre);
    } catch (e) { /* patrón corrupto: se ignora */ }
  }
  // Personal que también es clienta (mismo DNI): la cámara lo registra como personal.
  // Las entrenadoras no: marcan su turno a mano, y si también son clientas, la cámara las registra como clientas.
  const [conDni] = await pool.execute(
    "SELECT id, nombre, dni FROM usuarios WHERE estado = 'Activo' AND asistencia_facial = 1 AND dni IS NOT NULL AND dni <> '' AND perfil NOT LIKE 'Entrenador%'");
  const personalPorDni = new Map(conDni.map(u => [String(u.dni).trim(), { usuario_id: u.id, nombre: u.nombre }]));
  estado = { ...matriz(vectores, filas, nombres), documentos, personal: matriz(vp, fp, np), personalPorDni, cargadoEn: Date.now() };
  invalidada = false;
  return estado;
}

async function obtener() {
  if (invalidada || Date.now() - estado.cargadoEn > RECARGA_MAX_MS) {
    if (!cargando) cargando = cargar().finally(() => { cargando = null; });
    await cargando;
  }
  return estado;
}

// Llamar al registrar/borrar patrones o eliminar clientas
function invalidar() { invalidada = true; }

function mejorDe(g, descriptor, excluir = null) {
  if (g.filas.length === 0 || descriptor.length !== g.dim) return null;
  let mejor = -1, mejorCliente = null;
  for (let f = 0; f < g.filas.length; f++) {
    if (g.filas[f] === excluir) continue;
    let s = 0; const o = f * g.dim;
    for (let k = 0; k < g.dim; k++) s += descriptor[k] * g.matriz[o + k];
    if (s > mejor) { mejor = s; mejorCliente = g.filas[f]; }
  }
  if (mejorCliente === null) return null;
  return { id: mejorCliente, nombre: g.nombres.get(mejorCliente), similitud: mejor };
}

// Mejor coincidencia por clienta (máxima similitud entre todos sus patrones)
async function identificar(descriptor, excluirClienteId = null) {
  const r = mejorDe(await obtener(), descriptor, excluirClienteId);
  return r && { cliente_id: r.id, nombre: r.nombre, similitud: r.similitud };
}

// ¿Esta clienta es también del personal (mismo DNI, con la asistencia por cámara activada)?
async function personalDeClienta(clienteId) {
  const g = await obtener();
  const doc = g.documentos && g.documentos.get(clienteId);
  return (doc && g.personalPorDni && g.personalPorDni.get(doc)) || null;
}

// Mejor coincidencia entre el personal (asistencia del personal)
async function identificarPersonal(descriptor) {
  const r = mejorDe((await obtener()).personal, descriptor);
  return r && { usuario_id: r.id, nombre: r.nombre, similitud: r.similitud };
}

// ¿Alguno de estos descriptores ya pertenece a OTRA clienta?
async function buscarDuplicado(descriptores, excluirClienteId = null) {
  let peor = null;
  for (const d of descriptores) {
    const r = await identificar(Float32Array.from(d), excluirClienteId);
    if (r && r.similitud >= CONFIG.umbralDuplicado && (!peor || r.similitud > peor.similitud)) peor = r;
  }
  return peor;
}

module.exports = { identificar, identificarPersonal, personalDeClienta, buscarDuplicado, invalidar, obtener };
