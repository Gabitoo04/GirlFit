// =============================================
// GIRL FIT - Proveedor de facturación electrónica: Nubefact (API JSON)
// =============================================
// Nubefact recibe la factura, boleta o nota de crédito, la firma y la envía a SUNAT. Cada cuenta tiene su RUTA y TOKEN
// (panel de Nubefact → API - Integración). La cuenta DEMO no llega a SUNAT: es la que se usa en modo "pruebas".
// Variables: NUBEFACT_RUTA, NUBEFACT_TOKEN.
const TIEMPO_MS = 30000;

const TIPO = { 'Factura': 1, 'Boleta': 2, 'Nota de crédito': 3 };

async function llamar(cuerpo) {
  const ruta = (process.env.NUBEFACT_RUTA || '').trim();
  const token = (process.env.NUBEFACT_TOKEN || '').trim();
  if (!ruta || !token) throw new Error('Faltan NUBEFACT_RUTA y NUBEFACT_TOKEN en el .env.');
  let res;
  try {
    res = await fetch(ruta, {
      method: 'POST',
      headers: { Authorization: `Token token="${token}"`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(TIEMPO_MS)
    });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'Nubefact no respondió a tiempo.' : 'No se pudo conectar con Nubefact.');
  }
  return { status: res.status, datos: await res.json().catch(() => ({})) };
}

// Respuesta de Nubefact -> resultado común. Las boletas suelen quedar "Enviado" hasta que SUNAT las acepta
// (Nubefact las informa en el resumen diario); los códigos 2000-3999 de SUNAT son rechazos.
function resultado(d) {
  const codigo = Number(d.sunat_responsecode);
  const estado = d.aceptada_por_sunat ? 'Aceptado' : codigo >= 2000 && codigo < 4000 ? 'Rechazado' : 'Enviado';
  return {
    estado,
    mensaje: [d.sunat_description, d.sunat_note, d.sunat_soap_error].filter(Boolean).join(' · ') || (estado === 'Enviado' ? 'Recibido por Nubefact; esperando la respuesta de SUNAT.' : null),
    enlace_pdf: d.enlace_del_pdf || null,
    codigo_hash: d.codigo_hash || null
  };
}

const fecha = (iso) => iso.split('-').reverse().join('-'); // 2026-10-14 -> 14-10-2026

// doc: { tipo, serie, numero, fecha (AAAA-MM-DD), cliente {tipo_documento, documento, nombre, correo}, descripcion,
//        unidad (ZZ servicio | NIU producto), total, igv_porcentaje, modifica {serie, numero}, motivo }
function cuerpoComprobante(doc) {
  const gravado = doc.igv_porcentaje > 0;
  const base = gravado ? Math.round((doc.total / (1 + doc.igv_porcentaje / 100)) * 100) / 100 : doc.total;
  const igv = Math.round((doc.total - base) * 100) / 100;
  const cuerpo = {
    operacion: 'generar_comprobante',
    tipo_de_comprobante: TIPO[doc.tipo],
    serie: doc.serie,
    numero: doc.numero,
    sunat_transaction: 1,
    cliente_tipo_de_documento: doc.cliente.tipo_documento,
    cliente_numero_de_documento: doc.cliente.documento,
    cliente_denominacion: doc.cliente.nombre,
    cliente_direccion: doc.cliente.direccion || '', // obligatoria en la factura (dirección fiscal)
    cliente_email: doc.cliente.correo || '',
    fecha_de_emision: fecha(doc.fecha),
    moneda: 1, // soles
    porcentaje_de_igv: gravado ? doc.igv_porcentaje : 0,
    total_gravada: gravado ? base : '',
    total_exonerada: gravado ? '' : doc.total,
    total_igv: igv,
    total: doc.total,
    enviar_automaticamente_a_la_sunat: true,
    enviar_automaticamente_al_cliente: false, // el correo lo manda el sistema
    items: [{
      unidad_de_medida: doc.unidad,
      codigo: '',
      descripcion: doc.descripcion,
      cantidad: 1,
      valor_unitario: base,
      precio_unitario: doc.total,
      subtotal: base,
      tipo_de_igv: gravado ? 1 : 8, // 1 = gravado; 8 = exonerado (operación onerosa)
      igv,
      total: doc.total,
      anticipo_regularizacion: false
    }]
  };
  if (doc.tipo === 'Nota de crédito') {
    Object.assign(cuerpo, {
      documento_que_se_modifica_tipo: TIPO[doc.modifica.tipo || 'Boleta'],
      documento_que_se_modifica_serie: doc.modifica.serie,
      documento_que_se_modifica_numero: doc.modifica.numero,
      tipo_de_nota_de_credito: 1, // 1 = anulación de la operación
      observaciones: doc.motivo || ''
    });
  }
  return cuerpo;
}

async function consultar(doc) {
  const { status, datos } = await llamar({ operacion: 'consultar_comprobante', tipo_de_comprobante: TIPO[doc.tipo], serie: doc.serie, numero: doc.numero });
  if (status >= 400 || datos.errors) return { encontrado: false, mensaje: datos.errors || `Error ${status}` };
  return { encontrado: true, total: Number(datos.total), ...resultado(datos) };
}

async function emitir(doc) {
  const { status, datos } = await llamar(cuerpoComprobante(doc));
  if (status < 400 && !datos.errors) return resultado(datos);
  // Ya existía (por ejemplo, se envió pero se cortó la conexión antes de la respuesta): se consulta.
  // Solo se adopta si el total coincide: si no, ese número se usó fuera del sistema.
  if (Number(datos.codigo) === 23 || /existe/i.test(String(datos.errors))) {
    const r = await consultar(doc);
    if (r.encontrado && Math.abs(r.total - doc.total) < 0.01) return r;
    throw new Error(`El número ${doc.serie}-${doc.numero} ya se usó fuera del sistema. Revisa FACTURACION_PRIMER_NUMERO.`);
  }
  // Error de datos (Nubefact no lo aceptó): no se envió nada a SUNAT; se reintenta tras corregir
  throw new Error(`Nubefact no aceptó el comprobante: ${datos.errors || 'error ' + status}`);
}

module.exports = { nombre: 'nubefact', emitir, consultar, cuerpoComprobante };
