// =============================================
// GIRL FIT - Libro de Reclamaciones virtual (Ley 29571, art. 150; D.S. 011-2011-PCM)
// =============================================
// La consumidora llena la hoja en la web; recibe por correo la copia con su código correlativo.
// El personal la responde desde el sistema (módulo "Libro de Reclamaciones") en máximo 15 días hábiles.
const repo = require('../repositories/reclamacionRepository');
const validar = require('../utils/validar');
const { AppError } = require('../utils/errores');
const { fechaLocal } = require('../utils/constantes');
const emailService = require('./emailService');
const legal = require('./legalService');

const TIPOS = ['Reclamo', 'Queja'];
const DOCUMENTOS = ['DNI', 'CE', 'Pasaporte'];
const BIENES = ['Servicio', 'Producto'];
const DIAS_HABILES = 15;

// Fecha límite de respuesta: N días hábiles (lunes a viernes) desde hoy
function sumarDiasHabiles(desde, dias) {
  const [a, m, d] = desde.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  while (dias > 0) {
    f.setDate(f.getDate() + 1);
    if (f.getDay() !== 0 && f.getDay() !== 6) dias--;
  }
  return fechaLocal(f);
}

function documento(tipo, v) {
  if (tipo === 'DNI') return validar.dni(v, { campo: 'El DNI' });
  const d = String(v || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{6,12}$/.test(d)) throw new AppError('El documento debe tener entre 6 y 12 letras o números.');
  return d;
}

function datosHoja(d) {
  const tipo = TIPOS.includes(d.tipo) ? d.tipo : null;
  if (!tipo) throw new AppError('Elige si es un reclamo o una queja.');
  const documento_tipo = DOCUMENTOS.includes(d.documento_tipo) ? d.documento_tipo : 'DNI';
  const menor = d.menor === true || d.menor === 'true' || d.menor === 1;
  const bien_tipo = BIENES.includes(d.bien_tipo) ? d.bien_tipo : 'Servicio';
  return {
    tipo,
    nombre: validar.nombrePersona(d.nombre, { campo: 'El nombre' }),
    documento_tipo,
    documento: documento(documento_tipo, d.documento),
    domicilio: validar.textoLibre(d.domicilio, { campo: 'El domicilio', obligatorio: true, max: 255, real: true, min: 5 }),
    telefono: validar.celular(d.telefono, { campo: 'El celular' }),
    correo: validar.correo(d.correo, { campo: 'El correo', obligatorio: true }),
    menor: menor ? 1 : 0,
    apoderado: menor ? validar.nombrePersona(d.apoderado, { campo: 'El nombre del padre, madre o tutor' }) : null,
    bien_tipo,
    monto: validar.monto(d.monto, { campo: 'El monto reclamado', obligatorio: false }),
    bien_descripcion: validar.textoLibre(d.bien_descripcion, { campo: 'La descripción del servicio o producto', obligatorio: true, max: 255, real: true }),
    detalle: validar.textoLibre(d.detalle, { campo: 'El detalle', obligatorio: true, max: 2000, real: true, min: 10 }),
    pedido: validar.textoLibre(d.pedido, { campo: 'Tu pedido', obligatorio: true, max: 1000, real: true, min: 5 })
  };
}

function filasHoja(h, codigo) {
  return [
    ['Hoja N.°', codigo], ['Fecha', new Date().toLocaleDateString('es-PE')], ['Tipo', h.tipo],
    ['Consumidora', h.nombre], ['Documento', `${h.documento_tipo} ${h.documento}`], ['Domicilio', h.domicilio],
    ['Celular', h.telefono], ['Correo', h.correo], ['Padre/madre/tutor', h.apoderado],
    ['Bien contratado', `${h.bien_tipo}: ${h.bien_descripcion}`], ['Monto reclamado', h.monto !== null ? `S/ ${h.monto.toFixed(2)}` : null],
    ['Detalle', h.detalle], ['Pedido', h.pedido], ['Respuesta a más tardar', h.fecha_limite.split('-').reverse().join('/')]
  ];
}

