// =============================================
// GIRL FIT - Libro de Reclamaciones (hojas que llegan desde la página web)
// =============================================
// Diseño del prototipo ("Control" → Reclamos): va en la sección "Auditoría y reclamos". Hojas en tarjetas con su
// plazo; al abrir una se ve el detalle y se responde en un panel lateral. Misma API y mensajes de siempre.
import { useCallback, useEffect, useState } from 'react';
import Offcanvas from 'react-bootstrap/Offcanvas';
import Pagina from '../componentes/Pagina.jsx';
import { Estado, nombrePropio } from '../componentes/Ui.jsx';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Reclamaciones.css';
import { api, fecha as fechaPe } from '../nucleo/api';
import { advertencia, confirmar, toast } from '../nucleo/avisos';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';

// Una fila "dato: valor" del detalle (no se muestra si el dato está vacío)
function Fila({ k, v }) {
  if (v === null || v === undefined || v === '') return null;
  return <div className="rec-campo"><span>{k}</span><b>{String(v)}</b></div>;
}

// Días que faltan para la fecha límite (fecha "AAAA-MM-DD" o con hora); negativo = ya venció
function diasRestantes(limite) {
  const [a, m, d] = String(limite).slice(0, 10).split('-').map(Number);
  const hoy = new Date();
  const h = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((new Date(a, m - 1, d) - h) / 86400000);
}
// Plazo de respuesta: [texto, tipo de color, ícono]
function plazo(r) {
  if (r.estado === 'Respondido') return [`Respondido el ${new Date(r.respondido_en).toLocaleDateString('es-PE')}`, 'ok', 'fa-check-circle'];
  const n = diasRestantes(r.fecha_limite);
  if (r.vencida || n < 0) return ['Fuera de plazo', 'error', 'fa-exclamation-circle'];
  return [n === 0 ? 'Vence hoy' : `Vence en ${n} ${n === 1 ? 'día' : 'días'}`, n <= 3 ? 'aviso' : 'neutro', 'fa-clock'];
}
const corto = (t, n) => (String(t || '').length > n ? String(t).slice(0, n) + '…' : String(t || ''));

