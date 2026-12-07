// =============================================
// GIRL FIT - Módulo Delivery
// =============================================
//   - Pedidos: los de delivery de la tienda web, en tablero (una columna por etapa) o en lista. Se asigna un repartidor (queda "En espera") y, cuando el pedido
//     está preparado y el pago aprobado (o es contraentrega), se marca "Listo": el repartidor lo ve en su portal y
//     lo recoge. Mapa con dónde va cada repartidor en vivo (WebSocket "/delivery").
//   - Historial: resumen, entregas por día y pedidos de un repartidor, con filtros de fecha (DeliveryHistorial.jsx).
//   - Rendiciones: lo que cobró cada repartidor (Yape/Plin, tarjeta, efectivo) y el efectivo que debe entregar en recepción.
//   - Repartidores: los que entran a su portal con su celular y PIN (QR del portal para que lo escaneen).
//   - Postulaciones: el formulario "Trabaja con nosotros" de la web. Aceptar crea el repartidor con un PIN temporal al azar (se le entrega en persona).
//   - Configuración: costo del envío y desde cuánto es gratis.
// Tiempo real: área 'delivery' del canal "/web" (pedidos, repartidores y postulaciones nuevas).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import { io } from 'socket.io-client';
import Pagina from '../componentes/Pagina.jsx';
import { CampoNumero, Selector, Campo } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Buscador, Estado, FilaVacia, FiltrosRapidos, NombrePersona, FilasCargando, nombrePropio } from '../componentes/Ui.jsx';
import Mapa from '../componentes/Mapa.jsx';
import { api, soles } from '../nucleo/api';
import { confirmar, escaparHTML, pedirMotivo, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto, reducirFoto } from '../nucleo/util';
import { rangoFecha } from '../nucleo/fechas';
import { pedirCobroAlRecibir } from '../componentes/PagoEnPartes.jsx';
import DeliveryRendiciones, { FotoEntrega } from './DeliveryRendiciones.jsx';
import DeliveryHistorial from './DeliveryHistorial.jsx';
import './Delivery.css';

import { marca } from '../nucleo/marca';
// Duración en minutos para leer de un vistazo: "45 min", "1 h 05 min"
const duracion = (m) => (m === null || m === undefined ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`);
const promedioDe = (lista, tramo) => { const v = lista.map(p => p.demora && p.demora[tramo]).filter(x => x !== null && x !== undefined); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };

const PESTANAS = [['pedidos', 'fa-box', 'Pedidos'], ['entregados', 'fa-check-circle', 'Entregados'], ['historial', 'fa-chart-line', 'Historial'], ['rendiciones', 'fa-hand-holding-usd', 'Rendiciones'], ['repartidores', 'fa-motorcycle', 'Repartidores'], ['postulaciones', 'fa-user-plus', 'Postulaciones'], ['config', 'fa-sliders-h', 'Configuración']];
const ETAPAS = {
  'Sin repartidor': { tipo: 'error', icono: 'fa-user-slash' },
  'En espera': { tipo: 'aviso', icono: 'fa-hourglass-half' },
  Listo: { tipo: 'ok', icono: 'fa-box' },
  'En camino': { tipo: 'neutro', icono: 'fa-motorcycle' },
  Entregado: { tipo: 'ok', icono: 'fa-check' }
};
const VEHICULOS = ['Moto', 'Bicicleta', 'Auto', 'A pie'];
// Tablero (prototipo de Claude Design): una columna por etapa, de izquierda a derecha como avanza el pedido
const COLUMNAS = [['Sin repartidor', 'dl-col-sin'], ['En espera', 'dl-col-espera'], ['Listo', 'dl-col-listo'], ['En camino', 'dl-col-camino']];
const leerVista = () => { try { return localStorage.getItem('girlfit_delivery_vista') || 'tablero'; } catch (e) { return 'tablero'; } };
// "2026-11-16 18:30" -> "hace 25 min" / "hace 2 h" / "16/11 18:30"
function haceCuanto(f) {
  const d = new Date(String(f || '').replace(' ', 'T'));
  if (isNaN(d)) return f || '';
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(f).slice(11, 16)}`;
}
const mensaje = (e) => (e.estado ? e.message : 'Error de conexión');
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) : '');

function Etapa({ etapa }) {
  const e = ETAPAS[etapa] || ETAPAS['Sin repartidor'];
  return <Estado tipo={e.tipo} icono={e.icono}>{etapa}</Estado>;
}

