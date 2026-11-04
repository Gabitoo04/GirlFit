// Valores compartidos entre módulos (deben coincidir con los ENUM de la BD)
const METODOS_PAGO = ['Efectivo', 'Yape', 'Plin', 'Transferencia', 'Tarjeta'];

// Fechas como 'YYYY-MM-DD' en hora LOCAL (toISOString usaría UTC y después de las 19:00 daría el día siguiente)
// FECHA: texto 'AAAA-MM-DD' que existe en el calendario (no 2026-02-31) y dentro del rango general (ver
// RANGOS_FECHA): ninguna fecha del sistema puede irse a años absurdos como 2030 o 1800 (pedido del docente).
// Se usa igual que la expresión regular de antes: FECHA.test('2026-11-04')
const FECHA = { test: (v) => esFechaReal(v) && enRango(String(v), 'general') };

function esFechaReal(v) {
  const t = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const [a, m, d] = t.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d;
}

function fechaLocal(fecha = new Date()) {
  const d = new Date(fecha);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sumarDias(fechaTexto, dias) {
  const [a, m, d] = fechaTexto.split('-').map(Number);
  return fechaLocal(new Date(a, m - 1, d + dias));
}

function sumarAnios(fechaTexto, anios) {
  const [a, m, d] = fechaTexto.split('-').map(Number);
  return fechaLocal(new Date(a + anios, m - 1, d));
}

// Límites de cada tipo de fecha: [mínimo, máximo] como 'AAAA-MM-DD'. Los MISMOS que el panel
// (frontend/panel-react/src/nucleo/fechas.js), que los usa en el calendario de cada campo.
const RANGOS_FECHA = {
  general: (h) => ['1900-01-01', sumarAnios(h, 2)],
  nacimiento: (h) => [sumarAnios(h, -110), h], // nunca futura; hasta 110 años
  filtro: (h) => ['2000-01-01', h], // reportes, caja, auditoría, horas del personal: lo que ya pasó
  hastaUnAnio: (h) => ['2000-01-01', sumarAnios(h, 1)], // fin de una oferta, carrusel, inicio de una membresía
  proximo: (h) => [h, sumarAnios(h, 1)], // una clase de un solo día: desde hoy hasta 1 año
  cercano: (h) => [sumarAnios(h, -1), sumarAnios(h, 1)], // inicio de una rutina
  congelar: (h) => [h, sumarDias(h, 60)], // un congelamiento empieza hoy o en los próximos 60 días
  vencimiento: (h) => ['2000-01-01', sumarAnios(h, 2)]
};
const rangoFecha = (tipo = 'general', hoy = fechaLocal()) => (RANGOS_FECHA[tipo] || RANGOS_FECHA.general)(hoy);
const enRango = (t, tipo) => { const [min, max] = rangoFecha(tipo); return t >= min && t <= max; };

// Precio que se cobra hoy: la oferta si existe, es menor que el precio y no venció (oferta_hasta incluido)
function precioVigente(item, hoy = fechaLocal()) {
  const precio = Number(item.precio);
  const oferta = item.precio_oferta === null || item.precio_oferta === undefined || item.precio_oferta === '' ? null : Number(item.precio_oferta);
  if (oferta === null || !(oferta > 0) || oferta >= precio) return precio;
  if (item.oferta_hasta) {
    const hasta = item.oferta_hasta instanceof Date ? fechaLocal(item.oferta_hasta) : String(item.oferta_hasta).slice(0, 10);
    if (hasta < hoy) return precio;
  }
  return oferta;
}

// Descuento para socias (pedido del docente): cada producto tiene su % de 0 a 15. Lo recibe solo quien tiene una
// membresía vigente. Si el producto además está en oferta, se cobra el menor de los dos precios (no se suman).
const MAX_DESCUENTO_SOCIAS = 15;
function precioParaSocia(item, hoy = fechaLocal()) {
  const vigente = precioVigente(item, hoy);
  const pct = Math.min(MAX_DESCUENTO_SOCIAS, Math.max(0, Number(item.descuento_socias) || 0));
  if (!pct) return vigente;
  // Al céntimo: 49.90 con 10% = 44.91
  const conDescuento = Math.round(Math.round(Number(item.precio) * 100) * (100 - pct) / 100) / 100;
  return Math.min(vigente, conDescuento);
}

// Agrega precio_vigente y en_oferta a un plan o producto (para mostrar en pantallas)
function conPrecioVigente(item) {
  const vigente = precioVigente(item);
  return { ...item, precio_vigente: vigente, en_oferta: vigente < Number(item.precio) };
}

// Valida y limpia precio_oferta / oferta_hasta (vacío = sin oferta). Lanza el error con el mensaje dado.
function validarOferta(datos, precioActual, Error) {
  if (datos.precio_oferta !== undefined) {
    if (datos.precio_oferta === '' || datos.precio_oferta === null) datos.precio_oferta = null;
    else {
      // Mismo formato que cualquier monto: hasta 2 decimales, sin "1e3" (lanza AppError con el motivo)
      const o = require('./validar').monto(datos.precio_oferta, { campo: 'El precio de oferta', max: 100000 });
      const precio = Number(datos.precio !== undefined ? datos.precio : precioActual);
      if (isFinite(precio) && o >= precio) throw new Error('El precio de oferta debe ser menor que el precio normal.');
      datos.precio_oferta = o;
    }
  }
  if (datos.oferta_hasta !== undefined) {
    if (!datos.oferta_hasta) datos.oferta_hasta = null;
    else datos.oferta_hasta = require('./validar').fecha(datos.oferta_hasta, { campo: 'La fecha de fin de oferta', tipo: 'hastaUnAnio' });
  }
}

// Entrenadoras: marcan su asistencia a mano en el panel, nunca con la cámara (el nombre del perfil lo edita el Admin)
const esEntrenador = (perfil) => /^entrenador/i.test(String(perfil || '').trim());

module.exports = { esEntrenador, METODOS_PAGO, FECHA, esFechaReal, rangoFecha, fechaLocal, sumarDias, sumarAnios, precioVigente, precioParaSocia, MAX_DESCUENTO_SOCIAS, conPrecioVigente, validarOferta };
