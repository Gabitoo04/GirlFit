// =============================================
// GIRL FIT - Módulo Pagos (registro de pagos, anulación y renovación de membresía)
// =============================================
// Pasado a React desde frontend/panel/js/pagos.js. Mismas rutas de la API, mismos cálculos y mensajes.
//   - Diseño del prototipo (Ventas): totales del rango, Hoy / Ayer / 7 días / Este mes, filtros por tipo con su cantidad
//     (membresías, tienda, delivery, por validar, anulados) y "Revisar" en los comprobantes de Yape subidos desde la app.
//   - Lista paginada con búsqueda en el servidor (usePaginado).
//   - Registrar / editar pago en ventana; los pagos no se borran: se anulan con motivo.
//   - Renovar membresía: cobra y extiende en una sola operación (el servidor calcula las fechas).
//   - Nota de venta: ventana aparte armada con el DOM (sin HTML a mano) y lista para imprimir.
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { ControlesPagina, usePaginado } from '../componentes/Paginado.jsx';
import { AccionesFila, Buscador, Estado, FilaVacia, FiltrosRapidos, NombrePersona, FilasCargando } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { Swal, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Pagos.css';
import BuscadorCliente from '../componentes/BuscadorCliente.jsx';
import ComprobantesYape from './ComprobantesYape.jsx';
import { METODOS_CON_PARTES, PartesPago, partesIniciales, errorPartes, partesParaEnviar, CampoOperacion, errorOperacion, necesitaOperacion } from '../componentes/PagoEnPartes.jsx';

// Atajos de concepto. Membresía y Producto tienen su precio en el catálogo: no se cobran con un monto libre, abren
// Renovar membresía o Venta rápida (el servidor también lo exige). Los demás llenan el campo, que se puede seguir escribiendo.
const ATAJOS_CONCEPTO = [
  { texto: 'Membresía', ir: 'membresia', icono: 'fa-id-card' }, { texto: 'Producto', ir: 'producto', icono: 'fa-box' },
  { texto: 'Clase suelta', valor: 'Clase suelta' }, { texto: 'Otro', valor: '' }
];
const soles = (n) => `S/ ${Number(n || 0).toFixed(2)}`;
const RANGOS = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['semana', '7 días'], ['mes', 'Este mes'], ['todo', 'Todo']];
const COBRADO = { hoy: 'Cobrado hoy', ayer: 'Cobrado ayer', semana: 'Cobrado en 7 días', mes: 'Cobrado este mes', todo: 'Cobrado en total' };
const TIPOS = [['todos', 'Todos'], ['membresia', 'Membresías'], ['tienda', 'Tienda'], ['delivery', 'Delivery'], ['otro', 'Otros'], ['Pendiente', 'Por validar'], ['Cancelado', 'Anulados']];
const ICONO_TIPO = { membresia: 'fa-id-card', tienda: 'fa-box', delivery: 'fa-truck', otro: 'fa-receipt' };
// Hora si es de hoy; si no, el día y la hora
function cuando(f) {
  const d = new Date(f);
  const hora = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toDateString() === new Date().toDateString() ? hora : `${d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })} · ${hora}`;
}
const ESTADO_SUNAT = { Pendiente: 'por enviar', Enviado: 'enviada, esperando a SUNAT', Rechazado: 'rechazada por SUNAT', Error: 'no se pudo enviar, se reintenta sola' };
const PAGO_VACIO = { id: '', cliente_id: '', concepto: '', monto: '', metodo: 'Efectivo', estado: 'Pagado', comprobante: '', bloqueado: false };
const fmt = (s) => s.split('-').reverse().join('/');
const nombreDe = (p) => (p.Cliente ? p.Cliente.nombre : (p.cliente_nombre || 'Desconocido'));

// Nota de venta en una ventana nueva, armada con el DOM y lista para imprimir
const ESTILO_NOTA = `
  body { font-family: 'Arial', sans-serif; padding: 20px; background: #f8f9fa; color: #333; }
  .receipt { max-width: 400px; margin: 0 auto; background: #fff; padding: 30px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); }
  .header { text-align: center; border-bottom: 2px dashed #eee; padding-bottom: 20px; margin-bottom: 20px; }
  .logo { max-width: 150px; margin-bottom: 15px; }
  .title { font-size: 20px; font-weight: bold; margin: 0; color: #ff2a7a; text-transform: uppercase; letter-spacing: 1px; }
  .subtitle { font-size: 14px; color: #777; margin-top: 5px; }
  .row { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 14px; border-bottom: 1px solid #f9f9f9; padding-bottom: 5px; }
  .row:last-child { border-bottom: none; }
  .label { font-weight: bold; color: #555; }
  .value { text-align: right; color: #111; }
  .total-row { display: flex; justify-content: space-between; margin-top: 20px; padding-top: 15px; border-top: 2px solid #ff2a7a; font-size: 18px; font-weight: bold; }
  .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #888; }
  .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 12px; color: #fff; background: #6c757d; }
  .badge-success { background: #198754; }
  .badge-warning { background: #ffc107; color: #000; }
  @media print {
    @page { margin: 0; }
    body { margin: 1cm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }`;