async function registrar(d, ip) {
  const hoja = datosHoja(d || {});
  if (d.acepta !== true && d.acepta !== 'true') throw new AppError('Confirma que los datos son verdaderos.');
  hoja.fecha_limite = sumarDiasHabiles(fechaLocal(), DIAS_HABILES);
  // Si quien reclama ya es socia (mismo DNI), la hoja queda vinculada a su ficha
  const cliente_id = hoja.documento_tipo === 'DNI' ? await repo.socia(hoja.documento) : null;
  const { id, codigo } = await repo.crear({ ...hoja, cliente_id, ip: String(ip || '').slice(0, 45) });

  // Copia a la consumidora y aviso al negocio (en segundo plano: un correo caído no anula la hoja)
  const filas = filasHoja(hoja, codigo);
  const EMPRESA = legal.empresa();
  const cuerpo = emailService.plantilla(`${hoja.tipo} registrado`,
    `<p>Registramos tu ${hoja.tipo.toLowerCase()} en nuestro Libro de Reclamaciones virtual. Te responderemos a este correo en un plazo máximo de ${DIAS_HABILES} días hábiles.</p>` +
    emailService.detalle(filas) +
    `<p style="font-size:12px;color:#666">${EMPRESA.razon_social} · RUC ${EMPRESA.ruc} · ${EMPRESA.direccion}. La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.</p>`);
  Promise.all([
    emailService.enviar({ to: hoja.correo, subject: `Libro de Reclamaciones - Hoja ${codigo}`, html: cuerpo }),
    process.env.GMAIL_USER ? emailService.enviar({ to: process.env.GMAIL_USER, subject: `[Nuevo ${hoja.tipo.toLowerCase()}] ${codigo} - ${hoja.nombre}`, html: cuerpo }) : null
  ]).catch(e => console.error('[reclamaciones] no se pudo enviar el correo:', e.message));

  await require('./notificacionesService').reclamoNuevo({ id, codigo, tipo: hoja.tipo, nombre: hoja.nombre, fecha_limite: hoja.fecha_limite });
  return { id, codigo, fecha_limite: hoja.fecha_limite };
}

async function listar() {
  const filas = await repo.listar();
  const hoy = fechaLocal();
  return filas.map(f => ({ ...f, monto: f.monto === null ? null : Number(f.monto), vencida: f.estado === 'Pendiente' && f.fecha_limite < hoy }));
}

async function responder(id, respuesta, usuarioId) {
  const texto = validar.textoLibre(respuesta, { campo: 'La respuesta', obligatorio: true, max: 3000, real: true, min: 10 });
  if (texto.length < 10) throw new AppError('Escribe una respuesta más completa.');
  const hoja = await repo.buscar(id);
  if (!hoja) throw new AppError('Hoja de reclamación no encontrada.', 404);
  if (hoja.estado !== 'Pendiente' || !await repo.responder(id, texto, usuarioId)) throw new AppError('Esta hoja ya fue respondida.');

  await emailService.enviar({
    to: hoja.correo, subject: `Respuesta a tu ${hoja.tipo.toLowerCase()} - Hoja ${hoja.codigo}`,
    html: emailService.plantilla(`Respuesta a tu ${hoja.tipo.toLowerCase()}`,
      `<p>Hola, ${hoja.nombre.replace(/[<>&"']/g, '')}. Esta es nuestra respuesta a la hoja <strong>${hoja.codigo}</strong>:</p>` +
      emailService.detalle([['Tu pedido', hoja.pedido], ['Nuestra respuesta', texto]]))
  });
  return { ...hoja, respuesta: texto, estado: 'Respondido' };
}

module.exports = { registrar, listar, responder, sumarDiasHabiles, DIAS_HABILES };
