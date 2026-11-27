// =============================================
// GIRL FIT - Combos con descuento (pedido del docente)
// =============================================
// "Creatina + guantes = total - oferta". Un combo junta productos (cada uno con su cantidad) y un descuento en
// soles. Si el carrito trae esos productos, el descuento sale solo, una vez por cada combo completo, en la web, la
// app y el carrito del panel. No se suma a la oferta ni al precio de socia: el combo se calcula sobre el precio normal
// y la clienta paga lo más barato (el combo, o sus productos con oferta/precio de socia), como con las ofertas.
// Nunca deja un combo en cero. Si dos combos se pisan, se aplica primero el de mayor descuento.
// Eliminar = estado 'Eliminado' (borrado lógico: las ventas pasadas lo siguen nombrando en combos_texto).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const { precioVigente, fechaLocal } = require('../utils/constantes');

const MAX_PRODUCTOS = 6;
const centimos = (n) => Math.round(Number(n) * 100);

// Combos con sus productos. soloVigentes: activos, sin vencer y con todos sus productos activos (los que se aplican)
async function listar({ soloVigentes = false } = {}) {
  const [combos] = await pool.query(
    `SELECT id, nombre, descuento, DATE_FORMAT(vigente_hasta, '%Y-%m-%d') AS vigente_hasta, estado, DATE_FORMAT(creado_en, '%Y-%m-%d %H:%i') AS creado_en
       FROM combos WHERE ${soloVigentes ? "estado = 'Activo' AND (vigente_hasta IS NULL OR vigente_hasta >= CURDATE())" : "estado <> 'Eliminado'"}
      ORDER BY estado = 'Activo' DESC, descuento DESC, id DESC`);
  if (!combos.length) return [];
  const [items] = await pool.query(
    `SELECT cp.combo_id, cp.producto_id, cp.cantidad, p.nombre, p.precio, p.precio_oferta, p.oferta_hasta, p.estado, p.stock
       FROM combos_productos cp JOIN productos p ON p.id = cp.producto_id WHERE cp.combo_id IN (?) ORDER BY cp.combo_id, p.nombre`, [combos.map(c => c.id)]);
  const lista = combos.map(c => {
    const productos = items.filter(i => i.combo_id === c.id).map(i => ({
      id: i.producto_id, nombre: i.nombre, cantidad: i.cantidad, base: Number(i.precio), precio: precioVigente(i), activo: i.estado === 'Activo', stock: i.stock
    }));
    // Precio normal (sin ofertas) y lo que costarían hoy sueltos (con sus ofertas)
    const normal = productos.reduce((t, p) => t + centimos(p.base) * p.cantidad, 0) / 100;
    const hoy = productos.reduce((t, p) => t + centimos(p.precio) * p.cantidad, 0) / 100;
    const descuento = Number(c.descuento);
    const precioCombo = Math.max(0, Math.round((normal - descuento) * 100) / 100);
    return {
      ...c, descuento, productos, precio_normal: normal, precio_combo: precioCombo, precio_hoy: hoy,
      ahorro: Math.max(0, Math.round((hoy - precioCombo) * 100) / 100),
      vencido: !!(c.vigente_hasta && c.vigente_hasta < fechaLocal()), completo: productos.every(p => p.activo)
    };
  });
  return soloVigentes ? lista.filter(c => c.completo && c.productos.length) : lista;
}

// Lo que ve la clienta en la web y la app (sin datos internos)
async function publicos() {
  return (await listar({ soloVigentes: true })).map(c => ({
    // Frente a lo que cuestan hoy sueltos (si una oferta ya es más barata, el combo no se muestra)
    id: c.id, nombre: c.nombre, descuento: c.ahorro, precio_normal: c.precio_hoy, precio_combo: Math.min(c.precio_hoy, c.precio_combo), vigente_hasta: c.vigente_hasta,
    disponible: c.productos.every(p => p.stock >= p.cantidad),
    productos: c.productos.map(p => ({ id: p.id, nombre: p.nombre, cantidad: p.cantidad, precio: p.precio }))
  })).filter(c => c.descuento > 0);
}

