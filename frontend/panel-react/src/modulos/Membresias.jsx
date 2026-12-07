// =============================================
// GIRL FIT - Módulo Membresías (lista, catálogo de planes, congelamiento)
// =============================================
// Pasado a React desde frontend/panel/js/membresias.js. Mismas rutas de la API y mismos mensajes.
//   - Lista paginada con búsqueda en el servidor (usePaginado).
//   - Catálogo de planes (Gestor de Membresías) en ventanas.
//   - Congelar / terminar congelamiento con avisos de SweetAlert.
//   - Perfil Cliente/Usuario: ve su tarjeta VIP en vez de la tabla de administración.
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Buscador, Estado, FilaVacia, FiltrosRapidos, NombrePersona, FilasCargando } from '../componentes/Ui.jsx';
import { ControlesPagina, usePaginado } from '../componentes/Paginado.jsx';
import { api, fecha as fechaCorta } from '../nucleo/api';
import { Swal, confirmar, escaparHTML, toast } from '../nucleo/avisos';
import { errorDe } from '../nucleo/validar';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import BuscadorCliente from '../componentes/BuscadorCliente.jsx';
import { rangoFecha } from '../nucleo/fechas';
import FinOferta, { errorFinOferta, finOfertaACampo, textoFinOferta } from '../componentes/FinOferta.jsx';
import './Membresias.css';

import { marca } from '../nucleo/marca';
const DURACIONES = [
  { valor: '15', texto: '15 Días (Quincena)' }, { valor: '30', texto: '1 Mes' }, { valor: '60', texto: '2 Meses' },
  { valor: '90', texto: '3 Meses' }, { valor: '180', texto: '6 Meses' }, { valor: '365', texto: '1 Año' }
];
const MAX_DIAS_CONGELAR = 30; // tope general en días calendario; cada membresía tiene el suyo (dias_congelamiento)
const PLAN_VACIO = { id: '', nombre: '', precio: '', precio_oferta: '', oferta_hasta: '', meses: '30', dias_congelamiento: '0', estado: 'Activo', beneficios: '', en_web: true, recomendada: false };

// Las fechas de la BD llegan como 'AAAA-MM-DD': no usar new Date(texto) (se toma en UTC y en Perú sale un día antes)
function diasHasta(texto) {
  if (!texto) return 0;
  const [a, m, d] = String(texto).slice(0, 10).split('-').map(Number);
  const [ha, hm, hd] = hoyTexto().split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86400000);
}
const sumarDias = (texto, dias) => {
  const [a, m, d] = texto.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().split('T')[0];
};
const precioDe = (p) => parseFloat(p.precio_vigente ?? p.precio);
// WhatsApp con un mensaje listo (el celular peruano lleva el 51 delante), como en Reportes
function enlaceWhatsApp(telefono, texto) {
  const n = String(telefono || '').replace(/\D/g, '');
  if (!/^9\d{8}$/.test(n)) return null;
  return `https://wa.me/51${n}?text=${encodeURIComponent(texto)}`;
}
const primerNombre = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const telefonoDe = (m) => (m.Cliente ? m.Cliente.telefono : m.cliente_telefono) || '';
const textoDias = (d) => (d <= 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `Vence en ${d} días`);

// Situación de una membresía: vigente, porvencer, vencida, congelada o anulada
function situacionDe(m) {
  const dias = diasHasta(m.fecha_vencimiento);
  const g = m.congelamiento;
  const hoy = hoyTexto();
  if (m.estado === 'Cancelada') return { id: 'anulada', dias };
  if (m.estado === 'Vencida' || dias < 0) return { id: 'vencida', dias };
  if (g && g.desde <= hoy && g.hasta >= hoy) return { id: 'congelada', dias };
  if (dias <= 7) return { id: 'porvencer', dias };
  return { id: 'vigente', dias };
}
const nombreDe = (m) => (m.Cliente ? m.Cliente.nombre : (m.cliente_nombre || 'Desconocido'));
const iniciales = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase() || '?';

