// =============================================
// GIRL FIT - Galería de rostros en memoria
// =============================================
// Carga los patrones del modelo activo en una matriz plana para comparar rápido
// (6 rostros contra 2500 patrones ≈ 10 ms). Los patrones nunca salen al navegador.
const { pool } = require('../../config/db');
const { CONFIG, nombreModelo } = require('./index');

const RECARGA_MAX_MS = 60 * 1000;

let estado = { matriz: new Float32Array(0), dim: 0, filas: [], nombres: new Map(), cargadoEn: 0 };
let cargando = null;
let invalidada = true;

async function cargar() {
  const [rows] = await pool.execute(
    `SELECT p.cliente_id, c.nombre, p.descriptor_json
     FROM patrones_faciales p
     JOIN clientes c ON c.id = p.cliente_id
     WHERE p.modelo = ? AND c.estado = 'Activo' AND c.consentimiento_biometrico = 1`,
    [nombreModelo()]
  );
  const vectores = [], filas = [], nombres = new Map();
  for (const r of rows) {
    try {
      const v = JSON.parse(r.descriptor_json);
      if (!Array.isArray(v) || v.length === 0) continue;
      vectores.push(v); filas.push(r.cliente_id); nombres.set(r.cliente_id, r.nombre);
    } catch (e) { /* patrón corrupto: se ignora */ }
  }
  const dim = vectores.length ? vectores[0].length : 0;
  const matriz = new Float32Array(vectores.length * dim);
  vectores.forEach((v, i) => matriz.set(v, i * dim));
  estado = { matriz, dim, filas, nombres, cargadoEn: Date.now() };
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

// Mejor coincidencia por clienta (máxima similitud entre todos sus patrones)
async function identificar(descriptor, excluirClienteId = null) {
  const g = await obtener();
  if (g.filas.length === 0 || descriptor.length !== g.dim) return null;
  let mejor = -1, mejorCliente = null;
  for (let f = 0; f < g.filas.length; f++) {
    if (g.filas[f] === excluirClienteId) continue;
    let s = 0; const o = f * g.dim;
    for (let k = 0; k < g.dim; k++) s += descriptor[k] * g.matriz[o + k];
    if (s > mejor) { mejor = s; mejorCliente = g.filas[f]; }
  }
  if (mejorCliente === null) return null;
  return { cliente_id: mejorCliente, nombre: g.nombres.get(mejorCliente), similitud: mejor };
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

module.exports = { identificar, buscarDuplicado, invalidar, obtener };