function limpiar(d = {}) {
  const nombre = validar.textoLibre(d.nombre, { campo: 'El nombre del combo', obligatorio: true, max: 100, real: true, min: 3 });
  const lista = Array.isArray(d.productos) ? d.productos : [];
  if (!lista.length) throw new AppError('Elige los productos del combo.');
  if (lista.length > MAX_PRODUCTOS) throw new AppError(`Un combo puede tener hasta ${MAX_PRODUCTOS} productos distintos.`);
  const productos = lista.map((p, i) => ({
    id: validar.entero(p && p.id, { campo: `El producto ${i + 1}`, min: 1, max: 2147483647 }),
    cantidad: validar.entero(p && p.cantidad, { campo: `La cantidad del producto ${i + 1}`, min: 1, max: 10, porDefecto: 1 })
  }));
  if (new Set(productos.map(p => p.id)).size !== productos.length) throw new AppError('Cada producto va una sola vez en el combo (sube su cantidad).');
  if (productos.reduce((t, p) => t + p.cantidad, 0) < 2) throw new AppError('Un combo necesita al menos 2 unidades (dos productos, o 2 del mismo).');
  const descuento = validar.monto(d.descuento, { campo: 'El descuento del combo', min: 0, max: 100000 });
  if (!(descuento > 0)) throw new AppError('El descuento del combo debe ser mayor que 0.');
  const vigente_hasta = validar.fecha(d.vigente_hasta, { campo: 'La fecha "válido hasta"', obligatorio: false, tipo: 'proximo' });
  const estado = d.estado === 'Inactivo' ? 'Inactivo' : 'Activo';
  return { nombre, productos, descuento, vigente_hasta, estado };
}

// El descuento tiene que dejar algo que cobrar: menor que el precio de los productos del combo
async function revisarProductos(productos, descuento) {
  const [filas] = await pool.query("SELECT id, nombre, precio, precio_oferta, oferta_hasta FROM productos WHERE id IN (?) AND estado = 'Activo'", [productos.map(p => p.id)]);
  if (filas.length !== productos.length) throw new AppError('Algún producto del combo no existe o no está activo.');
  const normal = productos.reduce((t, p) => t + centimos(filas.find(f => f.id === p.id).precio) * p.cantidad, 0); // precio normal, sin ofertas
  if (centimos(descuento) >= normal) throw new AppError(`El descuento debe ser menor que el precio de los productos (S/ ${(normal / 100).toFixed(2)}).`);
}

async function guardar(datos, usuarioId, id = null) {
  const c = limpiar(datos);
  await revisarProductos(c.productos, c.descuento);
  // Mismo nombre que uno eliminado: se reutiliza ese combo (borrado lógico, sin duplicar); con uno vivo, se avisa
  const reutilizar = require('../utils/reutilizar');
  await reutilizar.exigirNombreLibre('combos', c.nombre, { excepto: id, que: 'un combo llamado' });
  const eliminado = id ? null : await reutilizar.eliminadoConNombre('combos', c.nombre);
  const con = await pool.getConnection();
  try {
    await con.beginTransaction();
    if (id || eliminado) {
      const [r] = await con.query(`UPDATE combos SET nombre = ?, descuento = ?, vigente_hasta = ?, estado = ? WHERE id = ?${eliminado ? '' : " AND estado <> 'Eliminado'"}`, [c.nombre, c.descuento, c.vigente_hasta, c.estado, id || eliminado]);
      if (eliminado) id = eliminado;
      if (!r.affectedRows) throw new AppError('No encontramos ese combo.', 404);
      await con.query('DELETE FROM combos_productos WHERE combo_id = ?', [id]); // la composición se vuelve a escribir (no es un dato que se elimine)
    } else {
      const [r] = await con.query('INSERT INTO combos (nombre, descuento, vigente_hasta, estado, creado_por) VALUES (?, ?, ?, ?, ?)', [c.nombre, c.descuento, c.vigente_hasta, c.estado, usuarioId || null]);
      id = r.insertId;
    }
    await con.query('INSERT INTO combos_productos (combo_id, producto_id, cantidad) VALUES ?', [c.productos.map(p => [id, p.id, p.cantidad])]);
    await con.commit();
  } catch (e) { await con.rollback(); throw e; } finally { con.release(); }
  return (await listar()).find(x => x.id === Number(id));
}

