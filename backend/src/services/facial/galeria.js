// =============================================
// GIRL FIT - Galería de rostros en memoria
// =============================================
// Guarda los patrones del modelo activo agrupados por clienta (una matriz plana por clienta) para comparar rápido.
// Los patrones nunca salen al navegador.
// Al registrar, aprender o borrar patrones de UNA clienta se recargan solo los suyos (invalidar(clienteId)); la
// recarga completa queda para cambios generales (invalidar() sin clienta) y de respaldo cada RECARGA_COMPLETA_MS.
const { pool } = require('../../config/db');
const { CONFIG, nombreModelo } = require('./index');
const { deBinario } = require('./descriptor');

const RECARGA_COMPLETA_MS = 10 * 60 * 1000;
const SQL = `SELECT p.cliente_id, c.nombre, p.descriptor
     FROM patrones_faciales p
     JOIN clientes c ON c.id = p.cliente_id
     WHERE p.modelo = ? AND c.estado = 'Activo' AND c.consentimiento_biometrico = 1`;

// clientas: Map cliente_id -> { nombre, m: Float32Array (n * dim), n }
let estado = { clientas: new Map(), dim: 0, patrones: 0, cargadoEn: 0 };
let completa = true;          // hace falta recargar todo
const pendientes = new Set(); // clientas cuyos patrones cambiaron
let cargando = null;

// Agrupa las filas de la BD por clienta (los patrones dañados se ignoran)
function agrupar(rows) {
  const porClienta = new Map();
  let dim = 0;
  for (const r of rows) {
    const v = deBinario(r.descriptor);
    if (!v || (dim && v.length !== dim)) continue;
    dim = v.length;
    let c = porClienta.get(r.cliente_id);
    if (!c) porClienta.set(r.cliente_id, c = { nombre: r.nombre, vectores: [] });
    c.vectores.push(v);
  }
  const clientas = new Map();
  for (const [id, { nombre, vectores }] of porClienta) {
    const m = new Float32Array(vectores.length * dim);
    vectores.forEach((v, i) => m.set(v, i * dim));
    clientas.set(id, { nombre, m, n: vectores.length });
  }
  return { clientas, dim };
}

const contarPatrones = (clientas) => { let n = 0; for (const c of clientas.values()) n += c.n; return n; };

async function cargarTodo() {
  completa = false;
  pendientes.clear(); // lo que se invalide durante la carga vuelve a quedar pendiente y se recarga después
  const [rows] = await pool.execute(SQL, [nombreModelo()]);
  // El personal no se reconoce con la cámara: marca su turno a mano (menú de su foto -> Iniciar mi turno)
  const { clientas, dim } = agrupar(rows);
  estado = { clientas, dim, patrones: contarPatrones(clientas), cargadoEn: Date.now() };
}

async function cargarClientas() {
  const ids = [...pendientes];
  pendientes.clear();
  const [rows] = await pool.query(SQL + ' AND p.cliente_id IN (?)', [nombreModelo(), ids]);
  const nuevas = agrupar(rows);
  if (estado.dim && nuevas.dim && nuevas.dim !== estado.dim) { completa = true; return; } // cambió el modelo
  // Copia nueva del mapa: quien está comparando con la anterior no ve cambios a medias
  const clientas = new Map(estado.clientas);
  for (const id of ids) {
    const c = nuevas.clientas.get(id);
    if (c) clientas.set(id, c); else clientas.delete(id); // sin patrones, inactiva o sin consentimiento: sale
  }
  estado = { clientas, dim: estado.dim || nuevas.dim, patrones: contarPatrones(clientas), cargadoEn: estado.cargadoEn };
}

const necesitaCarga = () => completa || pendientes.size > 0 || Date.now() - estado.cargadoEn > RECARGA_COMPLETA_MS;

async function obtener() {
  // Hasta dos vueltas: si se invalidó durante una carga, la siguiente trae lo nuevo
  for (let vuelta = 0; vuelta < 2 && necesitaCarga(); vuelta++) {
    if (!cargando) {
      const tarea = (completa || Date.now() - estado.cargadoEn > RECARGA_COMPLETA_MS) ? cargarTodo() : cargarClientas();
      cargando = tarea.finally(() => { cargando = null; });
    }
    await cargando;
  }
  return estado;
}

// Llamar al registrar/borrar patrones o cambiar/eliminar clientas. Con clienteId recarga solo a esa clienta.
function invalidar(clienteId) {
  const id = Number(clienteId);
  if (Number.isInteger(id) && id > 0) pendientes.add(id); else completa = true;
}

// Mejor y segunda mejor clienta en una sola pasada (para cada clienta cuenta su patrón más parecido)
function comparar(g, descriptor, excluir = null) {
  const r = { mejor: null, segunda: null };
  if (!g.dim || descriptor.length !== g.dim) return r;
  const dim = g.dim;
  let s1 = -Infinity, s2 = -Infinity, id1 = null, id2 = null;
  for (const [id, c] of g.clientas) {
    if (id === excluir) continue;
    let max = -Infinity;
    for (let o = 0, fin = c.n * dim; o < fin; o += dim) {
      let s = 0;
      for (let k = 0; k < dim; k++) s += descriptor[k] * c.m[o + k];
      if (s > max) max = s;
    }
    if (max > s1) { s2 = s1; id2 = id1; s1 = max; id1 = id; } else if (max > s2) { s2 = max; id2 = id; }
  }
  const armar = (id, s) => id === null ? null : { cliente_id: id, nombre: g.clientas.get(id).nombre, similitud: s };
  r.mejor = armar(id1, s1); r.segunda = armar(id2, s2);
  return r;
}

// Mejor coincidencia por clienta (máxima similitud entre todos sus patrones)
async function identificar(descriptor, excluirClienteId = null) {
  return comparar(await obtener(), descriptor, excluirClienteId).mejor;
}

// La mejor y la segunda clienta más parecidas (la cámara exige que la diferencia entre ambas sea clara)
async function identificarConSegunda(descriptor) {
  return comparar(await obtener(), descriptor);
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

module.exports = { identificar, identificarConSegunda, buscarDuplicado, invalidar, obtener };