export default function Reclamaciones({ sesion, ir }) {
  const [reclamos, setReclamos] = useState(null); // null = cargando
  const [falla, setFalla] = useState('');
  const [abierto, setAbierto] = useState(null); // hoja que se ve en la ventana
  const [respuesta, setRespuesta] = useState('');
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    try { setReclamos(await api('/api/reclamaciones')); setFalla(''); } catch (e) { setFalla(e.message || 'No se pudieron cargar las hojas'); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['reclamaciones'], cargar);
  const [filtro, setFiltro] = useState('todas'); // todas | pendientes | respondidas

  const pendientes = (reclamos || []).filter(r => r.estado === 'Pendiente');
  const vencidas = pendientes.filter(r => r.vencida);

  const abrir = (r) => { setRespuesta(''); setAbierto(r); };

  async function responder(ev) {
    ev.preventDefault();
    const si = await confirmar({ titulo: 'Enviar respuesta', texto: 'Se enviará al correo de la consumidora y no se podrá modificar.', boton: 'Enviar', icono: 'question' });
    if (!si) return;
    setEnviando(true);
    try {
      await api(`/api/reclamaciones/${abierto.id}/respuesta`, { metodo: 'PUT', cuerpo: { respuesta } });
      setAbierto(null);
      toast('Respuesta enviada');
      cargar();
    } catch (e) { advertencia('No se pudo enviar', e.message || 'Intenta de nuevo'); }
    setEnviando(false);
  }

  const r = abierto;
  const pendiente = !!r && r.estado === 'Pendiente';

  const respondidas = (reclamos || []).filter(x => x.estado === 'Respondido');
  // Primero las pendientes (la más urgente arriba), luego las respondidas
  const ordenadas = [...(reclamos || [])].sort((x, y) => (x.estado === 'Pendiente' ? 0 : 1) - (y.estado === 'Pendiente' ? 0 : 1)
    || (x.estado === 'Pendiente' ? String(x.fecha_limite).localeCompare(String(y.fecha_limite)) : String(y.creado_en).localeCompare(String(x.creado_en))));
  const visibles = ordenadas.filter(x => filtro === 'todas' || (filtro === 'pendientes' ? x.estado === 'Pendiente' : x.estado === 'Respondido'));
  const pagReclamos = usePaginaLocal(reclamos ? visibles : null, 12);
  const FILTROS = [['todas', 'Todas', (reclamos || []).length], ['pendientes', 'Pendientes', pendientes.length], ['respondidas', 'Respondidas', respondidas.length]];

  return (
    <Pagina titulo="Libro de Reclamaciones" icono="fa-book" sesion={sesion} ir={ir}>
      <div className="rec-aviso mb-3">
        <i className="fas fa-book-open"></i>
        <span>Libro de Reclamaciones virtual: lo llenan desde la página web. Hay que responder dentro del plazo; la respuesta se envía al correo de la consumidora y no se podrá modificar.</span>
      </div>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3" id="resumen-reclamos">
        {FILTROS.map(([id, texto, n]) => (
          <button key={id} type="button" className={`rec-chip${filtro === id ? ' activo' : ''}`} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>
            {texto}<span className={`rec-n${id === 'pendientes' && n ? ' aviso' : ''}`}>{n}</span>
          </button>
        ))}
        <span className="visually-hidden">{pendientes.length} pendiente(s)</span>
        {vencidas.length ? <Estado tipo="error">{vencidas.length} fuera de plazo</Estado> : null}
      </div>

      <div className="rec-grilla" id="tabla-reclamos">
        {falla ? <div className="text-danger py-3">{falla}</div>
          : reclamos === null ? [0, 1, 2].map(i => <span key={i} className="gf-hueso" style={{ height: 170, borderRadius: 20 }}></span>)
            : !visibles.length ? <div className="rec-vacio"><i className="fas fa-book"></i>{reclamos.length ? 'No hay hojas con ese filtro.' : 'Aún no hay hojas de reclamación. Cuando una clienta llene el libro en la página web, aparecerá aquí.'}</div>
              : pagReclamos.filas.map(x => {
                const [plazoTexto, plazoTipo, plazoIcono] = plazo(x);
                return (
                  <button type="button" key={x.id} className="rec-tarjeta" onClick={() => abrir(x)}>
                    <div className="d-flex align-items-center gap-2">
                      <span className="rec-codigo">{x.codigo}</span>
                      <span className="rec-tipo">{x.tipo}</span>
                      <span className="flex-grow-1"></span>
                      <Estado tipo={x.estado === 'Respondido' ? 'ok' : 'aviso'}>{x.estado}</Estado>
                    </div>
                    <span className="rec-asunto">{corto(`${x.bien_tipo || ''}${x.bien_descripcion ? ': ' + x.bien_descripcion : ''}`, 70) || x.tipo}</span>
                    <span className="rec-resumen">{corto(x.detalle, 140)}</span>
                    <div className="rec-pie">
                      <span className="flex-grow-1 fw-bold">{nombrePropio(x.nombre)} {x.cliente_id ? <span className="text-muted fw-semibold">· Socia</span> : null}</span>
                      <span className={`rec-plazo ${plazoTipo}`}><i className={`fas ${plazoIcono}`}></i>{plazoTexto}</span>
                    </div>
                  </button>
                );
              })}
      </div>
      <ControlesPagina lista={pagReclamos} />

      <Offcanvas show={!!r} onHide={() => setAbierto(null)} placement="end" className="rec-panel">
        {r ? (
          <form onSubmit={responder} className="d-flex flex-column h-100">
            <Offcanvas.Header closeButton>
              <div>
                <Offcanvas.Title as="h5" className="fw-bold mb-0">{r.tipo} · Hoja {r.codigo}</Offcanvas.Title>
                <span className="small text-muted">{plazo(r)[0]}</span>
              </div>
            </Offcanvas.Header>
            <Offcanvas.Body className="d-flex flex-column gap-3">
              <div id="detalleReclamo" className="d-flex flex-column gap-2">
                <Fila k="Fecha" v={new Date(r.creado_en).toLocaleString('es-PE')} />
                <Fila k="Consumidora" v={r.nombre + (r.cliente_id ? ' (socia registrada)' : '')} />
                <Fila k="Documento" v={`${r.documento_tipo} ${r.documento}`} />
                <Fila k="Domicilio" v={r.domicilio} /><Fila k="Celular" v={r.telefono} /><Fila k="Correo" v={r.correo} />
                {r.menor ? <Fila k="Padre/madre/tutor" v={r.apoderado} /> : null}
                <Fila k="Bien contratado" v={`${r.bien_tipo}: ${r.bien_descripcion}`} />
                <Fila k="Monto reclamado" v={r.monto !== null ? `S/ ${Number(r.monto).toFixed(2)}` : ''} />
                <Fila k="Detalle" v={r.detalle} /><Fila k="Pedido" v={r.pedido} />
                <Fila k="Responder hasta" v={fechaPe(r.fecha_limite)} />
                {r.estado === 'Respondido' ? <><Fila k="Respuesta" v={r.respuesta} /><Fila k="Respondido por" v={r.respondido_por} /></> : null}
              </div>
              {pendiente ? (
                <div id="bloqueRespuesta">
                  <label className="form-label fw-bold" htmlFor="reclamo_respuesta">Respuesta (observaciones y acciones adoptadas)</label>
                  <textarea className="form-control" id="reclamo_respuesta" rows={6} maxLength={3000} required value={respuesta}
                    onChange={(e) => setRespuesta(e.target.value)} placeholder="Explica qué se hizo para solucionar el caso..."></textarea>
                  <small className="text-muted">Se enviará al correo de la consumidora y no se podrá modificar.</small>
                </div>
              ) : null}
            </Offcanvas.Body>
            <div className="rec-panel-pie">
              <button type="button" className="btn btn-secondary" onClick={() => setAbierto(null)}>Cerrar</button>
              {pendiente ? <button type="submit" className="btn btn-gym fw-bold" id="btnResponder" disabled={enviando}>Enviar respuesta</button> : null}
            </div>
          </form>
        ) : null}
      </Offcanvas>
    </Pagina>
  );
}