export default function Delivery({ sesion, ir }) {
  const [pestana, setPestana] = useState('pedidos');
  const [buscarEntregado, setBuscarEntregado] = useState('');
  const [repEntregado, setRepEntregado] = useState(''); // filtro de Entregados por repartidor
  const [diaEntregado, setDiaEntregado] = useState(hoyTexto()); // filtro de Entregados por día de la entrega ('todos' = 7 días)
  const [fechaEscrita, setFechaEscrita] = useState(hoyTexto()); // lo que se escribe en "Otra fecha" (se aplica cuando está completa)
  const [entregadosAntes, setEntregadosAntes] = useState(null); // los de una fecha anterior a la semana (se piden al servidor)
  const [repHistorial, setRepHistorial] = useState(null); // repartidor elegido en Historial

  // ---------- Pedidos ----------
  const [pedidos, setPedidos] = useState(null);
  const [falla, setFalla] = useState('');
  const [filtro, setFiltro] = useState('pendientes');
  const [vista, setVista] = useState(leerVista); // tablero | lista
  const cambiarVista = (v) => { setVista(v); try { localStorage.setItem('girlfit_delivery_vista', v); } catch (e) { /* sin almacenamiento */ } };
  const [enVivo, setEnVivo] = useState({}); // repartidor_id -> { nombre, lat, lng, en }
  const [mapaPedido, setMapaPedido] = useState(null);
  const [fotoPedido, setFotoPedido] = useState(null); // foto que tomó el repartidor al entregar
  const cargarPedidos = useCallback(async () => {
    try { setPedidos(await api('/api/delivery/pedidos')); setFalla(''); } catch (e) { setFalla(mensaje(e)); }
  }, []);

  // ---------- Repartidores y postulaciones ----------
  const [repartidores, setRepartidores] = useState(null);
  const [postulaciones, setPostulaciones] = useState(null);
  const [estadoPost, setEstadoPost] = useState('Pendiente');
  const [editando, setEditando] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [qr, setQr] = useState(null); // { src, url }
  const cargarRepartidores = useCallback(async () => {
    try { setRepartidores(await api('/api/delivery/repartidores')); } catch (e) { setRepartidores(l => l || []); }
  }, []);
  const cargarPostulaciones = useCallback(async () => {
    try { setPostulaciones(await api(`/api/delivery/postulaciones?estado=${encodeURIComponent(estadoPost)}`)); } catch (e) { setPostulaciones(l => l || []); }
  }, [estadoPost]);

  // ---------- Configuración ----------
  const [config, setConfig] = useState({ activo: true, costo: '', gratis_desde: '', distritos: '', costos_distrito: {}, condiciones_repartidor: '' });
  const [zona, setZona] = useState([]); // distritos guardados: la tienda y los repartidores solo usan estos
  const cargarConfig = useCallback(async () => {
    try {
      const d = await api('/api/delivery/config');
      setConfig({ activo: !!d.activo, costo: String(d.costo ?? ''), gratis_desde: d.gratis_desde === null ? '' : String(d.gratis_desde), distritos: (d.distritos || []).join('\n'), condiciones_repartidor: d.condiciones_repartidor || '',
        costos_distrito: Object.fromEntries(Object.entries(d.costos_distrito || {}).map(([k, v]) => [k, String(v)])) });
      setZona(d.distritos || []);
    } catch (e) { /* sin datos */ }
  }, []);

  useEffect(() => { cargarPedidos(); cargarRepartidores(); cargarConfig(); }, [cargarPedidos, cargarRepartidores, cargarConfig]);
  // Entregados de una fecha fuera de la semana que ya trae el tablero: se piden aparte (y se renuevan con el tiempo real)
  const haceUnaSemana = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return hoyTexto(d); })();
  const fechaAntigua = diaEntregado !== 'todos' && diaEntregado < haceUnaSemana ? diaEntregado : '';
  useEffect(() => {
    if (!fechaAntigua) { setEntregadosAntes(null); return; }
    let vigente = true;
    setEntregadosAntes(null);
    api(`/api/delivery/entregados?fecha=${fechaAntigua}`).then(l => { if (vigente) setEntregadosAntes(l); }).catch(e => { if (vigente) { setEntregadosAntes([]); setFalla(mensaje(e)); } });
    return () => { vigente = false; };
  }, [fechaAntigua, pedidos]);
  useEffect(() => { cargarPostulaciones(); }, [cargarPostulaciones]);
  useTiempoReal(['delivery', 'pedidos'], () => { cargarPedidos(); cargarRepartidores(); cargarPostulaciones(); });

  // Dónde va cada repartidor (lo manda su celular por WebSocket)
  useEffect(() => {
    const s = io('/delivery', { transports: ['websocket', 'polling'] });
    s.on('repartidor', (d) => setEnVivo(m => ({ ...m, [d.id]: d })));
    return () => { s.close(); };
  }, []);

  // ---------- Acciones de pedidos ----------
  async function accion(url, cuerpo, ok) {
    try { await api(url, { metodo: 'POST', cuerpo }); if (ok) toast(ok); cargarPedidos(); cargarRepartidores(); }
    catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
  }
  const asignar = (p, repartidorId) => accion(`/api/delivery/pedidos/${p.id}/asignar`, { repartidor_id: repartidorId ? Number(repartidorId) : null }, repartidorId ? 'Repartidor asignado' : 'Repartidor quitado');
  const listo = (p, si = true) => accion(`/api/delivery/pedidos/${p.id}/listo`, { listo: si }, si ? 'Pedido listo: el repartidor ya lo ve' : 'Pedido en espera');

  async function enviarConOtro(p) {
    const r = await Swal.fire({
      title: `Enviar el pedido #${p.id}`, text: 'Con alguien que no es repartidor de ' + marca() + ' (mototaxi, aplicativo...). ¿Quién lo lleva?',
      input: 'text', inputPlaceholder: 'Ej.: Mototaxi de Carlos', showCancelButton: true, confirmButtonText: 'Enviar', cancelButtonText: 'Cancelar',
      inputValidator: (v) => (String(v || '').trim().length < 2 ? 'Escribe quién lo lleva' : undefined)
    });
    if (r.isConfirmed) accion(`/api/delivery/pedidos/${p.id}/enviar`, { repartidor: r.value.trim() }, 'Pedido en camino');
  }

  async function entregar(p) {
    let cobro = {};
    if (p.por_cobrar > 0) {
      cobro = await pedirCobroAlRecibir({ titulo: '¿El pedido ya llegó a la clienta?', texto: `Cobro al recibir: <b>${escaparHTML(soles(p.por_cobrar))}</b>.${p.vuelto > 0 ? ` Pagaba con ${escaparHTML(soles(p.paga_con))} (vuelto ${escaparHTML(soles(p.vuelto))}).` : ''} ¿Cómo pagó?`, boton: 'Entregado y cobrado', total: Number(p.por_cobrar) });
      if (!cobro) return;
    } else if (!(await confirmar({ titulo: '¿El pedido ya llegó a la clienta?', boton: 'Sí, entregado', icono: 'question' }))) return;
    accion(`/api/delivery/pedidos/${p.id}/entregar`, cobro, 'Pedido entregado');
  }

  // ---------- Acciones de repartidores ----------
  async function verQr() {
    try {
      const r = await fetch('/api/delivery/qr', { credentials: 'same-origin' });
      if (!r.ok) throw new Error('No se pudo crear el QR');
      setQr({ src: URL.createObjectURL(await r.blob()), url: r.headers.get('X-Portal-Url') });
    } catch (e) { Swal.fire('Atención', e.message, 'warning'); }
  }
  const cerrarQr = () => { if (qr) URL.revokeObjectURL(qr.src); setQr(null); };

  async function reiniciarPin(r) {
    if (!(await confirmar({ titulo: '¿Reiniciar su PIN?', html: `<b>${escaparHTML(r.nombre)}</b> recibirá un PIN temporal nuevo y deberá cambiarlo al entrar. Su sesión abierta se cierra.`, boton: 'Reiniciar PIN' }))) return;
    try {
      const n = await api(`/api/delivery/repartidores/${r.id}/pin`, { metodo: 'POST' });
      Swal.fire({ icon: 'success', title: 'PIN reiniciado', html: `Entrégale a ${escaparHTML(r.nombres)} <b>en persona</b> su PIN temporal:<div class="display-6 fw-bold my-2" id="pin-temporal">${escaparHTML(n.pin)}</div>Lo cambiará al entrar. No lo mandes por un chat de grupo.` });
      cargarRepartidores();
    }
    catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
  }
  async function eliminar(r) {
    if (!(await confirmar({ titulo: '¿Eliminar a este repartidor?', html: `<b>${escaparHTML(r.nombre)}</b> ya no podrá entrar a su portal.`, boton: 'Eliminar', peligro: true }))) return;
    try { await api(`/api/delivery/repartidores/${r.id}`, { metodo: 'DELETE' }); toast('Repartidor eliminado'); cargarRepartidores(); }
    catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
  }
  const abrirEditar = (r) => setEditando({ id: r.id, nombre: r.nombre, celular: r.celular, vehiculo: r.vehiculo, placa: r.placa || '', licencia: r.licencia || '', soat_vigente: !!r.soat_vigente, distritos: r.distritos, estado: r.estado });
  const poner = (campo) => (v) => setEditando(e => ({ ...e, [campo]: v }));
  // Nuevo repartidor desde el panel (sin que postule por la web): queda con un PIN temporal para entregarle en persona
  const abrirNuevo = () => setEditando({ nuevo: true, nombre: 'Nuevo repartidor', nombres: '', apellidos: '', dni: '', celular: '', vehiculo: 'Moto', placa: '', licencia: '', soat_vigente: false, distritos: '', foto: null, estado: 'Activo' });
  async function elegirFotoNuevo(ev) {
    const f = ev.target.files[0];
    if (!f) return;
    try { const foto = await reducirFoto(f, { lado: 800 }); setEditando(e => ({ ...e, foto })); } catch (e) { Swal.fire('Foto', e.message, 'warning'); }
  }
  async function guardarRepartidor(ev) {
    ev.preventDefault();
    setGuardando(true);
    if (editando.nuevo) {
      try {
        const e = editando;
        const datos = { nombres: e.nombres, apellidos: e.apellidos, dni: e.dni, celular: e.celular, vehiculo: e.vehiculo, placa: e.placa, licencia: e.licencia, soat_vigente: e.soat_vigente, distritos: e.distritos, foto: e.foto };
        const r = await api('/api/delivery/repartidores', { metodo: 'POST', cuerpo: datos });
        setEditando(null); cargarRepartidores();
        Swal.fire({ icon: 'success', title: '¡Nuevo repartidor!', html: `Entrégale a ${escaparHTML(r.nombre)} <b>en persona</b> su PIN temporal:<div class="display-6 fw-bold my-2" id="pin-temporal">${escaparHTML(r.pin)}</div>Entra al portal (QR) con su celular ${escaparHTML(r.celular)} y lo cambiará al entrar.` });
      } catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
      setGuardando(false);
      return;
    }
    try {
      const { id, ...datos } = editando;
      delete datos.nombre; // el nombre no se cambia desde aquí
      await api(`/api/delivery/repartidores/${id}`, { metodo: 'PUT', cuerpo: datos });
      setEditando(null); toast('Repartidor guardado'); cargarRepartidores();
    } catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
    setGuardando(false);
  }

  // ---------- Acciones de postulaciones ----------
  async function aceptar(p) {
    if (!(await confirmar({ titulo: '¿Aceptar como repartidor?', html: `<b>${escaparHTML(`${p.nombres} ${p.apellidos}`)}</b> podrá entrar a su portal con su celular y un PIN temporal que verás al aceptar.`, boton: 'Aceptar', icono: 'question' }))) return;
    try {
      const r = await api(`/api/delivery/postulaciones/${p.id}/aceptar`, { metodo: 'POST' });
      Swal.fire({ icon: 'success', title: '¡Nuevo repartidor!', html: `Entrégale a ${escaparHTML(p.nombres)} <b>en persona</b> su PIN temporal:<div class="display-6 fw-bold my-2" id="pin-temporal">${escaparHTML(r.pin)}</div>Entra al portal (QR) con su celular ${escaparHTML(r.celular)} y lo cambiará al entrar.` });
      cargarPostulaciones(); cargarRepartidores();
    } catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
  }
  async function rechazar(p) {
    const motivo = await pedirMotivo({ titulo: 'Rechazar la postulación', texto: `${p.nombres} ${p.apellidos}`, boton: 'Rechazar', minimo: 3 });
    if (!motivo) return;
    try { await api(`/api/delivery/postulaciones/${p.id}/rechazar`, { metodo: 'POST', cuerpo: { motivo } }); toast('Postulación rechazada'); cargarPostulaciones(); }
    catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
  }

  async function guardarConfig() {
    try { await api('/api/delivery/config', { metodo: 'PUT', cuerpo: config }); toast('Delivery guardado: la tienda web se actualiza sola'); cargarConfig(); }
    catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
  }

  // ---------- Vista ----------
  const lista = pedidos || [];
  const cuenta = (f) => lista.filter(f).length;
  const FILTROS = [
    { id: 'pendientes', texto: 'Por entregar', n: cuenta(p => p.etapa !== 'Entregado') },
    { id: 'Sin repartidor', texto: 'Sin repartidor', n: cuenta(p => p.etapa === 'Sin repartidor'), tipo: 'error' },
    { id: 'En espera', texto: 'En espera', n: cuenta(p => p.etapa === 'En espera'), tipo: 'aviso' },
    { id: 'Listo', texto: 'Listos', n: cuenta(p => p.etapa === 'Listo') },
    { id: 'En camino', texto: 'En camino', n: cuenta(p => p.etapa === 'En camino') }
  ];
  // Tarjeta de un pedido (tablero y Entregados): mismo modelo del prototipo
  const tarjetaPedido = (p) => (
<article key={p.id} className="dl-tarjeta" data-pedido={p.id}>
      <div className="d-flex align-items-baseline gap-2"><b className="flex-grow-1">#{p.id}</b><span className="small text-muted">{haceCuanto(p.fecha)}</span></div>
      <div className="fw-bold"><NombrePersona nombre={p.cliente} /></div>
      <div className="small text-muted"><i className="fas fa-map-marker-alt me-1"></i>{p.distrito_envio}{p.destino_lat !== null ? <> · <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => setMapaPedido(p)}>ver mapa</button></> : null}</div>
      <div className="small">{p.productos}</div>
      <div className="d-flex align-items-center gap-2"><span className="monto flex-grow-1">{soles(p.total)}</span>
        {p.por_cobrar > 0 ? <Estado tipo="aviso" icono="fa-hand-holding-usd">Cobrar al recibir</Estado>
          : p.estado_pago === 'Pagado' ? <Estado tipo="ok" icono="fa-check">Pagado</Estado> : <Estado tipo="error" icono="fa-clock">Pago sin aprobar</Estado>}</div>
      {p.por_cobrar > 0 && p.vuelto > 0 ? <div className="dl-vuelto" data-vuelto={p.id}><i className="fas fa-coins me-1"></i>Paga con {soles(p.paga_con)}: llevar <b>{soles(p.vuelto)}</b> de vuelto</div> : null}
      {p.entrega === 'Por enviar' ? (
        <select className="form-select form-select-sm" aria-label={`Repartidor del pedido ${p.id}`} value={p.repartidor_id || ''} onChange={e => asignar(p, e.target.value)}>
          <option value="">— Elegir repartidor —</option>
          {activos.map(r => <option key={r.id} value={r.id}>{r.nombre} ({r.vehiculo})</option>)}
        </select>
      ) : p.repartidor ? <div className="dl-repartidor"><i className="fas fa-motorcycle"></i><span>{nombrePropio(p.repartidor)}{p.enviado_en && p.etapa === 'En camino' ? <span className="text-muted fw-normal"> · salió {p.enviado_en}</span> : null}</span></div> : null}
      {p.etapa === 'En espera' ? <button type="button" className="btn btn-gym btn-sm fw-bold w-100" onClick={() => listo(p)}><i className="fas fa-box me-1"></i>Marcar listo</button> : null}
      {p.etapa === 'Listo' ? <div className="small text-muted">Listo{p.listo_en ? ` desde las ${p.listo_en}` : ''}: el repartidor lo recoge.</div> : null}
      {p.etapa === 'En camino' ? <button type="button" className="btn btn-outline-success btn-sm fw-bold w-100" onClick={() => entregar(p)}><i className="fas fa-check me-1"></i>Entregado</button> : null}
      {p.etapa === 'Entregado' && p.demora ? (
        <div className="dl-demora" data-demora={p.id}>
          <div><i className="fas fa-stopwatch me-1"></i>Llegó en <b>{duracion(p.demora.total)}</b></div>
          <div className="small text-muted">{[p.demora.preparar !== null ? `preparar ${duracion(p.demora.preparar)}` : null, p.demora.recoger !== null ? `esperar al repartidor ${duracion(p.demora.recoger)}` : null, p.demora.camino !== null ? `camino ${duracion(p.demora.camino)}` : null].filter(Boolean).join(' · ')}</div>
        </div>
      ) : null}
      {p.etapa === 'Entregado' && p.tiene_foto ? <button type="button" className="btn btn-link btn-sm p-0 text-start" onClick={() => setFotoPedido(p)}><i className="fas fa-camera me-1"></i>Ver foto de la entrega</button> : null}
      {p.entrega === 'Por enviar' ? (
        <div className="d-flex gap-3 small">
          {p.etapa === 'Listo' ? <button type="button" className="btn btn-link btn-sm p-0" onClick={() => listo(p, false)}>Volver a en espera</button> : null}
          <button type="button" className="btn btn-link btn-sm p-0" onClick={() => enviarConOtro(p)}>Enviar con otra persona</button>
        </div>
      ) : null}
    </article>
  );
  const visibles = filtro === 'pendientes' ? lista.filter(p => p.etapa !== 'Entregado') : lista.filter(p => p.etapa === filtro);
  const activos = (repartidores || []).filter(r => r.estado === 'Activo');
  const pendientesPost = (postulaciones || []).length;

  // Mapa general: destinos de los pedidos en camino y dónde va cada repartidor
  const puntosVivo = useMemo(() => [
    ...lista.filter(p => p.etapa === 'En camino' && p.destino_lat !== null).map(p => ({ id: `d${p.id}`, lat: p.destino_lat, lng: p.destino_lng, tipo: 'destino', texto: `#${p.id} · ${p.cliente}` })),
    ...Object.values(enVivo).map(r => ({ id: `r${r.id}`, lat: r.lat, lng: r.lng, tipo: 'repartidor', texto: `${r.nombre} · ${hora(r.en)}` }))
  ], [lista, enVivo]);

  return (
    <Pagina titulo="Delivery" icono="fa-truck" sesion={sesion} ir={ir}
      ayuda="Asigna cada pedido a un repartidor y márcalo listo cuando esté preparado. El repartidor lo ve en su portal y la clienta lo sigue en el mapa."
      acciones={<button type="button" className="btn btn-gym fw-bold" id="dl-qr" onClick={verQr}><i className="fas fa-qrcode me-2"></i>QR del portal</button>}>
      <ul className="nav nav-pills mb-3" role="tablist">
        {PESTANAS.map(([id, icono, texto]) => (
          <li key={id} className="nav-item" role="presentation">
            <button type="button" role="tab" aria-selected={pestana === id} className={`nav-link${pestana === id ? ' active' : ''}`} id={`dl-tab-${id}`} onClick={() => setPestana(id)}>
              <i className={`fas ${icono} me-2`}></i>{texto}
              {id === 'postulaciones' && estadoPost === 'Pendiente' && pendientesPost ? <span className="badge text-bg-warning ms-2">{pendientesPost}</span> : null}
              {id === 'entregados' && pedidos ? <span className="dl-tab-n ms-2">{cuenta(p => p.etapa === 'Entregado')}</span> : null}
            </button>
          </li>
        ))}
      </ul>

      {/* ---------- Pedidos ---------- */}
      <div hidden={pestana !== 'pedidos'}>
        {/* Resumen (prototipo): pedidos activos y lo que falta cobrar al entregar */}
        <div className="dl-resumen" id="dl-resumen">
          <div><i className="fas fa-receipt"></i><span>Activos</span><b>{cuenta(p => p.etapa !== 'Entregado')}</b></div>
          <div><i className="fas fa-hand-holding-usd"></i><span>Por cobrar al entregar</span><b>{soles(lista.filter(p => p.etapa !== 'Entregado').reduce((t, p) => t + (Number(p.por_cobrar) || 0), 0))}</b></div>
          <div><i className="fas fa-motorcycle"></i><span>En camino</span><b>{cuenta(p => p.etapa === 'En camino')}</b></div>
          <span className="dl-resumen-vivo"><span className="dl-vivo"></span>Actualizando en tiempo real</span>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
          <div className="btn-group" role="group" aria-label="Vista de los pedidos">
            <button type="button" id="dl-vista-tablero" className={`btn btn-outline-secondary btn-sm${vista === 'tablero' ? ' active' : ''}`} aria-pressed={vista === 'tablero'} onClick={() => cambiarVista('tablero')}><i className="fas fa-columns me-1"></i>Tablero</button>
            <button type="button" id="dl-vista-lista" className={`btn btn-outline-secondary btn-sm${vista === 'lista' ? ' active' : ''}`} aria-pressed={vista === 'lista'} onClick={() => cambiarVista('lista')}><i className="fas fa-list me-1"></i>Lista</button>
          </div>
          {vista === 'lista' ? <FiltrosRapidos opciones={FILTROS} valor={filtro} alCambiar={setFiltro} /> : null}
        </div>
        {puntosVivo.length ? (
          <div className="table-container mb-3">
            <h6 className="fw-bold mb-2"><i className="fas fa-map-marked-alt me-2 text-gf-pink"></i>En camino ahora</h6>
            <Mapa puntos={puntosVivo} alto={280} ajustar={false} />
          </div>
        ) : null}
        {vista === 'tablero' ? (
          <div className="dl-tablero" id="dl-tablero">
            {falla ? <div className="text-danger">{falla}</div> : COLUMNAS.map(([etapa, clase]) => {
              const enColumna = lista.filter(p => p.etapa === etapa);
              return (
                <section key={etapa} className={`dl-columna ${clase}`} aria-label={`${etapa}: ${enColumna.length}`}>
                  <header className="dl-columna-titulo"><span className="dl-punto"></span><span className="flex-grow-1">{etapa === 'Entregado' ? 'Entregados (7 días)' : etapa}</span><span className="dl-contador">{pedidos === null ? '…' : enColumna.length}</span></header>
                  {pedidos === null ? <div className="gf-hueso" style={{ height: 120, borderRadius: 16 }}></div> : null}
                  {pedidos !== null && !enColumna.length ? <div className="dl-columna-vacia">Sin pedidos</div> : null}
                  {enColumna.map(tarjetaPedido)}
                </section>
              );
            })}
          </div>
        ) : (
        <div className="table-container">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-active"><tr><th>Pedido</th><th>Entrega</th><th>Pago</th><th>Estado</th><th>Repartidor</th><th className="text-end">Acciones</th></tr></thead>
              <tbody id="dl-pedidos">
                {falla ? <tr><td colSpan={6} className="text-center text-danger">{falla}</td></tr>
                  : pedidos === null ? <FilasCargando columnas={6} />
                    : !visibles.length ? <FilaVacia columnas={6} icono="fa-truck" texto={filtro === 'pendientes' ? 'No hay pedidos de delivery por entregar' : 'Nada en este filtro'} detalle="Cuando una clienta pida delivery en la tienda web, aparecerá aquí." />
                      : visibles.map(p => (
                        <tr key={p.id} data-pedido={p.id}>
                          <td>
                            <div className="fw-bold">#{p.id} · <NombrePersona nombre={p.cliente} /></div>
                            <div className="small text-muted">{p.productos}</div>
                            <div className="small text-muted">{p.fecha}</div>
                          </td>
                          <td className="small">
                            <div>{p.direccion_envio}, {p.distrito_envio}</div>
                            {p.referencia_envio ? <div className="text-muted">{p.referencia_envio}</div> : null}
                            <div className="text-muted"><i className="fas fa-phone me-1"></i>{p.celular_envio}</div>
                            {p.destino_lat !== null ? <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setMapaPedido(p)}><i className="fas fa-map-marker-alt me-1"></i>Ver en el mapa</button> : <span className="text-muted">Sin punto en el mapa</span>}
                          </td>
                          <td className="small">
                            <span className="monto">{soles(p.total)}</span>
                            <div>{p.por_cobrar > 0 ? <Estado tipo="aviso" icono="fa-hand-holding-usd">Cobrar al recibir</Estado>
                              : p.estado_pago === 'Pagado' ? <Estado tipo="ok" icono="fa-check">Pagado</Estado> : <Estado tipo="error" icono="fa-clock">Pago sin aprobar</Estado>}</div>
                            {p.por_cobrar > 0 && p.vuelto > 0 ? <div className="dl-vuelto"><i className="fas fa-coins me-1"></i>Paga con {soles(p.paga_con)} · vuelto <b>{soles(p.vuelto)}</b></div> : null}
                          </td>
                          <td><Etapa etapa={p.etapa} />{p.listo_en && p.etapa === 'Listo' ? <div className="small text-muted">desde las {p.listo_en}</div> : null}{p.enviado_en && p.etapa === 'En camino' ? <div className="small text-muted">salió {p.enviado_en}</div> : null}</td>
                          <td style={{ minWidth: 190 }}>
                            {p.entrega === 'Por enviar' ? (
                              <select className="form-select form-select-sm" aria-label="Repartidor" value={p.repartidor_id || ''} onChange={e => asignar(p, e.target.value)}>
                                <option value="">— Elegir repartidor —</option>
                                {activos.map(r => <option key={r.id} value={r.id}>{r.nombre} ({r.vehiculo})</option>)}
                              </select>
                            ) : <span className="small">{p.repartidor || '—'}</span>}
                          </td>
                          <td className="text-end">
                            <AccionesFila
                              acciones={p.etapa === 'En espera' ? [{ texto: 'Marcar listo', icono: 'fa-box', clase: 'btn-gym fw-bold', onClick: () => listo(p) }]
                                : p.etapa === 'En camino' ? [{ texto: 'Entregado', icono: 'fa-check', clase: 'btn-outline-success', onClick: () => entregar(p) }] : []}
                              menu={p.entrega === 'Por enviar' ? [
                                p.etapa === 'Listo' ? { texto: 'Volver a "en espera"', icono: 'fa-hourglass-half', onClick: () => listo(p, false) } : null,
                                { texto: 'Enviar con otra persona', icono: 'fa-people-carry', onClick: () => enviarConOtro(p) }
                              ].filter(Boolean) : []} />
                          </td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </div>
        </div>
        )}
        <small className="text-muted d-block mt-2">En espera: tiene repartidor pero aún no está listo (por ejemplo, el pago en línea no está aprobado). Listo: el repartidor ya puede recogerlo; él marca "Lo recogí" y "Entregado" en su portal.</small>
      </div>

      {/* ---------- Repartidores ---------- */}
      {/* ---------- Entregados (historial de los últimos 7 días) ---------- */}
      <div hidden={pestana !== 'entregados'}>
        {(() => {
          const t = buscarEntregado.trim().toLowerCase();
          const base = fechaAntigua ? (entregadosAntes || []) : lista.filter(p => p.etapa === 'Entregado');
          const delRepartidor = base
            .filter(p => !repEntregado || (repEntregado === 'otros' ? !p.repartidor_id : String(p.repartidor_id) === repEntregado))
            .filter(p => !t || [p.id, p.cliente, p.distrito_envio, p.repartidor, p.productos].join(' ').toLowerCase().includes(t));
          // Días de reparto: Hoy y Ayer siempre; los demás de la semana solo si tienen entregas
          const diaDe = (p) => String(p.entregado_en || '').slice(0, 10);
          const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
          const dias = [];
          for (let i = 0; i <= 7; i++) {
            const d = new Date(); d.setDate(d.getDate() - i);
            const id = hoyTexto(d);
            const n = delRepartidor.filter(p => diaDe(p) === id).length;
            if (fechaAntigua) continue;
            if (i < 2 || n) dias.push({ id, texto: i === 0 ? 'Hoy' : i === 1 ? 'Ayer' : `${DIAS_SEMANA[d.getDay()]} ${id.slice(8, 10)}/${id.slice(5, 7)}`, n });
          }
          if (fechaAntigua) dias.unshift({ id: 'hoy', texto: 'Hoy' }, { id: 'todos', texto: 'Los 7 días' });
          else dias.push({ id: 'todos', texto: 'Los 7 días', n: delRepartidor.length });
          const fechaLarga = (f) => { const d = new Date(f + 'T12:00:00'); return `${DIAS_SEMANA[d.getDay()]} ${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`; };
          const entregados = delRepartidor.filter(p => diaEntregado === 'todos' || diaDe(p) === diaEntregado)
            .sort((a, b) => String(b.entregado_en).localeCompare(String(a.entregado_en)));
          const diaElegido = dias.find(d => d.id === diaEntregado);
          const nombreDia = diaEntregado === 'todos' ? 'en 7 días' : fechaAntigua ? `el ${fechaLarga(fechaAntigua)}` : diaElegido ? (diaElegido.texto === 'Hoy' || diaElegido.texto === 'Ayer' ? diaElegido.texto.toLowerCase() : `el ${diaElegido.texto}`) : '';
          const total = entregados.reduce((s2, p) => s2 + Number(p.total || 0), 0);
          return (
            <>
              <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                <div className="dl-resumen mb-0">
                  <div><i className="fas fa-check-circle"></i><span>Entregados {nombreDia}</span><b>{entregados.length}</b></div>
                  <div><i className="fas fa-coins"></i><span>Vendido</span><b>{soles(total)}</b></div>
                  <div id="dl-demora-promedio" title="Desde que la clienta hizo el pedido hasta que lo recibió"><i className="fas fa-stopwatch"></i><span>Demora promedio{repEntregado ? '' : ' (todos)'}</span><b>{duracion(promedioDe(entregados, 'total'))}</b>
                    {promedioDe(entregados, 'camino') !== null ? <small className="text-muted">camino {duracion(promedioDe(entregados, 'camino'))}</small> : null}</div>
                </div>
                <select className="form-select ms-auto" id="dl-entregados-repartidor" aria-label="Repartidor" style={{ width: 'auto' }} value={repEntregado} onChange={e => setRepEntregado(e.target.value)}>
                  <option value="">Todos los repartidores</option>
                  {(repartidores || []).filter(r => r.estado !== 'Eliminado').map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                  <option value="otros">Otra persona (mototaxi, aplicativo…)</option>
                </select>
                <div className="dl-buscar"><Buscador id="buscador-entregados" placeholder="Buscar por clienta, N.º, distrito o repartidor" valor={buscarEntregado} alCambiar={setBuscarEntregado} /></div>
              </div>
              <div className="d-flex flex-wrap align-items-center gap-2 mb-3" id="dl-entregados-dia">
                <FiltrosRapidos opciones={dias} valor={diaEntregado} alCambiar={(id) => { const d = id === 'hoy' ? hoyTexto() : id; setDiaEntregado(d); setFechaEscrita(d === 'todos' ? '' : d); }} />
                <label className="small d-flex align-items-center gap-2 mb-0">Otra fecha
                  <input type="date" {...rangoFecha('filtro')} max={hoyTexto()} className="form-control form-control-sm" id="dl-entregados-fecha" style={{ width: 'auto' }}
                    value={fechaEscrita} onChange={e => { const v = e.target.value; setFechaEscrita(v); if (v >= e.target.min && v <= hoyTexto()) setDiaEntregado(v); }} />
                </label>
              </div>
              <div className="dl-entregados" id="dl-entregados">
                {pedidos === null || (fechaAntigua && entregadosAntes === null) ? <div className="gf-hueso" style={{ height: 160, borderRadius: 16 }}></div>
                  : !entregados.length ? <div className="dl-columna-vacia">{t ? 'No hay entregados con esa búsqueda' : diaEntregado === 'todos' ? 'Todavía no hay pedidos entregados en los últimos 7 días' : `No hubo entregas ${nombreDia}`}</div>
                    : entregados.map(tarjetaPedido)}
              </div>
            </>
          );
        })()}
      </div>

      {/* ---------- Historial del repartidor ---------- */}
      <div hidden={pestana !== 'historial'}>
        {pestana === 'historial' ? <DeliveryHistorial repartidores={repartidores} elegido={repHistorial} alElegir={setRepHistorial} verFoto={setFotoPedido} /> : null}
      </div>

      {/* ---------- Rendiciones ---------- */}
      <div hidden={pestana !== 'rendiciones'}>
        {pestana === 'rendiciones' ? <DeliveryRendiciones repartidores={repartidores} /> : null}
      </div>
      <FotoEntrega pedido={fotoPedido} alCerrar={() => setFotoPedido(null)} />

      <div hidden={pestana !== 'repartidores'}>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
          <span className="small text-muted flex-grow-1">Puedes agregarlo aquí o aceptar a quien postuló desde la página web (pestaña Postulaciones).</span>
          <button type="button" className="btn btn-gym fw-bold" id="dl-nuevo-repartidor" onClick={abrirNuevo}><i className="fas fa-plus-circle me-2"></i>Nuevo repartidor</button>
        </div>
        <div className="table-container">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-active"><tr><th>Repartidor</th><th>Vehículo</th><th className="d-none d-md-table-cell">Distritos</th><th>Pedidos</th><th>Estado</th><th className="text-end">Acciones</th></tr></thead>
              <tbody id="dl-repartidores">
                {repartidores === null ? <FilasCargando columnas={6} />
                  : !repartidores.length ? <FilaVacia columnas={6} icono="fa-motorcycle" texto="Aún no hay repartidores" detalle="Agrégalo con el botón Nuevo repartidor o acepta una postulación de la web." accion={{ texto: 'Nuevo repartidor', icono: 'fa-plus', onClick: abrirNuevo }} />
                    : repartidores.map(r => (
                      <tr key={r.id}>
                        <td>
                          <div className="d-flex align-items-center gap-2">
                            {r.tiene_foto ? <img className="dl-foto" src={`/api/delivery/repartidores/${r.id}/foto?v=${r.foto_version}`} alt="" /> : <span className="dl-foto vacia"><i className="fas fa-user"></i></span>}
                            <div><NombrePersona nombre={r.nombre} /><div className="small text-muted">{r.celular} · DNI {r.dni}</div></div>
                          </div>
                        </td>
                        <td className="small">{r.vehiculo}{r.placa ? <div className="text-muted">{r.placa}{r.soat_vigente ? ' · SOAT' : ''}</div> : null}</td>
                        <td className="small d-none d-md-table-cell">{r.distritos}</td>
                        <td className="small">{r.pendientes} por entregar<div className="text-muted">{r.entregados} entregados</div></td>
                        <td>
                          <Estado tipo={r.estado === 'Activo' ? 'ok' : 'neutro'}>{r.estado}</Estado>
                          {r.bloqueado ? <div><Estado tipo="error" icono="fa-lock">Bloqueado</Estado></div> : !r.pin_cambiado ? <div className="small text-muted">Aún no crea su PIN de 6 números</div> : null}
                        </td>
                        <td className="text-end">
                          <AccionesFila acciones={[{ texto: 'Historial', icono: 'fa-chart-line', onClick: () => { setRepHistorial(r.id); setPestana('historial'); } }, { texto: 'Editar', icono: 'fa-edit', onClick: () => abrirEditar(r) }]}
                            menu={[{ texto: 'Reiniciar PIN', icono: 'fa-key', onClick: () => reiniciarPin(r) }, { texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(r) }]} />
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ---------- Postulaciones ---------- */}
      <div hidden={pestana !== 'postulaciones'}>
        <div className="mb-3">
          <FiltrosRapidos valor={estadoPost} alCambiar={setEstadoPost} opciones={[{ id: 'Pendiente', texto: 'Por revisar' }, { id: 'Aceptada', texto: 'Aceptadas' }, { id: 'Rechazada', texto: 'Rechazadas' }]} />
        </div>
        <div className="row g-3" id="dl-postulaciones">
          {postulaciones === null ? <div className="text-muted">Cargando…</div>
            : !postulaciones.length ? <div className="col-12"><div className="table-container text-center text-muted py-4"><i className="fas fa-user-plus fa-2x mb-2 d-block"></i>{estadoPost === 'Pendiente' ? 'No hay postulaciones por revisar. Llegan desde "Trabaja con nosotros" en la página web.' : 'Nada en este filtro.'}</div></div>
              : postulaciones.map(p => (
                <div key={p.id} className="col-md-6 col-xl-4">
                  <div className="table-container h-100 d-flex gap-3">
                    {p.tiene_foto ? <img className="dl-foto grande" src={`/api/delivery/postulaciones/${p.id}/foto`} alt="" /> : <span className="dl-foto grande vacia"><i className="fas fa-user"></i></span>}
                    <div className="small flex-grow-1">
                      <div className="fw-bold fs-6">{p.nombres} {p.apellidos}</div>
                      <div>DNI {p.dni} · <i className="fas fa-phone"></i> {p.celular}</div>
                      <div>{p.vehiculo}{p.placa ? ` · ${p.placa}` : ''}{p.licencia ? ` · Lic. ${p.licencia}` : ''}{p.soat_vigente ? ' · SOAT vigente' : ''}</div>
                      <div className="text-muted">Distritos: {p.distritos}</div>
                      <div className="text-muted">Postuló el {p.creado_en}</div>
                      {p.motivo ? <div className="text-muted">Motivo: {p.motivo}</div> : null}
                      {p.condiciones_aceptadas_en ? (
                        <button type="button" className="btn btn-link btn-sm p-0 text-success" onClick={() => Swal.fire({ title: 'Condiciones que aceptó', html: `<p class="small text-muted mb-2">El ${escaparHTML(p.condiciones_aceptadas_en)}</p><div class="text-start small" style="white-space:pre-line">${escaparHTML(p.condiciones_aceptadas || '')}</div>`, confirmButtonText: 'Cerrar' })}>
                          <i className="fas fa-file-signature me-1"></i>Aceptó las condiciones · Ver
                        </button>
                      ) : <div className="text-muted">Postuló antes de que hubiera condiciones</div>}
                      {p.estado === 'Pendiente' ? (
                        <div className="d-flex gap-2 mt-2">
                          <button type="button" className="btn btn-gym btn-sm fw-bold" onClick={() => aceptar(p)}><i className="fas fa-check me-1"></i>Aceptar</button>
                          <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => rechazar(p)}>Rechazar</button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
        </div>
      </div>

      {/* ---------- Configuración ---------- */}
      <div hidden={pestana !== 'config'}>
        <div className="table-container">
          <h5 className="fw-bold mb-1 text-gf-pink"><i className="fas fa-truck me-2"></i>Envío de la tienda web</h5>
          <p className="text-secondary mb-3">La clienta elige recoger en el gimnasio (gratis) o delivery. Paga en línea o al recibir (efectivo, Yape, Plin o tarjeta). El envío gratis se cuenta con el precio normal: el descuento de socia no se lo quita.</p>
          <div className="row g-3 align-items-end">
            <div className="col-md-3"><div className="form-check form-switch"><input className="form-check-input" type="checkbox" id="deliveryActivo" checked={config.activo} onChange={e => setConfig(c => ({ ...c, activo: e.target.checked }))} /><label className="form-check-label fw-bold" htmlFor="deliveryActivo">Ofrecer delivery</label></div></div>
            <div className="col-md-3"><CampoNumero etiqueta={<span className="small fw-bold">Costo del envío (S/)</span>} id="deliveryCosto" valor={config.costo} alCambiar={v => setConfig(c => ({ ...c, costo: v }))} decimales={2} min={0} max={500} obligatorio clase="" placeholder="Ej.: 10.00" /></div>
            <div className="col-md-3"><CampoNumero etiqueta={<span className="small fw-bold">Gratis desde (S/)</span>} id="deliveryGratis" valor={config.gratis_desde} alCambiar={v => setConfig(c => ({ ...c, gratis_desde: v }))} decimales={2} min={0} clase="" placeholder="Vacío = nunca gratis" /></div>
            <div className="col-md-3"><button className="btn btn-gym fw-bold w-100" type="button" id="btnGuardarDelivery" onClick={guardarConfig}><i className="fas fa-save me-2"></i>Guardar</button></div>
            <div className="col-md-6">
              <label className="form-label small fw-bold" htmlFor="deliveryDistritos">Distritos a los que llega el delivery (uno por renglón)</label>
              <textarea className="form-control" id="deliveryDistritos" rows={6} maxLength={1500} value={config.distritos} onChange={e => setConfig(c => ({ ...c, distritos: e.target.value }))} />
              <div className="form-text">La tienda web solo deja pedir delivery a estos distritos, y los repartidores eligen entre ellos al postular.</div>
            </div>
            <div className="col-md-6">
              <div className="form-label small fw-bold mb-1">Costo del envío por distrito</div>
              <div id="deliveryCostos" style={{ maxHeight: 220, overflowY: 'auto' }}>
                {zona.map(d => (
                  <div key={d} className="d-flex align-items-center gap-2 mb-1">
                    <label className="small flex-grow-1 mb-0" htmlFor={`costo-${d}`}>{d}</label>
                    <div className="input-group input-group-sm" style={{ maxWidth: 150 }}>
                      <span className="input-group-text">S/</span>
                      <input className="form-control" id={`costo-${d}`} data-distrito={d} inputMode="decimal" maxLength={7}
                        placeholder={config.costo ? Number(config.costo).toFixed(2) : 'general'} value={config.costos_distrito[d] ?? ''}
                        onChange={e => { const v = e.target.value.replace(',', '.').replace(/[^\d.]/g, ''); setConfig(c => ({ ...c, costos_distrito: { ...c.costos_distrito, [d]: v } })); }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="form-text">Vacío = el costo general. Si agregas un distrito a la lista, guarda primero para ponerle su costo. El envío gratis vale para todos.</div>
            </div>
            <div className="col-md-6">
              <label className="form-label small fw-bold" htmlFor="deliveryCondiciones">Condiciones para repartidores (un punto por renglón)</label>
              <textarea className="form-control" id="deliveryCondiciones" rows={6} maxLength={4000} value={config.condiciones_repartidor} onChange={e => setConfig(c => ({ ...c, condiciones_repartidor: e.target.value }))} />
              <div className="form-text">Deben aceptarlas al postular en "Trabaja con nosotros". Cada postulación guarda el texto que aceptó. Vacío = las de por defecto.</div>
            </div>
          </div>
        </div>
      </div>

      {/* Ventana: punto de entrega de un pedido */}
      <Modal show={!!mapaPedido} onHide={() => setMapaPedido(null)} size="lg" centered>
        {mapaPedido ? (
          <>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">Pedido #{mapaPedido.id} · {mapaPedido.distrito_envio}</Modal.Title></Modal.Header>
            <Modal.Body>
              <p className="small mb-2">{mapaPedido.direccion_envio}{mapaPedido.referencia_envio ? ` · ${mapaPedido.referencia_envio}` : ''}</p>
              <Mapa alto={380} puntos={[
                { id: 'd', lat: mapaPedido.destino_lat, lng: mapaPedido.destino_lng, tipo: 'destino', texto: mapaPedido.direccion_envio },
                ...(mapaPedido.repartidor_id && enVivo[mapaPedido.repartidor_id] && mapaPedido.etapa === 'En camino'
                  ? [{ id: 'r', lat: enVivo[mapaPedido.repartidor_id].lat, lng: enVivo[mapaPedido.repartidor_id].lng, tipo: 'repartidor', texto: mapaPedido.repartidor }] : [])
              ]} />
            </Modal.Body>
          </>
        ) : null}
      </Modal>

      {/* Ventana: QR del portal del repartidor */}
      <Modal show={!!qr} onHide={cerrarQr} centered>
        {qr ? (
          <>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">Portal del repartidor</Modal.Title></Modal.Header>
            <Modal.Body className="text-center">
              <img src={qr.src} alt="Código QR del portal del repartidor" className="dl-qr" />
              <p className="mt-2 mb-1 small">Que lo escaneen con la cámara del celular y entren con su número y su PIN.</p>
              <p className="small text-muted mb-0 text-break">{qr.url}</p>
              {/^http:\/\/(?!localhost)/.test(qr.url || '') ? <div className="alert alert-warning small mt-2 mb-0">Para enviar su ubicación en vivo, el celular necesita abrir el portal con una dirección segura (https), por ejemplo con el túnel.</div> : null}
            </Modal.Body>
            <Modal.Footer><button type="button" className="btn btn-outline-secondary" onClick={() => window.print()}><i className="fas fa-print me-1"></i>Imprimir</button></Modal.Footer>
          </>
        ) : null}
      </Modal>

      {/* Ventana: editar repartidor */}
      <Modal show={!!editando} onHide={() => setEditando(null)}>
        {editando ? (
          <form onSubmit={guardarRepartidor}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.nombre}</Modal.Title></Modal.Header>
            <Modal.Body>
              {editando.nuevo ? (
                <>
                  <div className="row g-2">
                    <div className="col-6 mb-2"><Campo etiqueta="Nombres" valor={editando.nombres} alCambiar={poner('nombres')} validar="parteNombre" obligatorio clase="" /></div>
                    <div className="col-6 mb-2"><Campo etiqueta="Apellidos" valor={editando.apellidos} alCambiar={poner('apellidos')} validar="parteNombre" obligatorio clase="" /></div>
                  </div>
                  <Campo etiqueta="DNI (los nombres deben coincidir)" valor={editando.dni} alCambiar={poner('dni')} validar="dni" obligatorio clase="mb-3" />
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <span className="d-inline-flex align-items-center justify-content-center rounded-circle overflow-hidden" style={{ width: 56, height: 56, background: '#FDF0F5', color: '#AD5577', flex: 'none' }}>
                      {editando.foto ? <img src={editando.foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <i className="fas fa-user"></i>}
                    </span>
                    <div><label className="form-label mb-1" htmlFor="dl-foto-nuevo">Foto (opcional)</label>
                      <input type="file" id="dl-foto-nuevo" className="form-control form-control-sm" accept="image/png,image/jpeg,image/webp" onChange={elegirFotoNuevo} />
                      <small className="text-muted">La clienta la ve para saber quién llega.</small></div>
                  </div>
                </>
              ) : null}
              <Campo etiqueta="Celular (con este entra a su portal)" tipo="tel" valor={editando.celular} alCambiar={poner('celular')} validar="celular" obligatorio clase="mb-3" />
              <Selector etiqueta="Vehículo" valor={editando.vehiculo} alCambiar={poner('vehiculo')} opciones={VEHICULOS} clase="mb-3" />
              {['Moto', 'Auto'].includes(editando.vehiculo) ? (
                <div className="row">
                  <div className="col-6 mb-3"><Campo etiqueta="Placa" valor={editando.placa} alCambiar={v => poner('placa')(v.toUpperCase())} validar={editando.vehiculo === 'Moto' ? 'placaMoto' : 'placaAuto'} obligatorio placeholder={editando.vehiculo === 'Moto' ? '1234-AB' : 'ABC-123'} clase="" /></div>
                  <div className="col-6 mb-3"><Campo etiqueta="Licencia" valor={editando.licencia} alCambiar={v => poner('licencia')(v.toUpperCase())} validar="licencia" obligatorio placeholder="Q + su DNI" clase="" /></div>
                  <div className="col-12 mb-3 form-check ms-2"><input className="form-check-input" type="checkbox" id="dl-soat" checked={editando.soat_vigente} onChange={e => poner('soat_vigente')(e.target.checked)} /><label className="form-check-label" htmlFor="dl-soat">SOAT vigente</label></div>
                </div>
              ) : null}
              <fieldset className="mb-3">
                <legend className="form-label fs-6 mb-1">Distritos donde reparte</legend>
                {(() => {
                  const marcados = String(editando.distritos || '').split(',').map(x => x.trim()).filter(Boolean);
                  const cambiar = (d, si) => poner('distritos')((si ? [...marcados, d] : marcados.filter(x => x !== d)).join(', '));
                  // También los que tenía de antes y ya no están en la lista, para poder quitarlos
                  return [...zona, ...marcados.filter(m => !zona.includes(m))].map((d, i) => (
                    <div className="form-check form-check-inline" key={d}>
                      <input className="form-check-input" type="checkbox" id={`dl-dist-${i}`} checked={marcados.includes(d)} onChange={e => cambiar(d, e.target.checked)} />
                      <label className={`form-check-label${zona.includes(d) ? '' : ' text-danger text-decoration-line-through'}`} htmlFor={`dl-dist-${i}`}>{d}</label>
                    </div>
                  ));
                })()}
              </fieldset>
              {!editando.nuevo ? <Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activo', 'Inactivo']} clase="mb-2" /> : null}
            </Modal.Body>
            <Modal.Footer><BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} /></Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