export default function Membresias({ sesion, ir, ruta }) {
  const perfil = String(sesion.perfil || '').toLowerCase();
  const esCliente = perfil === 'usuario' || perfil === 'cliente';

  const [filtro, setFiltro] = useState('todas'); // situación (la filtra el servidor): porvencer, vencida, congelada, activas, todas
  const [pestana, setPestana] = useState('socias'); // socias | planes (prototipo de Claude Design)
  const lista = usePaginado('/api/membresias', { extra: { resumen: '1', ...(filtro === 'todas' ? {} : { situacion: filtro }) } });
  const [catalogo, setCatalogo] = useState([]);
  const [plan, setPlan] = useState(null); // plan del formulario abierto (null = cerrado)
  const [editando, setEditando] = useState(null); // membresía del formulario abierto (null = cerrado)
  const [historial, setHistorial] = useState(null); // { nombre, filas } de la clienta elegida (null = cerrado)

  const cargarCatalogo = useCallback(async () => {
    try { setCatalogo(await api('/api/catalogo')); } catch (e) { console.error('Error cargando planes:', e); }
  }, []);
  useEffect(() => { cargarCatalogo(); }, [cargarCatalogo]);
  useEffect(() => { if (lista.error) toast(lista.error, 'error'); }, [lista.error]);

  // Tiempo real: pagos, renovaciones y congelamientos ('cuentas') y cambios del catálogo ('planes')
  useTiempoReal(['cuentas'], () => { lista.recargar(); cargarCatalogo(); });
  useTiempoReal(['planes'], cargarCatalogo);

  const activos = catalogo.filter(p => p.estado !== 'Inactivo');

  // ---------- Membresía (editar) ----------
  const abrirEditar = (m) => setEditando({
    id: m.id, cliente_id: String(m.cliente_id ?? ''), tipo: m.tipo, precio: String(m.precio ?? ''),
    inicio: m.fecha_inicio?.split('T')[0] || '', vencimiento: m.fecha_vencimiento?.split('T')[0] || '',
    estado: m.estado, obs: m.observaciones || '',
    inicial: { id: m.cliente_id, nombre: nombreDe(m), documento: (m.Cliente && m.Cliente.documento) || m.cliente_documento || '' }
  });
  const ponerM = (campo) => (valor) => setEditando(e => ({ ...e, [campo]: valor }));
  // Al cambiar el tipo o la fecha de inicio: precio del plan y vencimiento = inicio + duración
  function actualizarPlan(tipo, inicio) {
    const p = activos.find(x => x.nombre === tipo);
    if (!p) return {};
    const cambios = { precio: (parseFloat(p.precio_vigente ?? p.precio ?? 0) || 0).toFixed(2) };
    if (inicio) cambios.vencimiento = sumarDias(inicio, parseInt(p.duracion_dias || 30, 10));
    return cambios;
  }
  const cambiarTipo = (tipo) => setEditando(e => ({ ...e, tipo, ...actualizarPlan(tipo, e.inicio) }));
  const cambiarInicio = (inicio) => setEditando(e => ({ ...e, inicio, ...actualizarPlan(e.tipo, inicio) }));

  async function guardarMembresia(ev) {
    ev.preventDefault();
    const { id, cliente_id, tipo, precio, inicio, vencimiento, estado, obs } = editando;
    try {
      await api(`/api/membresias/${id}`, { metodo: 'PUT', cuerpo: { cliente_id, tipo, precio, fecha_inicio: inicio, fecha_vencimiento: vencimiento, estado, observaciones: obs } });
      setEditando(null);
      lista.recargar();
      toast('Membresía actualizada correctamente', 'success');
    } catch (e) {
      toast(e.estado ? ((e.datos && e.datos.error) || 'Error al guardar') : 'Error de conexión', 'error');
    }
  }

  // El servidor no borra: la deja como cancelada y queda en el historial
  async function anularMembresia(m) {
    const ok = await confirmar({
      titulo: 'Anular membresía', peligro: true, boton: 'Sí, anular',
      html: `La membresía <b>${escaparHTML(m.tipo)}</b> de <b>${escaparHTML(nombreDe(m))}</b> quedará cancelada y ya no podrá ingresar con ella.`
    });
    if (!ok) return;
    try {
      await api(`/api/membresias/${m.id}`, { metodo: 'DELETE' });
      lista.recargar();
      toast('Membresía anulada', 'success');
    } catch (e) { toast(e.estado ? e.message : 'Error al anular', 'error'); }
  }

  // La lista muestra una fila por clienta (su membresía actual); las anteriores se ven aquí
  async function verHistorial(m) {
    setHistorial({ nombre: nombreDe(m), filas: null });
    try { const filas = await api(`/api/membresias/historial/${m.cliente_id}`); setHistorial(h => (h ? { ...h, filas } : h)); }
    catch (e) { setHistorial(null); toast(e.estado ? e.message : 'Error de conexión', 'error'); }
  }

  // ---------- Catálogo ----------
  const abrirCrearPlan = () => setPlan({ ...PLAN_VACIO });
  const abrirEditarPlan = (p) => {
    // La duración se acerca a la opción más parecida de la lista
    const dias = p.duracion_dias || 30;
    const cercana = DURACIONES.map(o => parseInt(o.valor, 10)).reduce((a, b) => (Math.abs(b - dias) < Math.abs(a - dias) ? b : a));
    setPlan({
      id: p.id, nombre: p.nombre, precio: String(p.precio ?? ''), precio_oferta: String(p.precio_oferta || ''),
      oferta_hasta: finOfertaACampo(p.oferta_hasta), oferta_original: p.oferta_hasta || '', meses: String(cercana), dias_congelamiento: String(p.dias_congelamiento ?? 0), estado: p.estado || 'Activo', beneficios: p.beneficios || '',
      en_web: p.en_web !== false, recomendada: !!p.recomendada
    });
  };
  const volverGestor = () => setPlan(null);
  // Interruptor "A la venta" de cada membresía del catálogo (Activo / Inactivo): se ve y se vende en recepción, la web y la app
  async function cambiarVenta(p) {
    const nuevo = p.estado === 'Inactivo' ? 'Activo' : 'Inactivo';
    setCatalogo(l => l.map(x => (x.id === p.id ? { ...x, estado: nuevo } : x)));
    try {
      await api(`/api/catalogo/${p.id}`, { metodo: 'PUT', cuerpo: { estado: nuevo } });
      toast(nuevo === 'Activo' ? 'Ahora se vende en recepción, la web y la app' : 'Ya no se vende (las socias que la tienen no se ven afectadas)');
    } catch (e) {
      setCatalogo(l => l.map(x => (x.id === p.id ? { ...x, estado: p.estado } : x)));
      toast(e.message || 'No se pudo cambiar', 'error');
    }
  }
  // Interruptor "En la web y la app": apagado = promoción solo para el local (se vende en recepción, no en línea)
  async function cambiarWeb(p) {
    const nuevo = p.en_web === false;
    setCatalogo(l => l.map(x => (x.id === p.id ? { ...x, en_web: nuevo, recomendada: nuevo ? x.recomendada : false } : x)));
    try {
      await api(`/api/catalogo/${p.id}`, { metodo: 'PUT', cuerpo: { en_web: nuevo } });
      toast(nuevo ? 'Ahora se ve y se vende en la web y la app' : 'Solo en el local: ya no se ve en la web ni en la app');
      cargarCatalogo();
    } catch (e) {
      setCatalogo(l => l.map(x => (x.id === p.id ? { ...x, en_web: p.en_web, recomendada: p.recomendada } : x)));
      toast(e.message || 'No se pudo cambiar', 'error');
    }
  }
  const ponerP = (campo) => (valor) => setPlan(p => ({ ...p, [campo]: valor }));

  async function guardarPlan(ev) {
    ev.preventDefault();
    const { id, nombre, precio, precio_oferta, oferta_hasta, meses, dias_congelamiento, beneficios, estado, en_web, recomendada } = plan;
    if (recomendada && !en_web) return Swal.fire('Recomendada', 'La recomendada tiene que verse en la web. Activa "Mostrar en la web y la app" o quita la recomendación.', 'info');
    { const e = errorDe('nombreCosa', nombre, true); if (e) return Swal.fire('Nombre de la membresía', e, 'info'); }
    { const e = errorFinOferta(oferta_hasta, plan.oferta_original); if (e) return Swal.fire('Fin de la oferta', e, 'info'); }
    const cuerpo = {
      nombre, precio, precio_oferta: precio_oferta || null, oferta_hasta: oferta_hasta || null,
      duracion_dias: parseInt(meses, 10) || 30, dias_congelamiento: Math.min(MAX_DIAS_CONGELAR, parseInt(dias_congelamiento, 10) || 0), beneficios, estado,
      en_web: !!en_web, recomendada: !!recomendada
    };
    try {
      await api(id ? `/api/catalogo/${id}` : '/api/catalogo', { metodo: id ? 'PUT' : 'POST', cuerpo });
      volverGestor();
      cargarCatalogo();
      toast('Membresía guardada', 'success');
    } catch (e) { Swal.fire('Atención', 'Error guardando la membresía', 'info'); }
  }

  // membresias?congelar=ID (botón "Congelar" de la ficha de Clientes): abre el congelamiento de esa membresía una vez
  const congelarAtendida = useRef('');
  useEffect(() => {
    const id = new URLSearchParams(String(ruta || '').split('?')[1] || '').get('congelar');
    if (!id || congelarAtendida.current === ruta) return;
    congelarAtendida.current = ruta;
    api(`/api/membresias/${encodeURIComponent(id)}`).then(m => congelar(m)).catch(() => Swal.fire('Atención', 'No se encontró la membresía.', 'warning'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta]);

  // ---------- Congelamiento (máximo 30 días calendario, igual que el servidor) ----------
  async function congelar(m) {
    const cupo = m.congelar || { maximo: MAX_DIAS_CONGELAR, usados: 0, quedan: MAX_DIAS_CONGELAR };
    const tope = Math.min(MAX_DIAS_CONGELAR, cupo.quedan);
    const r = await Swal.fire({
      title: 'Congelar membresía',
      html: `<p class="mb-2"><strong>${escaparHTML(nombreDe(m))}</strong> · ${escaparHTML(m.tipo)}<br><small class="text-muted">Vence el ${fechaCorta(m.fecha_vencimiento)}</small></p>
      <div class="text-start">
        <label class="form-label small fw-bold mb-1">Desde</label>
        <input type="date" id="cong_desde" class="form-control mb-2" value="${hoyTexto()}" min="${hoyTexto()}" max="${escaparHTML(String(m.fecha_vencimiento).slice(0, 10))}">
        <label class="form-label small fw-bold mb-1">Días a congelar <span class="fw-normal text-muted">(le quedan ${tope} de ${cupo.maximo} días calendario)</span></label>
        <input type="text" id="cong_dias" class="form-control mb-2" inputmode="numeric" maxlength="2" autocomplete="off" value="${Math.min(7, tope)}">
        <label class="form-label small fw-bold mb-1">Motivo</label>
        <input type="text" id="cong_motivo" class="form-control" placeholder="Ej.: viaje, lesión...">
        <small class="text-muted d-block mt-2">Durante esos días no podrá ingresar, y el vencimiento se correrá la misma cantidad de días.</small>
      </div>`,
      showCancelButton: true, confirmButtonText: 'Congelar', cancelButtonText: 'Cancelar', focusConfirm: false,
      // Solo dígitos (2 como máximo) y nunca más de 30: si escribe 45, queda en 30
      didOpen: () => {
        const campo = document.getElementById('cong_dias');
        campo.addEventListener('input', () => {
          let v = campo.value.replace(/\D/g, '').slice(0, 2);
          if (v && Number(v) > tope) v = String(tope);
          if (v === '0') v = '';
          campo.value = v;
        });
      },
      preConfirm: () => {
        const datos = {
          desde: document.getElementById('cong_desde').value,
          dias: parseInt(document.getElementById('cong_dias').value, 10),
          motivo: document.getElementById('cong_motivo').value.trim()
        };
        if (!datos.dias || datos.dias < 1) { Swal.showValidationMessage('Indica cuántos días'); return false; }
        if (datos.dias > tope) { Swal.showValidationMessage(`Le quedan ${tope} días`); return false; }
        if (datos.motivo.length < 3) { Swal.showValidationMessage('Indica el motivo'); return false; }
        return datos;
      }
    });
    if (!r.isConfirmed) return;
    try {
      const d = await api(`/api/membresias/${m.id}/congelar`, { metodo: 'POST', cuerpo: r.value });
      Swal.fire('Membresía congelada', `Del ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}. Nuevo vencimiento: <b>${fechaCorta(d.nuevoVencimiento)}</b>`, 'success');
      lista.recargar();
    } catch (e) { Swal.fire('Error', e.message, 'error'); }
  }

  async function terminarCongelamiento(m) {
    const g = m.congelamiento;
    const r = await Swal.fire({
      title: 'Terminar congelamiento',
      html: g ? `Congelada del ${fechaCorta(g.desde)} al ${fechaCorta(g.hasta)}.<br>La clienta podrá ingresar desde hoy y se descontarán los días que no usó.` : '',
      icon: 'question', showCancelButton: true, confirmButtonText: 'Terminar ahora', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    try {
      const d = await api(`/api/membresias/congelamientos/${g.id}/terminar`, { metodo: 'POST' });
      Swal.fire('Listo', `Se devolvieron ${d.diasDevueltos} día(s). Nuevo vencimiento: <b>${fechaCorta(d.nuevoVencimiento)}</b>`, 'success');
      lista.recargar();
    } catch (e) { Swal.fire('Error', e.message, 'error'); }
  }

  // ---------- Pantalla ----------
  const filas = lista.filas;
  const verTarjeta = esCliente && filas.length > 0; // la clienta ve su tarjeta VIP en lugar de la tabla
  const botones = esCliente ? null : (
    <>
      <button type="button" className="btn btn-gym fw-bold" onClick={() => ir('/pagos')}><i className="fas fa-sync-alt me-2"></i>Renovar o vender membresía</button>
    </>
  );
  // Situaciones contadas por el servidor (con la búsqueda escrita)
  const conteo = (lista.datos && lista.datos.conteo) || null;
  const opcionesFiltro = [
    { id: 'todas', texto: 'Todas', n: conteo ? conteo.todas : undefined },
    { id: 'activas', texto: 'Activas', n: conteo ? conteo.activas : undefined },
    { id: 'porvencer', texto: 'Por vencer', n: conteo ? conteo.porvencer : undefined, tipo: 'aviso' },
    { id: 'vencida', texto: 'Vencidas', n: conteo ? conteo.vencida : undefined, tipo: 'error' },
    { id: 'congelada', texto: 'Congeladas', n: conteo ? conteo.congelada : undefined }
  ];
  const filasVisibles = filas;
  const verFiltro = (id) => { setFiltro(id); setPestana('socias'); };

  function tarjeta() {
    const m = filas[0]; // la primera es la más reciente
    const dias = diasHasta(m.fecha_vencimiento);
    return (
      <div id="cliente-view" className="py-4">
        <div className="row justify-content-center">
          <div className="col-md-8 col-lg-5">
            <div className="card shadow-lg border-0" style={{ borderRadius: 18, overflow: 'hidden', background: '#222', color: '#fff' }}>
              <div className="card-header border-0 text-center py-4" style={{ background: 'linear-gradient(135deg, var(--gf-pink), #ff5e9c)' }}>
                <h2 className="fw-bold mt-2 mb-0 text-dark" id="vip-tipo" style={{ textShadow: '2px 2px 4px rgba(0,0,0,0.3)' }}>{m.tipo}</h2>
                <span className="badge bg-white mt-2 fs-6" id="vip-estado">{dias <= 0 || m.estado === 'Vencida' ? 'VENCIDA' : String(m.estado).toUpperCase()}</span>
              </div>
              <div className="card-body p-4 text-center">
                <h4 className="fw-bold mb-4" id="vip-nombre" style={{ color: '#ddd' }}>{nombreDe(m)}</h4>
                <div className="d-flex justify-content-between border-bottom pb-3 mb-4 border text-start">
                  <div><small className="text-muted d-block text-uppercase">Vigencia</small><strong id="vip-fechas" className="fs-5">{`${fechaCorta(m.fecha_inicio)} al ${fechaCorta(m.fecha_vencimiento)}`}</strong></div>
                  <div className="text-end"><small className="text-muted d-block text-uppercase">Días Restantes</small><strong id="vip-dias" className="fs-4" style={{ color: 'var(--gf-yellow)' }}>{dias > 0 ? dias : 0}</strong></div>
                </div>
                <h6 className="fw-bold text-uppercase text-start" style={{ color: 'var(--gf-pink)' }}>Tus Beneficios</h6>
                <ul className="list-unstyled mt-3 mb-4 text-start text-light" id="vip-beneficios">
                  <li className="mb-2"><i className="fas fa-check-circle me-2 text-success"></i> Acceso total a pesas y cardio</li>
                  <li className="mb-2"><i className="fas fa-check-circle me-2 text-success"></i> Uso de duchas y lockers</li>
                  <li className="mb-2"><i className="fas fa-check-circle me-2 text-success"></i> Asesoría básica de rutina</li>
                </ul>
                <a href="/pagos" onClick={(e) => { e.preventDefault(); ir('/pagos'); }} className="btn btn-gym w-100 fw-bold py-3 text-dark shadow"
                  style={{ borderRadius: 12, fontSize: '1.1rem', background: 'var(--gf-pink)', border: 'none' }}>
                  <i className="fas fa-sync-alt me-2"></i> Pagar o Renovar Membresía
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function filaDe(m) {
    const inicio = fechaCorta(m.fecha_inicio);
    const vence = fechaCorta(m.fecha_vencimiento);
    const { id: sit, dias } = situacionDe(m);
    const g = m.congelamiento;
    const estado = {
      vigente: <Estado tipo="ok">Vigente</Estado>,
      porvencer: <Estado tipo="aviso">{textoDias(dias)}</Estado>,
      vencida: <Estado tipo="error">Vencida</Estado>,
      congelada: <Estado tipo="neutro" icono="fa-snowflake">Congelada</Estado>,
      anulada: <Estado tipo="error">Anulada</Estado>
    }[sit];
    const puedeCongelar = m.estado === 'Activa' && dias >= 0 && !g && (!m.congelar || m.congelar.quedan > 0); // según su membresía
    const correo = (m.Cliente ? m.Cliente.correo : m.cliente_correo) || '';
    const mensaje = `Hola ${primerNombre(nombreDe(m))}, te saludamos de ${marca()}. Tu membresía ${sit === 'vencida' ? 'venció' : 'vence'} el ${vence}. ¿Te ayudamos a renovarla para que sigas entrenando?`;
    const wa = (sit === 'porvencer' || sit === 'vencida') ? enlaceWhatsApp(telefonoDe(m), mensaje) : null;
    const tel = telefonoDe(m);
    return (
      <tr key={m.id}>
        <td className="col-nombre">
          <div className="mb-persona">
            <span className="mb-avatar">{iniciales(nombreDe(m))}</span>
            <div className="min-w-0"><NombrePersona nombre={nombreDe(m)} /><div className="small text-muted text-truncate" style={{ maxWidth: 240 }}>{tel || correo}</div></div>
          </div>
        </td>
        <td><span className="fw-bold">{m.tipo}</span><div className="small text-muted monto">S/ {Number(m.precio).toFixed(2)}</div></td>
        <td className="d-none d-xxl-table-cell">{inicio}</td>
        <td>
          <span className={`fw-bold${sit === 'vencida' ? ' text-danger' : sit === 'porvencer' ? ' mb-pronto' : ''}`}>{vence}</span>
          {dias >= 0 && m.estado === 'Activa' ? <div className="small text-muted">{dias === 0 ? 'vence hoy' : `${dias} día${dias === 1 ? '' : 's'} restante${dias === 1 ? '' : 's'}`}</div> : null}
          {sit === 'vencida' && m.estado !== 'Cancelada' && dias < 0 ? <div className="small text-danger">venció hace {-dias} d</div> : null}
          {g ? <div className="small text-info fw-bold"><i className="fas fa-snowflake"></i> {sit === 'congelada' ? 'Congelada' : 'Congelamiento programado'}: {fechaCorta(g.desde)} al {fechaCorta(g.hasta)}</div> : null}
        </td>
        <td>{estado}</td>
        {esCliente ? null : (
          <td className="admin-action-col text-nowrap text-end">
            <AccionesFila
              acciones={[
                { texto: 'WhatsApp', icono: 'fa-comment-dots', clase: 'btn-outline-success', titulo: 'Escribir por WhatsApp (mensaje listo)', oculto: !wa, onClick: () => window.open(wa, '_blank', 'noopener,noreferrer') },
                { texto: 'Renovar', icono: 'fa-sync-alt', clase: 'btn-gym fw-bold', titulo: 'Renovar (cobra y extiende en una sola operación)', onClick: () => ir(`/pagos?renovar=${m.cliente_id}`) }
              ]}
              menu={[
                { texto: 'Cambiar membresía', icono: 'fa-right-left', oculto: m.estado !== 'Activa' || dias < 0 || !!g, onClick: () => ir(`/pagos?cambiar=${m.id}`) },
                { texto: 'Congelar (pausar)', icono: 'fa-snowflake', oculto: !puedeCongelar, onClick: () => congelar(m) },
                { texto: 'Terminar congelamiento', icono: 'fa-play', oculto: !g, onClick: () => terminarCongelamiento(m) },
                { texto: 'Ver historial', icono: 'fa-clock-rotate-left', onClick: () => verHistorial(m) },
                { texto: 'Editar', icono: 'fa-edit', onClick: () => abrirEditar(m) },
                { separador: true, oculto: m.estado === 'Cancelada' },
                { texto: 'Anular membresía', icono: 'fa-ban', peligro: true, oculto: m.estado === 'Cancelada', onClick: () => anularMembresia(m) }
              ]} />
          </td>
        )}
      </tr>
    );
  }

  const opcionesTipo = activos.map(p => ({ valor: p.nombre, texto: `${p.nombre} (S/. ${Number(p.precio_vigente ?? p.precio).toFixed(2)}${p.en_oferta ? ' oferta' : ''})` }));
  if (editando && editando.tipo && !opcionesTipo.some(o => o.valor === editando.tipo)) opcionesTipo.unshift({ valor: editando.tipo, texto: editando.tipo });
  const columnas = esCliente ? 5 : 6;
  const sinResultados = lista.q.trim() || filtro !== 'todas';

  return (
    <Pagina titulo="Gestión de Membresías" icono="fa-id-card" sesion={sesion} ir={ir} acciones={botones}
      ayuda="Mira quién está al día, quién vence pronto y quién ya venció; toca un resumen para ver esas socias. Los precios se cambian en Membresías y precios.">
      {verTarjeta ? tarjeta() : (
        <>
          {/* Resumen (prototipo): toca uno para ver esas socias */}
          {esCliente ? null : (
            <div className="mb-resumen" id="mb-resumen">
              {[['activas', 'Activas', 'ok', 'con membresía al día'], ['porvencer', 'Por vencer', 'aviso', 'en los próximos 7 días'], ['vencida', 'Vencidas', 'error', 'recuérdales renovar'], ['congelada', 'Congeladas', 'info', 'en pausa hoy']].map(([id, titulo, color, nota]) => (
                <button type="button" key={id} className={`mb-resumen-item${filtro === id && pestana === 'socias' ? ' activo' : ''}`} onClick={() => verFiltro(id)}>
                  <span className="mb-resumen-titulo"><span className={`mb-punto ${color}`}></span>{titulo}</span>
                  <b>{conteo ? conteo[id] : '…'}</b>
                  <span className="mb-resumen-nota">{nota}</span>
                </button>
              ))}
            </div>
          )}

          {esCliente ? null : (
            <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
              <div className="mb-pestanas" role="tablist">
                <button type="button" role="tab" aria-selected={pestana === 'socias'} className={pestana === 'socias' ? 'activo' : ''} onClick={() => setPestana('socias')}>Socias y vencimientos</button>
                <button type="button" role="tab" aria-selected={pestana === 'planes'} className={pestana === 'planes' ? 'activo' : ''} onClick={() => setPestana('planes')}>Membresías y precios</button>
              </div>
              {pestana === 'planes' ? <button type="button" className="btn btn-gym fw-bold ms-auto" onClick={abrirCrearPlan}><i className="fas fa-plus me-2"></i>Nueva membresía</button> : null}
            </div>
          )}

          <div hidden={pestana !== 'socias'}>
            <div className="mb-3 d-flex flex-wrap gap-3 align-items-center">
              <Buscador id="buscador-membresias" placeholder="Buscar por nombre, DNI o tipo de membresía" valor={lista.q} alCambiar={lista.buscar} />
              <FiltrosRapidos opciones={opcionesFiltro} valor={filtro} alCambiar={setFiltro} />
            </div>
            <div className="table-container mb-tabla" id="admin-view">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Clienta</th><th>Membresía</th><th className="d-none d-xxl-table-cell">Inicio</th><th>Vence</th><th>Estado</th>
                    {esCliente ? null : <th className="admin-action-col text-end"><span className="visually-hidden">Acciones</span></th>}
                  </tr>
                </thead>
                <tbody id="tabla-membresias">
                  {lista.error && !lista.datos ? <tr><td colSpan={columnas} className="text-center text-danger">{lista.error}</td></tr>
                    : lista.cargando ? <FilasCargando columnas={columnas} />
                      : !filasVisibles.length ? (
                        <FilaVacia columnas={columnas} icono="fa-id-card"
                          texto={sinResultados ? 'No hay socias en este filtro' : 'Aún no hay membresías'}
                          detalle={sinResultados ? 'Prueba con otro nombre o cambia el filtro.' : 'Las membresías aparecen cuando una clienta paga una membresía.'}
                          accion={esCliente ? null : (filtro !== 'todas' ? { texto: 'Ver todas', icono: 'fa-list', onClick: () => setFiltro('todas') } : { texto: 'Renovar o vender membresía', icono: 'fa-sync-alt', onClick: () => ir('/pagos') })} />
                      ) : filasVisibles.map(m => filaDe(m))}
                </tbody>
              </table>
              <div id="paginacion-membresias" className="px-3 pb-2"><ControlesPagina lista={lista} /></div>
            </div>
          </div>

          {/* Membresías y precios: el catálogo que se vende en recepción, la web y la app */}
          {esCliente ? null : (
            <div hidden={pestana !== 'planes'}>
              <div className="mb-catalogo" id="grid-planes">
                {!catalogo.length ? <div className="text-muted">No hay membresías registradas.</div> : (() => {
                  const maximo = Math.max(0, ...catalogo.map(p => p.socias_activas || 0));
                  return catalogo.map(p => {
                    const activa = p.estado !== 'Inactivo';
                    const meses = Math.max(1, Math.round((p.duracion_dias || 30) / 30));
                    return (
                      <article key={p.id} className={`mb-plan-tarjeta${activa ? '' : ' pausada'}`}>
                        <div className="mb-etiquetas">
                          {p.recomendada ? <span className="mb-etiqueta"><i className="fas fa-star me-1"></i>Recomendada en la web</span>
                            : maximo > 0 && p.socias_activas === maximo ? <span className="mb-etiqueta">Más elegida</span> : null}
                          {p.en_web === false ? <span className="mb-etiqueta mb-solo-local"><i className="fas fa-store me-1"></i>Solo en el local</span> : null}
                        </div>
                        <div className="d-flex justify-content-between align-items-start gap-2">
                          <span className="mb-plan-nombre">{p.nombre}</span>
                          <span className="mb-plan-dias">{p.duracion_dias} días</span>
                        </div>
                        <div className="mb-plan-precio">
                          <b>S/ {precioDe(p).toFixed(2)}</b>
                          {p.en_oferta ? <s>S/ {parseFloat(p.precio).toFixed(2)}</s> : null}
                          {meses > 1 ? <span>S/ {(precioDe(p) / meses).toFixed(2)} al mes</span> : null}
                        </div>
                        {p.en_oferta && p.oferta_hasta ? <span className="mb-oferta">Oferta hasta el {textoFinOferta(p.oferta_hasta)}</span>
                          : p.precio_oferta && !p.en_oferta ? <span className="mb-oferta vencida">Oferta vencida</span> : null}
                        <ul className="mb-beneficios">
                          {(p.beneficios || '').split('\n').filter(b => b.trim()).map((b, i) => <li key={i}><i className="fas fa-check-circle"></i>{b}</li>)}
                        </ul>
                        <div className="mb-plan-socias"><i className="fas fa-user-check"></i>{p.socias_activas || 0} socia{p.socias_activas === 1 ? '' : 's'} activa{p.socias_activas === 1 ? '' : 's'}</div>
                        <label className="prod-switch mb-switch" title="Si la pausas, no se vende en recepción, la web ni la app; quienes ya la tienen siguen igual">
                          <input type="checkbox" checked={activa} onChange={() => cambiarVenta(p)} aria-label={`${p.nombre} a la venta`} />
                          <span className="prod-switch-pista"></span>
                          <span>A la venta</span>
                        </label>
                        <label className="prod-switch mb-switch" title="Apágalo para promociones solo del local: se vende en recepción pero no aparece en la web ni en la app">
                          <input type="checkbox" checked={p.en_web !== false} disabled={!activa} onChange={() => cambiarWeb(p)} aria-label={`${p.nombre} en la web y la app`} />
                          <span className="prod-switch-pista"></span>
                          <span>En la web y la app</span>
                        </label>
                        <button type="button" className="btn btn-outline-dark fw-bold w-100" onClick={() => abrirEditarPlan(p)}><i className="fas fa-edit me-2"></i>Editar membresía</button>
                      </article>
                    );
                  });
                })()}
              </div>
            </div>
          )}
        </>
      )}

      {/* Historial de membresías de una clienta (solo lectura) */}
      <Modal show={!!historial} onHide={() => setHistorial(null)} centered size="lg" id="modalHistorialMembresias">
        <Modal.Header closeButton className="border-0">
          <Modal.Title className="fw-bold fs-5">Historial de membresías{historial ? ` · ${historial.nombre}` : ''}</Modal.Title>
        </Modal.Header>
        <Modal.Body className="pt-0">
          <p className="small text-muted">Todas las membresías que compró. En la lista se ve solo la actual; las anteriores se guardan aquí con su precio y sus fechas.</p>
          <div className="table-responsive">
            <table className="table table-sm align-middle mb-0">
              <thead><tr><th>Membresía</th><th>Inicio</th><th>Vence</th><th>Estado</th></tr></thead>
              <tbody id="tabla-historial-membresias">
                {!historial || !historial.filas ? <FilasCargando columnas={4} />
                  : !historial.filas.length ? <tr><td colSpan={4} className="text-center text-muted">No tiene membresías.</td></tr>
                    : historial.filas.map(h => (
                      <tr key={h.id}>
                        <td><span className="fw-bold">{h.tipo}</span>{h.principal ? <span className="badge bg-light text-dark border ms-2">Actual</span> : null}
                          <div className="small text-muted monto">S/ {Number(h.precio).toFixed(2)}</div></td>
                        <td>{fechaCorta(h.fecha_inicio)}</td>
                        <td>{fechaCorta(h.fecha_vencimiento)}</td>
                        <td>{{
                          vigente: <Estado tipo="ok">Vigente</Estado>, porvencer: <Estado tipo="aviso">Por vencer</Estado>,
                          vencida: <Estado tipo="error">Vencida</Estado>, congelada: <Estado tipo="neutro" icono="fa-snowflake">Congelada</Estado>,
                          anulada: <Estado tipo="error">Anulada</Estado>
                        }[h.situacion]}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </Modal.Body>
      </Modal>

      {/* Crear / editar plan del catálogo */}
      <Modal show={!!plan} onHide={() => setPlan(null)} centered id="modalEditarPlan">
        {plan ? (
          <form id="formPlan" onSubmit={guardarPlan}>
            <Modal.Header closeButton className="border-0">
              <Modal.Title className="fw-bold fs-5">{plan.id ? 'Editar membresía' : 'Crear nueva membresía'}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <p className="small text-muted">Los campos con * son obligatorios.</p>
              <Campo id="plan_nombre" etiqueta="Nombre de la membresía *" valor={plan.nombre} alCambiar={ponerP('nombre')} obligatorio placeholder="Ej.: Mensual" clase="mb-3" />
              <CampoNumero id="plan_precio" etiqueta="Precio (S/.) *" valor={plan.precio} alCambiar={ponerP('precio')} decimales={2} min={0} obligatorio placeholder="Ej.: 120.00" clase="mb-3" />
              <Selector id="plan_meses" etiqueta="Duración *" valor={plan.meses} alCambiar={ponerP('meses')} opciones={DURACIONES} required clase="mb-3" />
              <CampoNumero id="plan_congelar" etiqueta="Días de congelación de membresía" valor={plan.dias_congelamiento}
                alCambiar={(v) => ponerP('dias_congelamiento')(v === '' ? '' : String(Math.min(MAX_DIAS_CONGELAR, Number(v))))}
                min={0} max={MAX_DIAS_CONGELAR} maxLength={2} clase="mb-3"
                ayuda={`Máximo hasta ${MAX_DIAS_CONGELAR} días. Pon 0 si esta membresía no se puede congelar.`} />
              <Selector id="plan_estado" etiqueta="Estado de la membresía" valor={plan.estado} alCambiar={ponerP('estado')} clase="mb-3"
                opciones={[{ valor: 'Activo', texto: 'Activo (a la venta)' }, { valor: 'Inactivo', texto: 'Inactivo (oculto)' }]} />
              <div className="mb-3">
                <div className="form-check form-switch mb-2">
                  <input className="form-check-input" type="checkbox" role="switch" id="plan_en_web" checked={!!plan.en_web}
                    onChange={(e) => setPlan(p => ({ ...p, en_web: e.target.checked, recomendada: e.target.checked ? p.recomendada : false }))} />
                  <label className="form-check-label" htmlFor="plan_en_web">Mostrar en la web y la app</label>
                  <div className="small text-muted">Apágalo para promociones solo del local: se vende en recepción, pero no en línea.</div>
                </div>
                <div className="form-check form-switch">
                  <input className="form-check-input" type="checkbox" role="switch" id="plan_recomendada" checked={!!plan.recomendada} disabled={!plan.en_web}
                    onChange={(e) => ponerP('recomendada')(e.target.checked)} />
                  <label className="form-check-label" htmlFor="plan_recomendada">Recomendada en la web</label>
                  <div className="small text-muted">Se destaca con la etiqueta RECOMENDADA. Solo una a la vez: si marcas esta, se quita de la otra. Sin ninguna, la web destaca la más elegida.</div>
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="plan_beneficios">Beneficios (uno por línea)</label>
                <textarea id="plan_beneficios" className="form-control" rows={3} value={plan.beneficios} placeholder={'Ej.:\nAcceso total a pesas y cardio\nUso de duchas y lockers'} onChange={(e) => ponerP('beneficios')(e.target.value)}></textarea>
              </div>
              <details className="mb-2" ref={(el) => { if (el && !el.dataset.listo) { el.dataset.listo = '1'; el.open = !!(plan.precio_oferta || plan.oferta_hasta); } }}>
                <summary className="fw-semibold mb-2">Oferta (opcional)</summary>
                <div className="row">
                  <div className="col-12"><CampoNumero id="plan_precio_oferta" etiqueta="Precio de oferta (S/.)" valor={plan.precio_oferta} alCambiar={ponerP('precio_oferta')} decimales={2} min={0} placeholder="Sin oferta" clase="mb-3" /></div>
                  <div className="col-12"><FinOferta id="plan_oferta_hasta" valor={plan.oferta_hasta} alCambiar={ponerP('oferta_hasta')} original={plan.oferta_original} /></div>
                </div>
              </details>
            </Modal.Body>
            <Modal.Footer className="border-0">
              <button type="button" className="btn btn-secondary" onClick={volverGestor}>Cancelar</button>
              <button type="submit" className="btn btn-gym fw-bold">Guardar membresía</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Editar membresía */}
      <Modal show={!!editando} onHide={() => setEditando(null)} centered id="modalMembresia">
        {editando ? (
          <form id="formMembresia" onSubmit={guardarMembresia}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">Editar Membresía</Modal.Title></Modal.Header>
            <Modal.Body>
              <BuscadorCliente id="membresia_usuario" etiqueta="Cliente" valor={editando.cliente_id} alCambiar={(v) => ponerM('cliente_id')(v)} inicial={editando.inicial} />
              <Selector id="membresia_tipo" etiqueta="Tipo de Membresía" valor={editando.tipo} alCambiar={cambiarTipo} opciones={opcionesTipo} required clase="mb-3" />
              <div className="row">
                <div className="col-md-6"><CampoNumero id="membresia_precio" etiqueta="Precio (S/.)" valor={editando.precio} alCambiar={ponerM('precio')} decimales={2} min={0} obligatorio clase="mb-3" /></div>
                <div className="col-md-6"><Selector id="membresia_estado" etiqueta="Estado" valor={editando.estado} alCambiar={ponerM('estado')} opciones={['Activa', 'Vencida', 'Cancelada']} required clase="mb-3" /></div>
              </div>
              <div className="row">
                <div className="col-md-6"><Campo id="membresia_inicio" etiqueta="Fecha Inicio" tipo="date" {...rangoFecha('hastaUnAnio')} valor={editando.inicio} alCambiar={cambiarInicio} obligatorio clase="mb-3" /></div>
                <div className="col-md-6"><Campo id="membresia_vencimiento" etiqueta="Fecha Vencimiento" tipo="date" {...rangoFecha('vencimiento')} valor={editando.vencimiento} alCambiar={ponerM('vencimiento')} obligatorio clase="mb-3" /></div>
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="membresia_obs">Observaciones</label>
                <textarea id="membresia_obs" className="form-control" rows={2} value={editando.obs} onChange={(e) => ponerM('obs')(e.target.value)}></textarea>
              </div>
            </Modal.Body>
            <Modal.Footer>
              <BotonesGuardar alCancelar={() => setEditando(null)} />
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