// Boleta o factura para imprimir: la vista previa (sin validez) o la ya emitida. El PDF oficial con el código QR de
// SUNAT es el de Nubefact (enlace en el pago).
function imprimirElectronico(v, emitida) {
  const ventana = window.open('', '_blank', 'width=800,height=700');
  if (!ventana) return;
  const doc = ventana.document;
  const el = (etiqueta, clase, texto) => {
    const e = doc.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  const fila = (etiqueta, valor) => { const f = el('div', 'row'); f.append(el('span', 'label', etiqueta), el('span', 'value', valor)); return f; };
  doc.title = `${v.tipo} ${v.comprobante}`;
  const estilo = doc.createElement('style');
  estilo.textContent = ESTILO_NOTA + `
  .marca { text-align: center; color: #b00020; font-weight: bold; border: 2px dashed #b00020; padding: 6px; margin-bottom: 14px; }
  .emisor { text-align: center; font-size: 13px; color: #444; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin: 12px 0; }
  th, td { border-bottom: 1px solid #ddd; padding: 6px 4px; text-align: left; } td.n, th.n { text-align: right; }`;
  doc.head.append(estilo);
  const logo = el('img', 'logo');
  logo.src = `${window.location.origin}/img/logo.png`;
  logo.alt = 'Logo';
  const titulo = v.tipo === 'Factura' ? 'Factura electrónica' : 'Boleta de venta electrónica';
  const cabecera = el('div', 'header');
  const emisor = el('div', 'emisor');
  emisor.append(el('div', '', `${v.emisor.razon_social} · RUC ${v.emisor.ruc}`), el('div', '', v.emisor.direccion));
  cabecera.append(logo, emisor, el('p', 'title', titulo), el('p', 'subtitle', `N° ${v.comprobante}`));
  const recibo = el('div', 'receipt');
  if (!emitida) recibo.append(el('div', 'marca', 'VISTA PREVIA · SIN VALIDEZ · el número se confirma al emitir'));
  else if (v.modo === 'pruebas') recibo.append(el('div', 'marca', 'COMPROBANTE DE PRUEBA · NO TIENE VALIDEZ ANTE SUNAT'));
  const tabla = el('table');
  const cab = el('tr'); ['Cant.', 'Descripción', 'Importe'].forEach((t, i) => cab.append(el('th', i === 2 ? 'n' : '', t)));
  tabla.append(cab);
  v.items.forEach(it => { const f = el('tr'); f.append(el('td', '', String(it.cantidad)), el('td', '', it.descripcion), el('td', 'n', `S/ ${it.total.toFixed(2)}`)); tabla.append(f); });
  const total = el('div', 'total-row');
  total.append(el('span', '', 'TOTAL'), el('span', '', `S/ ${v.total.toFixed(2)}`));
  const pie = el('div', 'footer');
  pie.append(el('p', '', emitida ? 'Representación impresa. El PDF oficial con código QR está en el pago (enlace de SUNAT/Nubefact).' : 'Revisa los datos antes de emitir.'));
  recibo.append(cabecera,
    fila('Fecha de emisión:', v.fecha.split('-').reverse().join('/')),
    fila(`${v.cliente.tipo_documento}:`, v.cliente.documento),
    fila(v.tipo === 'Factura' ? 'Razón social:' : 'Cliente:', v.cliente.nombre),
    ...(v.cliente.direccion ? [fila('Dirección fiscal:', v.cliente.direccion)] : []),
    fila('Nota de venta:', v.nota_venta || ''),
    tabla,
    fila(v.igv_porcentaje > 0 ? 'Op. gravada:' : 'Op. exonerada:', `S/ ${v.base.toFixed(2)}`),
    fila(`IGV (${v.igv_porcentaje} %):`, `S/ ${v.igv.toFixed(2)}`),
    total, pie);
  doc.body.append(recibo);
  logo.addEventListener('error', () => { logo.style.display = 'none'; });
  setTimeout(() => { ventana.print(); ventana.close(); }, 500);
}

function imprimirComprobante(p) {
  const ventana = window.open('', '_blank', 'width=800,height=600');
  if (!ventana) return;
  const doc = ventana.document;
  const el = (etiqueta, clase, texto) => {
    const e = doc.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  const fila = (etiqueta, valor) => {
    const f = el('div', 'row');
    f.append(el('span', 'label', etiqueta));
    const v = el('span', 'value');
    if (typeof valor === 'string') v.textContent = valor; else v.append(valor);
    f.append(v);
    return f;
  };
  doc.title = `Nota de Venta #${p.id}`;
  const estilo = doc.createElement('style');
  estilo.textContent = ESTILO_NOTA;
  doc.head.append(estilo);

  const logo = el('img', 'logo');
  logo.src = `${window.location.origin}/img/logo.png`;
  logo.alt = 'Logo';
  const cabecera = el('div', 'header');
  cabecera.append(logo, el('p', 'title', 'Nota de Venta'), el('p', 'subtitle', `N° ${p.comprobante ? p.comprobante : 'GF-000' + p.id}`));

  const estado = el('span', `badge ${p.estado === 'Pagado' ? 'badge-success' : 'badge-warning'}`, p.estado);
  const total = el('div', 'total-row');
  const montoTotal = el('span', '', `S/. ${Number(p.monto).toFixed(2)}`);
  montoTotal.style.color = '#ff2a7a';
  total.append(el('span', '', 'TOTAL'), montoTotal);
  const pie = el('div', 'footer');
  pie.append(el('p', '', '¡Gracias por tu preferencia!'));

  const recibo = el('div', 'receipt');
  recibo.append(
    cabecera,
    fila('Fecha y Hora:', new Date(p.fecha_pago).toLocaleString('es-PE')),
    fila('Cliente:', nombreDe(p)),
    fila('Concepto:', p.concepto),
    fila('Método:', p.metodo_detalle || p.metodo_pago),
    ...(p.operacion ? [fila('N.º de operación:', p.operacion)] : []),
    fila('Estado:', estado),
    total, pie
  );
  doc.body.append(recibo);
  // Sin <script> ni onerror dentro de la ventana: la política CSP del sistema también rige ahí
  logo.addEventListener('error', () => { logo.style.display = 'none'; });
  setTimeout(() => { ventana.print(); ventana.close(); }, 500);
}

// El comprobante tal como se enviará a SUNAT (antes de emitirlo)
function VistaElectronico({ v }) {
  const f = (iso) => iso.split('-').reverse().join('/');
  return (
    <div className="canje-vista" id="canje_vista">
      {v.emisor.ejemplo ? <div className="alert alert-warning small py-2"><i className="fas fa-exclamation-triangle me-1"></i>Los datos del gimnasio son de ejemplo: complétalos en Configuración → Datos del gimnasio.</div> : null}
      {v.modo === 'pruebas' ? <div className="alert alert-info small py-2 mb-3"><i className="fas fa-flask me-1"></i>Modo pruebas: se envía a la cuenta de pruebas de Nubefact y no llega a SUNAT.</div> : null}
      <div className="d-flex justify-content-between flex-wrap gap-3 mb-3">
        <div className="small">
          <div className="fw-bold">{v.emisor.razon_social}</div>
          <div>RUC {v.emisor.ruc}</div>
          <div className="text-muted">{v.emisor.direccion}</div>
        </div>
        <div className="canje-vista-numero text-center">
          <div className="small fw-bold">{v.tipo === 'Factura' ? 'FACTURA ELECTRÓNICA' : 'BOLETA DE VENTA ELECTRÓNICA'}</div>
          <div className="fs-5 fw-bold">{v.comprobante}</div>
          <div className="small text-muted">Número que le tocará al emitir</div>
        </div>
      </div>
      <div className="row small g-1 mb-2">
        <div className="col-sm-6"><span className="text-muted">Fecha de emisión:</span> {f(v.fecha)}</div>
        <div className="col-sm-6"><span className="text-muted">{v.cliente.tipo_documento}:</span> <b>{v.cliente.documento}</b></div>
        <div className="col-12"><span className="text-muted">{v.tipo === 'Factura' ? 'Razón social' : 'Cliente'}:</span> <b>{v.cliente.nombre}</b></div>
        {v.cliente.direccion ? <div className="col-12"><span className="text-muted">Dirección fiscal:</span> {v.cliente.direccion}</div> : null}
        <div className="col-12"><span className="text-muted">Nota de venta:</span> {v.nota_venta}</div>
      </div>
      <table className="table table-sm small mb-2">
        <thead><tr><th>Cant.</th><th>Unidad</th><th>Descripción</th><th className="text-end">Importe</th></tr></thead>
        <tbody>{v.items.map((it, i) => <tr key={i}><td>{it.cantidad}</td><td>{it.unidad}</td><td>{it.descripcion}</td><td className="text-end">{soles(it.total)}</td></tr>)}</tbody>
      </table>
      <div className="ms-auto small" style={{ maxWidth: 260 }}>
        <div className="d-flex justify-content-between"><span>{v.igv_porcentaje > 0 ? 'Op. gravada' : 'Op. exonerada'}</span><span>{soles(v.base)}</span></div>
        <div className="d-flex justify-content-between"><span>IGV ({v.igv_porcentaje} %)</span><span>{soles(v.igv)}</span></div>
        <div className="d-flex justify-content-between fw-bold fs-6 border-top pt-1"><span>Total</span><span>{soles(v.total)}</span></div>
      </div>
    </div>
  );
}

export default function Pagos({ sesion, ir, ruta }) {
  const perfil = String(sesion.perfil || '').toLowerCase();
  const esCliente = perfil === 'usuario' || perfil === 'cliente';

  const [rango, setRango] = useState('hoy');
  const [tipo, setTipo] = useState('todos');
  const [revisarYape, setRevisarYape] = useState(null); // id del comprobante de Yape a abrir
  const lista = usePaginado('/api/pagos', { extra: { resumen: '1', ...(rango === 'todo' ? {} : { rango }), ...(tipo === 'todos' ? {} : { tipo }) } });
  const res = lista.datos && lista.datos.resumen;
  const [pago, setPago] = useState(null); // pago del formulario abierto (null = cerrado)
  const [renovar, setRenovar] = useState(null); // datos de la ventana de renovación (null = cerrada)
  const [resumen, setResumen] = useState(null); // { d } o { error } de la previsualización
  const [actualDe, setActualDe] = useState(null); // { clienteId, m } membresía actual de la clienta elegida al renovar (m = null: no tiene)
  const [resumenListo, setResumenListo] = useState(false);
  const [procesando, setProcesando] = useState(false);
  useEffect(() => { if (lista.error) toast(lista.error, 'error'); }, [lista.error]);
  useTiempoReal(['cuentas', 'comprobantes'], () => { lista.recargar(); });
  const yaAbierto = useCallback(() => setRevisarYape(null), []);

  // ---------- Canje de la nota de venta por boleta o factura ----------
  const [canje, setCanje] = useState(null); // { pago, tipo, documento, nombre, direccion, vista } (null = cerrado)
  const [canjeando, setCanjeando] = useState(false);
  const [buscandoRuc, setBuscandoRuc] = useState(false);
  const conFacturas = !!(lista.datos && lista.datos.canje && lista.datos.canje.facturas);
  const abrirCanje = (p) => setCanje({ pago: p, tipo: 'Boleta', documento: p.cliente_dni || '', nombre: nombreDe(p) || '', direccion: '' });
  const ponerCanje = (campo) => (v) => setCanje(c => ({ ...c, [campo]: v, vista: null }));
  function cambiarTipoCanje(tipo) {
    setCanje(c => (tipo === 'Factura' ? { ...c, tipo, documento: '', nombre: '', direccion: '' }
      : { ...c, tipo, documento: c.pago.cliente_dni || '', nombre: nombreDe(c.pago) || '', direccion: '' }));
  }
  async function buscarRuc() {
    setBuscandoRuc(true);
    try {
      const r = await api(`/api/pagos/ruc/${canje.documento}`);
      setCanje(c => ({ ...c, nombre: r.razon_social, direccion: r.direccion || c.direccion }));
      if (r.estado && r.estado !== 'ACTIVO') toast(`Ojo: SUNAT muestra este RUC como ${r.estado}${r.condicion ? ' / ' + r.condicion : ''}`, 'warning');
    } catch (e) { toast(e.message || 'No se pudo consultar el RUC', 'warning'); }
    setBuscandoRuc(false);
  }
  // Paso 1: ver el comprobante tal como se enviará. Paso 2: emitirlo.
  async function verCanje(ev) {
    ev.preventDefault();
    setCanjeando(true);
    try {
      const { pago: p, tipo, documento, nombre, direccion } = canje;
      const vista = await api(`/api/pagos/${p.id}/canjear/vista`, { metodo: 'POST', cuerpo: { tipo, documento, nombre, direccion } });
      setCanje(c => ({ ...c, vista }));
    } catch (e) { Swal.fire('Revisa los datos', e.message || 'Intenta de nuevo', 'warning'); }
    setCanjeando(false);
  }
  async function confirmarCanje() {
    setCanjeando(true);
    try {
      const { pago: p, tipo, documento, nombre, direccion, vista } = canje;
      const r = await api(`/api/pagos/${p.id}/canjear`, { metodo: 'POST', cuerpo: { tipo, documento, nombre, direccion } });
      setCanje(null);
      lista.recargar();
      const emitida = { ...vista, serie: r.serie, numero: r.numero, comprobante: r.comprobante };
      const q = await Swal.fire({ icon: 'success', title: `${r.tipo} ${r.comprobante}`, showCancelButton: true, confirmButtonText: 'Imprimir', cancelButtonText: 'Cerrar',
        html: `La nota de venta <b>${escaparHTML(r.nota_venta || '')}</b> se canjeó a nombre de <b>${escaparHTML(r.cliente)}</b>.<br>Se está enviando a SUNAT; en unos segundos aparece su PDF oficial en el pago.` });
      if (q.isConfirmed) imprimirElectronico(emitida, true);
    } catch (e) { Swal.fire('No se pudo emitir', e.message || 'Intenta de nuevo', 'warning'); }
    setCanjeando(false);
  }

  // ---------- Registrar / editar pago ----------
  const abrirCrear = () => setPago({ ...PAGO_VACIO });
  const abrirEditar = (p) => setPago({
    id: p.id, cliente_id: String(p.cliente_id ?? ''), concepto: p.concepto || '', monto: String(p.monto ?? ''),
    metodo: p.metodo_pago, metodoOriginal: p.metodo_pago, metodo_detalle: p.metodo_detalle, estado: p.estado, comprobante: p.comprobante || '', operacion: p.operacion || '', bloqueado: p.estado === 'Pagado',
    inicial: { id: p.cliente_id, nombre: nombreDe(p), documento: (p.Cliente && p.Cliente.documento) || p.cliente_documento || '' }
  });
  // Atajo de concepto: llena el campo (se puede seguir escribiendo)
  const ponerAtajo = (a) => {
    if (a.ir === 'membresia') { const cliente = pago.cliente_id; setPago(null); abrirRenovacion(cliente || undefined); return; }
    if (a.ir === 'producto') { setPago(null); ir('/productos?vender=1'); return; }
    setPago(p => ({ ...p, concepto: a.valor }));
  };
  const ponerP = (campo) => (valor) => setPago(p => ({ ...p, [campo]: valor, ...(campo === 'metodo' && valor === 'Mixto' && !p.partes ? { partes: partesIniciales() } : {}) }));

  async function guardarPago(ev) {
    ev.preventDefault();
    const { id, cliente_id, concepto, monto, metodo, estado, comprobante, operacion } = pago;
    // En partes: al registrarlo, o al cobrar uno que estaba Pendiente (ej.: 50 en Yape y 50 en efectivo)
    const enPartes = metodo === 'Mixto' && (!id || (!pago.bloqueado && estado === 'Pagado' && pago.metodoOriginal !== 'Mixto'));
    if (enPartes) { const error = errorPartes(monto, pago.partes); if (error) return toast(error, 'warning'); }
    const conOperacion = !pago.bloqueado && estado === 'Pagado' && necesitaOperacion(metodo);
    if (conOperacion) { const e = errorOperacion(metodo, operacion); if (e) return toast(e, 'warning'); }
    try {
      await api(id ? `/api/pagos/${id}` : '/api/pagos', { metodo: id ? 'PUT' : 'POST', cuerpo: { cliente_id, concepto, monto, metodo_pago: metodo, estado, comprobante, ...(conOperacion ? { operacion } : {}), ...(enPartes ? { partes: partesParaEnviar(pago.partes) } : {}) } });
      setPago(null);
      lista.recargar();
      toast(id ? 'Pago actualizado correctamente' : 'Pago registrado correctamente', 'success');
    } catch (e) {
      toast(e.estado ? ((e.datos && e.datos.error) || 'Error al guardar') : 'Error de conexión', 'error');
    }
  }

  // Los pagos no se borran: se anulan con motivo y el PIN de autorización del día (lo tiene la administración).
  // Si el PIN está mal, la ventana sigue abierta para corregirlo.
  async function anularPago(p) {
    const r = await Swal.fire({
      title: 'Anular nota de venta',
      html: `<b>${escaparHTML(p.comprobante || '#' + p.id)}</b> · S/ ${Number(p.monto).toFixed(2)}<br>
           <small class="text-muted">Quedará como "Anulado" en el historial. Si pertenece a una membresía, esta se cancelará; si es una venta, se devolverá el stock. Si se cobró en línea, se reembolsará en la pasarela.</small>
           <label class="form-label fw-bold d-block text-start mt-3 mb-1" for="anular-motivo">Motivo de la anulación</label>
           <input id="anular-motivo" class="form-control" maxlength="255" placeholder="Ej.: cobro duplicado, error de monto...">
           <label class="form-label fw-bold d-block text-start mt-3 mb-1" for="anular-pin"><i class="fas fa-lock me-1"></i>PIN de autorización de hoy</label>
           <input id="anular-pin" class="form-control text-center fw-bold" style="letter-spacing:.4em;font-size:1.3rem" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="••••••">
           <small class="text-muted d-block text-start mt-1">Lo tiene la administración y cambia cada día.</small>`,
      icon: 'warning', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Anular', cancelButtonText: 'Cancelar',
      focusConfirm: false,
      didOpen: () => {
        const pin = document.getElementById('anular-pin');
        pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 6); });
        document.getElementById('anular-motivo').focus();
      },
      preConfirm: async () => {
        const motivo = document.getElementById('anular-motivo').value.trim();
        const pin = document.getElementById('anular-pin').value.trim();
        if (motivo.length < 5) { Swal.showValidationMessage('Escribe el motivo (mínimo 5 caracteres)'); return false; }
        if (!/^\d{6}$/.test(pin)) { Swal.showValidationMessage('Escribe el PIN de 6 dígitos'); return false; }
        try { return await api(`/api/pagos/${p.id}/anular`, { metodo: 'POST', cuerpo: { motivo, pin } }); }
        catch (e) { Swal.showValidationMessage(e.message); return false; }
      }
    });
    if (!r.isConfirmed || !r.value) return;
    const d = r.value;
    const extra = [d.membresiaCancelada ? `Membresía "${d.membresiaCancelada.tipo}" cancelada` : '', d.cambioDeshecho ? `La membresía volvió a "${d.cambioDeshecho.vuelveA}"` : '', d.stockDevuelto ? 'Stock devuelto' : '', d.reembolsado ? 'Reembolsado en la pasarela' : '', ...(d.notasCredito || []).map(n => `Nota de crédito ${n.serie}-${n.numero} para la boleta ${n.boleta}`)].filter(Boolean).join(' · ');
    toast('Nota de venta anulada' + (extra ? ` · ${extra}` : ''), 'success');
    lista.recargar();
  }

  // ---------- Renovar membresía ----------
  // cambioDe = id de una membresía vigente: modo "Cambiar membresía" (la misma pasa a otra y se cobra la nueva)
  async function abrirRenovacion(clienteIdPreseleccionado, cambioDe = null) {
    setResumen(null);
    setResumenListo(false);
    try {
      const p = await api('/api/catalogo');
      const actual = cambioDe ? await api(`/api/membresias/${encodeURIComponent(cambioDe)}`) : null;
      setRenovar({
        planes: p.filter(x => x.estado === 'Activo' && (!actual || x.nombre !== actual.tipo)),
        clienteId: actual ? String(actual.cliente_id) : (clienteIdPreseleccionado ? String(clienteIdPreseleccionado) : ''), planId: '', metodo: 'Efectivo',
        cambio: actual ? { id: actual.id, tipo: actual.tipo, nombre: actual.Cliente ? actual.Cliente.nombre : '' } : null
      });
    } catch (e) { Swal.fire('Error', 'No se pudieron cargar clientas o membresías', 'error'); }
  }
  const ponerR = (campo) => (valor) => setRenovar(r => ({ ...r, [campo]: valor }));

  const clienteSel = renovar ? renovar.clienteId : '';
  const planSel = renovar ? renovar.planId : '';
  const cambioId = renovar && renovar.cambio ? renovar.cambio.id : null;

  // Sin selección en la lista, la clienta queda sin marcar

  // Al elegir la clienta se ve al instante qué membresía tiene ahora (antes solo salía después de elegir la nueva)
  const renovando = !!renovar && !(renovar && renovar.cambio);
  useEffect(() => {
    if (!renovando || !clienteSel) { setActualDe(null); return undefined; }
    let vigente = true;
    setActualDe({ clienteId: clienteSel, m: undefined }); // cargando
    api(`/api/membresias/historial/${encodeURIComponent(clienteSel)}`)
      .then(filas => { if (vigente) setActualDe({ clienteId: clienteSel, m: (filas || []).find(f => f.principal) || null }); })
      .catch(() => { if (vigente) setActualDe(null); });
    return () => { vigente = false; };
  }, [renovando, clienteSel]);
  const actual = actualDe && actualDe.clienteId === clienteSel ? actualDe.m : undefined;
  const diasHasta = (texto) => {
    const [a, m, d] = String(texto).slice(0, 10).split('-').map(Number);
    const hoy = new Date();
    return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86400000);
  };

  // Muestra "Inicia / Vence" calculado por el servidor antes de cobrar
  const abierta = !!renovar;
  useEffect(() => {
    setResumenListo(false);
    if (!abierta || !clienteSel || !planSel) { setResumen(null); return undefined; }
    let vigente = true;
    api(cambioId
      ? `/api/membresias/${cambioId}/cambiar/previsualizar?plan_id=${encodeURIComponent(planSel)}`
      : `/api/membresias/renovar/previsualizar?cliente_id=${encodeURIComponent(clienteSel)}&plan_id=${encodeURIComponent(planSel)}`)
      .then(d => { if (vigente) { setResumen({ d }); setResumenListo(true); } })
      .catch(e => { if (vigente) setResumen({ error: e.message || 'No se pudo calcular' }); });
    return () => { vigente = false; };
  }, [abierta, clienteSel, planSel, cambioId]);

  async function confirmarRenovacion(ev) {
    ev.preventDefault();
    setProcesando(true);
    try {
      const enPartes = renovar.metodo === 'Mixto';
      if (enPartes) {
        const error = errorPartes(resumen && resumen.d ? resumen.d.plan.precio : 0, renovar.partes);
        if (error) { setProcesando(false); return toast(error, 'warning'); }
      }
      const errOp = errorOperacion(renovar.metodo, renovar.operacion);
      if (errOp) { setProcesando(false); return toast(errOp, 'warning'); }
      const cobro = { plan_id: planSel, metodo_pago: renovar.metodo, ...(necesitaOperacion(renovar.metodo) ? { operacion: renovar.operacion } : {}), ...(enPartes ? { partes: partesParaEnviar(renovar.partes) } : {}) };
      const d = cambioId
        ? await api(`/api/membresias/${cambioId}/cambiar`, { metodo: 'POST', cuerpo: cobro })
        : await api('/api/membresias/renovar', { metodo: 'POST', cuerpo: { cliente_id: clienteSel, ...cobro } });
      setRenovar(null);
      const nueva = await lista.recargar(); // el pago nuevo ya está en la lista para poder imprimirlo
      const r = await Swal.fire({
        icon: 'success', title: cambioId ? 'Membresía cambiada' : 'Membresía renovada',
        html: cambioId
          ? `${escaparHTML(d.anterior)} → <b>${escaparHTML(d.nuevo)}</b><br>Vence el <b>${fmt(d.vencimiento)}</b><br>Comprobante: <b>${escaparHTML(d.comprobante)}</b>`
          : `Vigente del <b>${fmt(d.inicio)}</b> al <b>${fmt(d.vencimiento)}</b><br>Comprobante: <b>${escaparHTML(d.comprobante)}</b>`,
        showCancelButton: true, confirmButtonText: 'Imprimir comprobante', cancelButtonText: 'Cerrar'
      });
      const p = nueva && nueva.filas.find(x => x.id === d.pago_id);
      if (r.isConfirmed && p) imprimirComprobante(p);
    } catch (e) { Swal.fire('Error', e.message, 'error'); }
    setProcesando(false);
  }

  // pagos?renovar=ID abre la ventana con la clienta elegida (enlace desde Membresías)
  const atendida = useRef('');
  useEffect(() => {
    const params = new URLSearchParams(String(ruta || '').split('?')[1] || '');
    const id = params.get('renovar');
    const cambiar = params.get('cambiar'); // pagos?cambiar=ID_MEMBRESIA: cambiar esa membresía por otra
    const nuevo = params.get('nuevo'); // pagos?nuevo=1: abre "Cobrar / Registrar Pago" (botón del Dashboard)
    if (!id && !cambiar && !nuevo) { atendida.current = ''; return; }
    if (atendida.current === ruta) return;
    atendida.current = ruta;
    if (nuevo && !id && !cambiar) { if (!esCliente) abrirCrear(); return; }
    abrirRenovacion(id, cambiar);
  }, [ruta]);

  // ---------- Pantalla ----------
  const conteo = res ? res.conteo : null;
  const opcionesTipo = TIPOS.filter(([id]) => id !== 'otro' || !conteo || conteo.otro > 0 || tipo === id)
    .map(([id, texto]) => ({ id, texto, n: conteo ? conteo[id] : undefined, tipo: id === 'Pendiente' && conteo && conteo.Pendiente ? 'aviso' : '' }));
  const filtrando = tipo !== 'todos' || rango !== 'todo';

  const acciones = esCliente ? null : (
    <>
      <button type="button" className="btn btn-outline-dark fw-bold" onClick={() => abrirRenovacion()}><i className="fas fa-sync-alt me-2"></i> Renovar membresía</button>
      <button type="button" className="btn btn-gym fw-bold" onClick={abrirCrear}><i className="fas fa-cash-register me-2"></i> Cobrar / Registrar Pago</button>
    </>
  );
  const columnas = esCliente ? 5 : 6;

  return (
    <Pagina titulo="Registro de Pagos" icono="fa-money-bill-wave" sesion={sesion} ir={ir} acciones={acciones}
      ayuda="Aquí cobras y ves los pagos. Elige el día o el tipo de cobro; un pago equivocado se anula indicando el motivo.">
      {/* Totales del rango elegido */}
      <div className="pagos-kpis" id="pagos-total">
        {[['fa-coins', COBRADO[rango], res ? soles(res.cobrado) : '…', res ? `${res.pagos} ${res.pagos === 1 ? 'pago' : 'pagos'}` : '', 'ok'],
          ['fa-clock', 'Por validar', res ? String(res.pendientes) : '…', res && res.pendientes ? soles(res.por_validar) : 'nada pendiente', 'aviso'],
          ['fa-ban', 'Anulados', res ? String(res.anulados) : '…', 'no cuentan en la caja', 'error']].map(([icono, titulo, valor, pie, color]) => (
          <div key={titulo} className="pagos-kpi">
            <span className={`pagos-kpi-icono ${color}`}><i className={`fas ${icono}`}></i></span>
            <div><span className="pagos-kpi-titulo">{titulo}</span><span className="pagos-kpi-valor">{valor}</span><span className="pagos-kpi-pie">{pie}</span></div>
          </div>
        ))}
      </div>

      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <div className="pagos-rangos" role="tablist" aria-label="Rango de fechas">
          {RANGOS.map(([id, texto]) => <button key={id} type="button" role="tab" aria-selected={rango === id} className={rango === id ? 'activo' : ''} onClick={() => setRango(id)}>{texto}</button>)}
        </div>
        <div className="pagos-buscador"><Buscador id="buscador-pagos" placeholder="Buscar por clienta, concepto, nota de venta u operación" valor={lista.q} alCambiar={lista.buscar} /></div>
      </div>
      <div className="mb-3"><FiltrosRapidos opciones={opcionesTipo} valor={tipo} alCambiar={setTipo} /></div>

      {esCliente ? null : <ComprobantesYape alCambiar={() => lista.recargar()} abrirId={revisarYape} alAbrir={yaAbierto} />}

      <div className="table-container pagos-tabla" id="admin-view">
        <table className="table table-hover align-middle mb-0">
          <thead>
            <tr>
              <th>Hora</th><th>Concepto</th><th className="d-none d-md-table-cell">Método</th><th className="text-end">Monto</th><th>Estado</th>
              {esCliente ? null : <th className="text-end"><span className="visually-hidden">Acciones</span></th>}
            </tr>
          </thead>
          <tbody id="tabla-pagos">
            {lista.error && !lista.datos ? <tr><td colSpan={columnas} className="text-center text-danger">{lista.error}</td></tr>
              : lista.cargando ? <FilasCargando columnas={columnas} />
                : !lista.filas.length ? (
                  <FilaVacia columnas={columnas} icono="fa-receipt"
                    texto={lista.q.trim() ? 'No se encontraron pagos' : filtrando ? 'No hay cobros con este filtro' : 'Aún no hay pagos registrados'}
                    detalle={rango !== 'todo' ? 'Prueba con "Todo" para ver los pagos de otros días.' : (lista.q.trim() ? 'Revisa cómo escribiste la búsqueda.' : undefined)}
                    accion={esCliente ? undefined : (rango !== 'todo' ? { texto: 'Ver todo', icono: 'fa-calendar', onClick: () => setRango('todo') } : { texto: 'Cobrar / Registrar Pago', icono: 'fa-cash-register', onClick: abrirCrear })} />
                )
                  : lista.filas.map(p => {
                    const anulado = p.estado === 'Cancelado';
                    const pendiente = p.estado === 'Pendiente';
                    const tipoEstado = p.estado === 'Pagado' ? 'ok' : (pendiente ? 'aviso' : (anulado ? 'error' : 'neutro'));
                    return (
                      <tr key={p.id} className={`${anulado ? 'pagos-anulado' : ''}${pendiente ? ' pagos-pendiente' : ''}`}>
                        <td className="text-nowrap pagos-hora">{cuando(p.fecha_pago)}</td>
                        <td>
                          <div className="pagos-concepto">
                            <span className={`pagos-tipo ${p.tipo || 'otro'}`} title={p.tipo}><i className={`fas ${ICONO_TIPO[p.tipo] || 'fa-receipt'}`}></i></span>
                            <div className="min-w-0">
                              <div className="fw-bold pagos-concepto-texto">{p.concepto}</div>
                              <div className="small text-muted"><NombrePersona nombre={nombreDe(p)} />{p.comprobante ? ` · ${p.comprobante}` : ''}
                                {p.electronico ? (
                                  <span className="pagos-electronico" title={`Estado en SUNAT: ${p.electronico.estado}`}>
                                    {' · '}{p.electronico.enlace_pdf ? <a href={p.electronico.enlace_pdf} target="_blank" rel="noopener noreferrer">{p.electronico.tipo} {p.electronico.comprobante}</a> : `${p.electronico.tipo} ${p.electronico.comprobante}`}
                                    {p.electronico.estado === 'Aceptado' ? null : <span className={p.electronico.estado === 'Rechazado' || p.electronico.estado === 'Error' ? 'text-danger' : ''}> ({ESTADO_SUNAT[p.electronico.estado] || p.electronico.estado})</span>}
                                  </span>
                                ) : null}
                              </div>
                              {anulado ? <div className="small text-danger">Anulado{p.anulado_en ? ' el ' + new Date(p.anulado_en).toLocaleDateString('es-PE') : ''}: {p.anulado_motivo || ''}</div> : null}
                              <div className="small text-muted d-md-none">{p.metodo_detalle || p.metodo_pago}</div>
                            </div>
                          </div>
                        </td>
                        <td className="d-none d-md-table-cell text-muted small">
                          {p.metodo_detalle || p.metodo_pago}{p.canal === 'En línea' ? <span title="Cobrado por la pasarela"> · En línea</span> : null}
                        </td>
                        <td className="monto text-end text-nowrap">{soles(p.monto)}</td>
                        <td><Estado tipo={tipoEstado}>{anulado ? 'Anulado' : pendiente ? 'Por validar' : p.estado}</Estado></td>
                        {esCliente ? null : (
                          <td className="admin-action-col text-end text-nowrap">
                            <AccionesFila
                              acciones={[
                                { texto: 'Revisar', icono: 'fa-mobile-alt', clase: 'btn-gym fw-bold', titulo: 'Revisar el comprobante de Yape', oculto: !p.yape_id, onClick: () => setRevisarYape(p.yape_id) },
                                { texto: 'Imprimir', icono: 'fa-print', clase: 'btn-outline-dark', titulo: 'Imprimir Nota de Venta', oculto: !!p.yape_id, onClick: () => imprimirComprobante(p) }
                              ]}
                              menu={[
                                { texto: 'Imprimir nota de venta', icono: 'fa-print', oculto: !p.yape_id, onClick: () => imprimirComprobante(p) },
                                { texto: 'Canjear por boleta o factura', icono: 'fa-file-invoice', oculto: !p.canjeable, onClick: () => abrirCanje(p) },
                                { texto: `Ver ${p.electronico ? p.electronico.tipo.toLowerCase() : ''} (PDF)`, icono: 'fa-file-pdf', oculto: !(p.electronico && p.electronico.enlace_pdf), onClick: () => window.open(p.electronico.enlace_pdf, '_blank', 'noopener') },
                                { texto: 'Editar', icono: 'fa-edit', onClick: () => abrirEditar(p), oculto: anulado },
                                { texto: 'Anular', icono: 'fa-ban', peligro: true, onClick: () => anularPago(p), oculto: anulado }
                              ]} />
                          </td>
                        )}
                      </tr>
                    );
                  })}
          </tbody>
        </table>
        <div id="paginacion-pagos" className="px-3 pb-2"><ControlesPagina lista={lista} /></div>
      </div>

      {/* Canjear la nota de venta por boleta (DNI) o factura (RUC) */}
      <Modal show={!!canje} onHide={() => setCanje(null)} centered size={canje && canje.vista ? 'lg' : undefined} id="modalCanje">
        {canje ? (
          <form onSubmit={verCanje}>
            <Modal.Header closeButton>
              <Modal.Title className="fw-bold fs-5"><i className="fas fa-file-invoice me-2" style={{ color: 'var(--gf-pink)' }}></i>Canjear nota de venta</Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <p className="small text-muted mb-3"><b>{canje.pago.comprobante}</b> · {canje.pago.concepto} · <b>{soles(canje.pago.monto)}</b></p>
              {canje.vista ? <VistaElectronico v={canje.vista} /> : (<>
              <div className="btn-group w-100 mb-3" role="group" aria-label="Tipo de comprobante">
                <button type="button" id="canje_boleta" className={`btn ${canje.tipo === 'Boleta' ? 'btn-gym' : 'btn-outline-secondary'}`} onClick={() => cambiarTipoCanje('Boleta')}>Boleta (DNI)</button>
                {conFacturas ? <button type="button" id="canje_factura" className={`btn ${canje.tipo === 'Factura' ? 'btn-gym' : 'btn-outline-secondary'}`} onClick={() => cambiarTipoCanje('Factura')}>Factura (RUC)</button> : null}
              </div>
              {canje.tipo === 'Factura' ? (
                <>
                  <label className="form-label small fw-bold mb-1" htmlFor="canje_ruc">RUC *</label>
                  <div className="input-group mb-2">
                    <input id="canje_ruc" className="form-control" inputMode="numeric" maxLength={11} required placeholder="20123456789" value={canje.documento}
                      onChange={(e) => ponerCanje('documento')(e.target.value.replace(/\D/g, ''))} />
                    <button type="button" className="btn btn-outline-secondary" id="canje_buscar_ruc" disabled={canje.documento.length !== 11 || buscandoRuc} onClick={buscarRuc}>
                      <i className={`fas ${buscandoRuc ? 'fa-spinner fa-spin' : 'fa-search'} me-1`}></i>Buscar
                    </button>
                  </div>
                  <Campo etiqueta="Razón social *" id="canje_razon" valor={canje.nombre} alCambiar={ponerCanje('nombre')} obligatorio maxLength={150} />
                  <Campo etiqueta="Dirección fiscal *" id="canje_direccion" valor={canje.direccion} alCambiar={ponerCanje('direccion')} obligatorio maxLength={255} />
                </>
              ) : (
                <>
                  <Campo etiqueta="DNI o carné de extranjería *" id="canje_doc" valor={canje.documento} alCambiar={(v) => ponerCanje('documento')(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} obligatorio maxLength={12}
                    ayuda="Por defecto, el de la clienta. Puede ir a nombre de otra persona (por ejemplo, quien paga)." />
                  <Campo etiqueta="Nombre completo *" id="canje_nombre" valor={canje.nombre} alCambiar={ponerCanje('nombre')} obligatorio maxLength={150} />
                </>
              )}
              <p className="small text-muted mb-0 mt-2"><i className="fas fa-circle-info me-1"></i>Una nota de venta se canjea una sola vez. Si luego hay que cambiarla, se anula el pago y sale su nota de crédito.</p>
              </>)}
            </Modal.Body>
            <Modal.Footer>
              {canje.vista ? (
                <>
                  <button type="button" className="btn btn-outline-secondary me-auto" id="canje_volver" onClick={() => setCanje(c => ({ ...c, vista: null }))}><i className="fas fa-arrow-left me-1"></i>Corregir</button>
                  <button type="button" className="btn btn-outline-dark" id="canje_imprimir_vista" onClick={() => imprimirElectronico(canje.vista, false)}><i className="fas fa-print me-1"></i>Imprimir vista previa</button>
                  <button type="button" className="btn btn-gym fw-bold" id="canje_confirmar" disabled={canjeando} onClick={confirmarCanje}><i className="fas fa-paper-plane me-2"></i>Emitir {canje.tipo.toLowerCase()}</button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn-outline-secondary" onClick={() => setCanje(null)}>Cancelar</button>
                  <button type="submit" className="btn btn-gym fw-bold" id="canje_ver" disabled={canjeando}><i className="fas fa-eye me-2"></i>Ver {canje.tipo.toLowerCase()}</button>
                </>
              )}
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Renovar membresía (pago + membresía en una sola operación) */}
      <Modal show={!!renovar} onHide={() => setRenovar(null)} centered id="modalRenovar">
        {renovar ? (
          <form id="formRenovar" onSubmit={confirmarRenovacion}>
            <Modal.Header closeButton>
              <Modal.Title className="fw-bold fs-5"><i className={`fas ${renovar.cambio ? 'fa-right-left' : 'fa-sync-alt'} me-2`} style={{ color: 'var(--gf-pink)' }}></i>{renovar.cambio ? 'Cambiar Membresía' : 'Renovar Membresía'}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
              {renovar.cambio ? (
                <div className="mb-3">
                  <div className="fw-bold">{renovar.cambio.nombre}</div>
                  <div className="small text-muted">Tiene: {renovar.cambio.tipo}. Se cambia por la que elijas, vence contando desde hoy y la nueva se cobra aparte.</div>
                </div>
              ) : <BuscadorCliente id="renovar_cliente" idBuscar="renovar_buscar" etiqueta="Clienta" valor={renovar.clienteId} alCambiar={(v) => ponerR('clienteId')(v)} />}
              {!renovar.cambio && clienteSel ? (
                <div id="renovar_actual" className="alert alert-light border py-2 small mb-3">
                  {actual === undefined ? <span className="text-muted">Buscando su membresía actual…</span>
                    : !actual ? <span><i className="fas fa-circle-info me-1 text-muted"></i>No tiene membresías todavía: la nueva empieza hoy.</span>
                      : (() => {
                        const dias = diasHasta(actual.fecha_vencimiento);
                        const estado = { vigente: ['ok', 'Vigente'], porvencer: ['aviso', 'Por vencer'], vencida: ['error', 'Vencida'], congelada: ['neutro', 'Congelada'], anulada: ['error', 'Anulada'] }[actual.situacion] || ['neutro', actual.situacion];
                        return (
                          <div className="d-flex flex-wrap align-items-center gap-2">
                            <span className="text-muted">Tiene ahora:</span>
                            <b>{actual.tipo}</b>
                            <Estado tipo={estado[0]}>{estado[1]}</Estado>
                            <span className="text-muted">
                              {actual.situacion === 'vencida' ? `venció el ${fmt(actual.fecha_vencimiento)}`
                                : actual.situacion === 'anulada' ? `anulada (vencía el ${fmt(actual.fecha_vencimiento)})`
                                  : `hasta el ${fmt(actual.fecha_vencimiento)} (${dias === 0 ? 'vence hoy' : `${dias} día${dias === 1 ? '' : 's'}`})`}
                            </span>
                          </div>
                        );
                      })()}
                </div>
              ) : null}
              <div className="mb-3">
                <label className="form-label fw-bold" htmlFor="renovar_plan">{renovar.cambio ? 'Nueva membresía' : 'Membresía'}</label>
                <select className="form-select" id="renovar_plan" required value={renovar.planId} onChange={(e) => ponerR('planId')(e.target.value)}>
                  <option value="">Selecciona una membresía...</option>
                  {renovar.planes.map(p => (
                    <option key={p.id} value={String(p.id)}>{p.nombre} — S/ {parseFloat(p.precio_vigente ?? p.precio).toFixed(2)}{p.en_oferta ? ' (oferta)' : ''} ({p.duracion_dias} días){actual && actual.tipo === p.nombre ? ' · la que tiene' : ''}</option>
                  ))}
                </select>
              </div>
              <div className="mb-3">
                <Selector id="renovar_metodo" etiqueta="Método de pago" valor={renovar.metodo} alCambiar={(v) => setRenovar(r => ({ ...r, metodo: v, partes: v === 'Mixto' ? (r.partes || partesIniciales()) : r.partes }))} opciones={METODOS_CON_PARTES} required clase="" />
                {renovar.metodo === 'Mixto' && resumen && resumen.d
                  ? <div className="mt-2"><PartesPago idBase="renovar_parte" total={Number(resumen.d.plan.precio)} partes={renovar.partes || partesIniciales()} alCambiar={(v) => ponerR('partes')(v)} /></div> : null}
                <CampoOperacion id="renovar_operacion" metodo={renovar.metodo} valor={renovar.operacion} alCambiar={ponerR('operacion')} clase="mt-2" />
                <small className="text-muted">Cobro presencial en recepción: el pago queda registrado como pagado.</small>
              </div>
              <div id="renovar_resumen" className={`alert alert-light border mb-0${resumen ? '' : ' d-none'}`}>
                {resumen && resumen.error ? <span className="text-danger">{resumen.error}</span> : null}
                {resumen && resumen.d ? (
                  <>
                    {resumen.d.anterior
                      ? <div className="small text-muted mb-1">{resumen.d.anterior.tipo} (vencía el {fmt(resumen.d.anterior.vence)}, le quedaban {resumen.d.anterior.diasRestantes} días) → <b>{resumen.d.plan.nombre}</b></div>
                      : resumen.d.membresiaActual
                        ? <div className="small text-muted mb-1">Membresía vigente: {resumen.d.membresiaActual.tipo} hasta {fmt(resumen.d.membresiaActual.vence)} (la nueva empieza después, no pierde días)</div>
                        : <div className="small text-muted mb-1">Sin membresía vigente: empieza hoy</div>}
                    <div><b>{resumen.d.anterior ? 'Desde' : 'Inicia'}:</b> {fmt(resumen.d.inicio)} &nbsp;·&nbsp; <b>Vence:</b> {fmt(resumen.d.vencimiento)}</div>
                    <div className="fs-5 fw-bold mt-1" style={{ color: 'var(--gf-pink)' }}>Total: S/ {parseFloat(resumen.d.plan.precio).toFixed(2)}</div>
                  </>
                ) : null}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setRenovar(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym text-white fw-bold" id="btn-renovar" disabled={procesando || !resumenListo || !!(resumen && resumen.error)}>
                {procesando ? 'Procesando...' : (renovar.cambio ? 'Cambiar y cobrar' : 'Renovar y cobrar')}
              </button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Registrar / editar pago */}
      <Modal show={!!pago} onHide={() => setPago(null)} centered id="modalPago">
        {pago ? (
          <form id="formPago" onSubmit={guardarPago}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{pago.id ? 'Editar Pago' : 'Registrar Pago'}</Modal.Title></Modal.Header>
            <Modal.Body>
              {pago.bloqueado ? (
                <div id="pago_aviso_cobrado" className="alert alert-info small py-2">
                  Pago ya cobrado: solo se pueden corregir el concepto y el comprobante. Si el monto o la clienta están mal, anúlalo y registra uno nuevo.
                </div>
              ) : null}
              <p className="small text-muted mb-2">Los campos con * son obligatorios.</p>
              <BuscadorCliente id="pago_usuario" etiqueta="Cliente" valor={pago.cliente_id} alCambiar={(v) => ponerP('cliente_id')(v)} deshabilitado={pago.bloqueado} inicial={pago.inicial} />
              <Campo id="pago_concepto" etiqueta="Concepto *" valor={pago.concepto} alCambiar={ponerP('concepto')} obligatorio placeholder="Ej: Clase suelta, saldo pendiente, casillero..." clase="mb-1" />
              <div className="d-flex flex-wrap gap-2 mb-1" aria-label="Atajos de concepto">
                {ATAJOS_CONCEPTO.map(a => (
                  <button key={a.texto} type="button" className="btn btn-sm btn-outline-secondary" onClick={() => ponerAtajo(a)}
                    title={a.ir === 'membresia' ? 'Abre Renovar membresía: el precio sale del catálogo' : a.ir === 'producto' ? 'Abre Venta rápida: el precio sale de la tienda' : undefined}>
                    {a.icono ? <i className={`fas ${a.icono} me-1`}></i> : null}{a.texto}{a.ir ? <i className="fas fa-arrow-right ms-1 small"></i> : null}
                  </button>
                ))}
              </div>
              <p className="small text-muted mb-3"><i className="fas fa-lock me-1"></i>Las membresías y los productos se cobran con su precio del catálogo: sus botones te llevan a Renovar membresía o a Venta rápida.</p>
              <div className="row">
                <div className="col-md-6"><CampoNumero id="pago_monto" etiqueta="Monto (S/.) *" valor={pago.monto} alCambiar={ponerP('monto')} decimales={2} min={0} obligatorio disabled={pago.bloqueado} clase="mb-3" /></div>
                <div className="col-md-6"><Selector id="pago_metodo" etiqueta="Método de pago *" valor={pago.metodo} alCambiar={ponerP('metodo')} opciones={METODOS_CON_PARTES} required disabled={pago.bloqueado} clase="mb-3" /></div>
              </div>
              {pago.metodo === 'Mixto' && (!pago.id || (!pago.bloqueado && pago.estado === 'Pagado' && pago.metodoOriginal !== 'Mixto'))
                ? <PartesPago idBase="pago_parte" total={Number(pago.monto || 0)} partes={pago.partes || partesIniciales()} alCambiar={ponerP('partes')} /> : null}
              {pago.metodo === 'Mixto' && pago.id && pago.metodo_detalle ? <p className="small text-muted">Pagado en partes: {pago.metodo_detalle}</p> : null}
              {!pago.bloqueado && pago.estado === 'Pagado' ? <CampoOperacion id="pago_operacion" metodo={pago.metodo} valor={pago.operacion} alCambiar={ponerP('operacion')} /> : null}
              {pago.bloqueado && pago.operacion ? <p className="small text-muted">N.º de operación: {pago.operacion}</p> : null}
              <details className="mb-2">
                <summary className="small fw-semibold text-muted mb-2">Más opciones</summary>
                <Selector id="pago_estado" etiqueta="Estado del pago (por defecto: Pagado)" valor={pago.estado} alCambiar={ponerP('estado')} opciones={['Pagado', 'Pendiente']} required disabled={pago.bloqueado} clase="mb-2" />
              </details>
              <p className="small text-muted mb-0">El número de la nota de venta se genera al guardar y lo ves al imprimir.</p>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setPago(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym text-white fw-bold">Guardar Pago</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
