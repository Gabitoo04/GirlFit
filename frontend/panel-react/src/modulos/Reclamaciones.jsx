// =============================================
// GIRL FIT - Libro de Reclamaciones (hojas que llegan desde la página web)
// =============================================
// Misma API y mensajes que el módulo antiguo (frontend/panel/js/reclamaciones.js).
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, Estado, FilaVacia } from '../componentes/Ui.jsx';
import { api, fecha as fechaPe } from '../nucleo/api';
import { advertencia, confirmar, toast } from '../nucleo/avisos';

// Una fila "dato: valor" del detalle (no se muestra si el dato está vacío)
function Fila({ k, v }) {
  if (v === null || v === undefined || v === '') return null;
  return <tr><th className="text-muted fw-normal" style={{ width: '35%' }}>{k}</th><td>{String(v)}</td></tr>;
}

// Días que faltan para la fecha límite (fecha "AAAA-MM-DD" o con hora); negativo = ya venció
function diasRestantes(limite) {
  const [a, m, d] = String(limite).slice(0, 10).split('-').map(Number);
  const hoy = new Date();
  const h = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((new Date(a, m - 1, d) - h) / 86400000);
}
function Plazo({ r }) {
  if (r.estado === 'Respondido') return <span className="text-muted small">Respondido el {new Date(r.respondido_en).toLocaleDateString('es-PE')}</span>;
  const n = diasRestantes(r.fecha_limite);
  const vencido = r.vencida || n < 0;
  const tipo = vencido ? 'error' : n <= 3 ? 'aviso' : 'ok';
  const texto = vencido ? 'Vencido' : n === 0 ? 'Vence hoy' : `Vence en ${n} ${n === 1 ? 'día' : 'días'}`;
  return <div><Estado tipo={tipo}>{texto}</Estado><div className="small text-muted mt-1">{fechaPe(r.fecha_limite)}</div></div>;
}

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

  return (
    <Pagina titulo="Libro de Reclamaciones" icono="fa-book" sesion={sesion} ir={ir}
      ayuda="Reclamos y quejas que llegan desde la página web; la respuesta le llega a la clienta por correo.">
      <div className="table-container mb-3 d-flex flex-wrap gap-3 align-items-center justify-content-between">
        <details className="small text-muted">
          <summary className="fw-semibold">¿En cuánto tiempo hay que responder?</summary>
          <p className="mt-2 mb-0">Por ley se responden en un plazo máximo de <strong>15 días hábiles</strong>. Las hojas registradas en el Libro de Reclamaciones virtual de la página web aparecen aquí.</p>
        </details>
        <div className="d-flex gap-2" id="resumen-reclamos">
          {reclamos ? <Estado tipo="aviso">{pendientes.length} pendiente(s)</Estado> : null}
          {reclamos && vencidas.length ? <Estado tipo="error">{vencidas.length} fuera de plazo</Estado> : null}
        </div>
      </div>
      <div className="table-container">
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Hoja</th><th className="d-none d-md-table-cell">Fecha</th><th className="d-none d-md-table-cell">Tipo</th><th>Consumidora</th><th className="d-none d-lg-table-cell">Detalle</th><th>Responder hasta</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-reclamos">
              {falla ? <tr><td colSpan={8} className="text-center text-danger py-4">{falla}</td></tr>
                : reclamos === null ? <tr><td colSpan={8} className="text-center py-4">Cargando...</td></tr>
                  : !reclamos.length ? <FilaVacia columnas={8} icono="fa-book" texto="Aún no hay hojas de reclamación" detalle="Cuando una clienta llene el libro en la página web, aparecerá aquí." />
                    : reclamos.map(x => (
                      <tr key={x.id}>
                        <td><strong>{x.codigo}</strong></td>
                        <td className="small d-none d-md-table-cell">{new Date(x.creado_en).toLocaleDateString('es-PE')}</td>
                        <td className="d-none d-md-table-cell"><Estado tipo="neutro">{x.tipo}</Estado></td>
                        <td>{x.nombre}{x.cliente_id ? <> <Estado tipo="ok">Socia</Estado></> : null}<div className="small text-muted">{x.correo}</div></td>
                        <td className="small d-none d-lg-table-cell" style={{ maxWidth: 280 }}>{x.detalle.length > 90 ? x.detalle.slice(0, 90) + '…' : x.detalle}</td>
                        <td><Plazo r={x} /></td>
                        <td><Estado tipo={x.estado === 'Respondido' ? 'ok' : 'aviso'}>{x.estado}</Estado></td>
                        <td className="text-end"><AccionesFila acciones={[x.estado === 'Pendiente'
                          ? { texto: 'Responder', icono: 'fa-reply', clase: 'btn-gym fw-bold', onClick: () => abrir(x) }
                          : { texto: 'Ver', icono: 'fa-eye', clase: 'btn-outline-secondary', onClick: () => abrir(x) }]} /></td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal show={!!r} onHide={() => setAbierto(null)} centered size="lg" scrollable>
        {r ? (
          <form onSubmit={responder}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{r.tipo} · Hoja {r.codigo}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div id="detalleReclamo">
                <table className="table table-sm mb-0">
                  <tbody>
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
                  </tbody>
                </table>
              </div>
              {pendiente ? (
                <div id="bloqueRespuesta">
                  <label className="form-label fw-bold mt-3" htmlFor="reclamo_respuesta">Respuesta (observaciones y acciones adoptadas)</label>
                  <textarea className="form-control" id="reclamo_respuesta" rows={5} maxLength={3000} required value={respuesta}
                    onChange={(e) => setRespuesta(e.target.value)} placeholder="Explica qué se hizo para solucionar el caso..."></textarea>
                  <small className="text-muted">Se enviará al correo de la consumidora y no se podrá modificar.</small>
                </div>
              ) : null}
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setAbierto(null)}>Cerrar</button>
              {pendiente ? <button type="submit" className="btn btn-gym fw-bold" id="btnResponder" disabled={enviando}>Enviar respuesta</button> : null}
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