async function cambiarEstado(id, estado) {
  if (!['Activo', 'Inactivo', 'Eliminado'].includes(estado)) throw new AppError('Estado inválido.');
  const [[c]] = await pool.query("SELECT id, nombre FROM combos WHERE id = ? AND estado <> 'Eliminado'", [Number(id) || 0]);
  if (!c) throw new AppError('No encontramos ese combo.', 404);
  await pool.query('UPDATE combos SET estado = ? WHERE id = ?', [estado, c.id]);
  return c;
}

// Descuento de combos para las líneas de un carrito ya con sus precios: lineas = [{ id, cantidad, precio, base }]
// (precio = lo que se cobra hoy, con oferta o precio de socia; base = precio normal). No se suman: el combo sale del
// precio normal y solo se aplica si queda más barato; su "descuento" es lo que ahorra frente a pagarlos sueltos.
// Devuelve el total descontado, los combos aplicados y cuánto le toca a cada producto (para el detalle de la venta).
function aplicar(lineas, combos) {
  const quedan = new Map(lineas.map(l => [l.id, l.cantidad]));
  const precio = new Map(lineas.map(l => [l.id, centimos(l.precio)]));
  const base = new Map(lineas.map(l => [l.id, centimos(l.base !== undefined ? l.base : l.precio)]));
  const porProducto = new Map();
  const aplicados = [];
  let total = 0;
  for (const c of [...combos].sort((a, b) => b.descuento - a.descuento)) {
    const veces = Math.min(...c.productos.map(p => Math.floor((quedan.get(p.id) || 0) / p.cantidad)));
    if (!(veces > 0)) continue;
    // Lo más barato entre el combo (desde el precio normal, nunca en cero) y los productos sueltos con su descuento
    const valor = c.productos.reduce((t, p) => t + precio.get(p.id) * p.cantidad, 0);
    const valorBase = c.productos.reduce((t, p) => t + base.get(p.id) * p.cantidad, 0);
    const precioCombo = valorBase - Math.min(centimos(c.descuento), valorBase - 1);
    const porVez = valor - precioCombo;
    if (porVez <= 0) continue; // sueltos ya salen igual o más baratos
    c.productos.forEach(p => quedan.set(p.id, quedan.get(p.id) - p.cantidad * veces));
    // Reparto del descuento entre sus productos, según lo que pesa cada uno (el último se lleva el redondeo)
    let repartido = 0;
    c.productos.forEach((p, i) => {
      const parte = i === c.productos.length - 1 ? porVez - repartido : Math.round(porVez * precio.get(p.id) * p.cantidad / valor);
      repartido += parte;
      porProducto.set(p.id, (porProducto.get(p.id) || 0) + parte * veces);
    });
    total += porVez * veces;
    aplicados.push({ id: c.id, nombre: c.nombre, veces, descuento: porVez * veces / 100 });
  }
  return { descuento: total / 100, aplicados, porProducto: new Map([...porProducto].map(([k, v]) => [k, v / 100])) };
}

// "Combo Fuerza ×2 (−S/ 20.00) · Combo Inicio (−S/ 5.00)": queda guardado en la venta
const texto = (aplicados) => (aplicados.length ? aplicados.map(a => `${a.nombre}${a.veces > 1 ? ` ×${a.veces}` : ''} (−S/ ${a.descuento.toFixed(2)})`).join(' · ').slice(0, 255) : null);

module.exports = { listar, publicos, guardar, cambiarEstado, aplicar, texto, MAX_PRODUCTOS };
