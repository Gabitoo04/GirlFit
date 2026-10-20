// Valores compartidos entre módulos (deben coincidir con los ENUM de la BD)
const METODOS_PAGO = ['Efectivo', 'Yape', 'Plin', 'Transferencia', 'Tarjeta'];

// Fechas como 'YYYY-MM-DD' en hora LOCAL (toISOString usaría UTC y después de las 19:00 daría el día siguiente)
const FECHA = /^\d{4}-\d{2}-\d{2}$/; // texto 'AAAA-MM-DD'

function fechaLocal(fecha = new Date()) {
  const d = new Date(fecha);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sumarDias(fechaTexto, dias) {
  const [a, m, d] = fechaTexto.split('-').map(Number);
  return fechaLocal(new Date(a, m - 1, d + dias));
}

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
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(datos.oferta_hasta))) throw new Error('Fecha de fin de oferta inválida.');
  }
}

// Entrenadoras: marcan su asistencia a mano en el panel, nunca con la cámara (el nombre del perfil lo edita el Admin)
const esEntrenador = (perfil) => /^entrenador/i.test(String(perfil || '').trim());

module.exports = { esEntrenador, METODOS_PAGO, FECHA, fechaLocal, sumarDias, precioVigente, conPrecioVigente, validarOferta };
