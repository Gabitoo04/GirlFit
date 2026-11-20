// =============================================
// GIRL FIT - Delivery → Rendiciones
// =============================================
// Lo que cobró cada repartidor al entregar (Yape/Plin, tarjeta y efectivo) y el efectivo que todavía debe entregar en
// recepción. "Recibir rendición": se cuenta el efectivo y queda registrado (si no cuadra, se explica la diferencia);
// ese efectivo se suma a la caja de hoy. Abajo, el historial por día y repartidor y las rendiciones recibidas.
// Tiempo real: áreas 'delivery' y 'caja' (un pedido entregado o una rendición nueva actualiza todo).
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import { CampoNumero, Campo } from '../componentes/Campos.jsx';
import { Estado, FilaVacia, FilasCargando, NombrePersona } from '../componentes/Ui.jsx';
import { api, fecha as fechaCorta, soles } from '../nucleo/api';
import { Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { rangoFecha } from '../nucleo/fechas';
import './Caja.css'; // mismos colores del resultado (cuadra / sobra / falta)

const mensaje = (e) => (e.estado ? e.message : 'Error de conexión');
const hace14 = () => { const d = new Date(); d.setDate(d.getDate() - 13); return hoyTexto(d); };

// Tabla de pedidos (pendientes, de un día o de una rendición) con lo cobrado en cada medio
function TablaPedidos({ pedidos, verFoto }) {
  if (!pedidos) return <div className="gf-hueso" style={{ height: 120, borderRadius: 12 }}></div>;
  if (!pedidos.length) return <p className="text-muted small mb-0">Sin pedidos.</p>;
  return (
    <div className="table-responsive">
      <table className="table table-sm align-middle mb-0">
        <thead><tr><th>Pedido</th><th>Entregado</th><th className="text-end">Yape/Plin</th><th className="text-end">Tarjeta</th><th className="text-end">Efectivo</th><th></th></tr></thead>
        <tbody>
          {pedidos.map(p => (
            <tr key={p.id}>
              <td><div className="fw-semibold">#{p.id} · <NombrePersona nombre={p.cliente} /></div><div className="small text-muted">{p.distrito}{!p.metodo_pago ? ' · pagado en línea' : ''}</div></td>
              <td className="small">{String(p.entregado_en || '').slice(11, 16)}</td>
              <td className="text-end">{p.yape_plin ? soles(p.yape_plin) : '—'}</td>
              <td className="text-end">{p.tarjeta ? soles(p.tarjeta) : '—'}</td>
              <td className="text-end fw-bold">{p.efectivo ? soles(p.efectivo) : '—'}</td>
              <td className="text-end">{p.tiene_foto ? <button type="button" className="btn btn-link btn-sm p-0" onClick={() => verFoto(p)}><i className="fas fa-camera me-1"></i>Foto</button> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DeliveryRendiciones({ repartidores }) {
  const [pendientes, setPendientes] = useState(null);
  const [falla, setFalla] = useState('');
  const [desde, setDesde] = useState(hace14());
  const [hasta, setHasta] = useState(hoyTexto());
  const [repartidor, setRepartidor] = useState('');
  const [historial, setHistorial] = useState(null);
  const [fallaHist, setFallaHist] = useState('');
  const [rindiendo, setRindiendo] = useState(null); // { repartidor, resumen, pedidos }
  const [recibido, setRecibido] = useState('');
  const [obs, setObs] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [detalle, setDetalle] = useState(null); // { titulo, pedidos }
  const [foto, setFoto] = useState(null); // pedido

  const cargarPendientes = useCallback(async () => {
    try { setPendientes(await api('/api/delivery/rendiciones/pendientes')); setFalla(''); } catch (e) { setFalla(mensaje(e)); }
  }, []);
  const cargarHistorial = useCallback(async () => {
    try {
      const q = new URLSearchParams({ desde, hasta, ...(repartidor ? { repartidor_id: repartidor } : {}) });
      setHistorial(await api(`/api/delivery/rendiciones/historial?${q}`)); setFallaHist('');
    } catch (e) { setFallaHist(mensaje(e)); }
  }, [desde, hasta, repartidor]);
  useEffect(() => { cargarPendientes(); }, [cargarPendientes]);
  useEffect(() => { cargarHistorial(); }, [cargarHistorial]);
  useTiempoReal(['delivery', 'caja', 'pedidos'], () => { cargarPendientes(); cargarHistorial(); });

  async function abrirRendir(p) {
    setRecibido(''); setObs('');
    setRindiendo({ repartidor: { id: p.repartidor_id, nombre: p.repartidor }, resumen: p, pedidos: null });
    try { setRindiendo(await api(`/api/delivery/rendiciones/pendientes/${p.repartidor_id}`)); }
    catch (e) { setRindiendo(null); Swal.fire('Atención', mensaje(e), 'warning'); }
  }
  const debe = rindiendo ? Number(rindiendo.resumen.efectivo) : 0;
  const dif = recibido === '' ? null : Math.round((Number(recibido) - debe) * 100) / 100;

  async function recibir(ev) {
    ev.preventDefault();
    if (recibido === '') { Swal.fire('Falta el conteo', 'Escribe cuánto efectivo te entregó (0 si no trae efectivo).', 'warning'); return; }
    if (dif !== 0 && obs.trim().length < 5) { Swal.fire('Falta explicar la diferencia', 'El efectivo no cuadra: escribe el motivo.', 'warning'); return; }
    setGuardando(true);
    try {
      const r = await api(`/api/delivery/rendiciones/${rindiendo.repartidor.id}/recibir`, { metodo: 'POST', cuerpo: { efectivo_recibido: recibido, observaciones: obs } });
      setRindiendo(null);
      toast(`Rendición recibida: ${soles(r.recibido)} en efectivo se suma a la caja de hoy`);
      cargarPendientes(); cargarHistorial();
    } catch (e) { Swal.fire('Atención', mensaje(e), 'warning'); }
    setGuardando(false);
  }

  async function verDia(d) {
    setDetalle({ titulo: `${d.repartidor} · ${fechaCorta(d.dia)}`, pedidos: null });
    try { const r = await api(`/api/delivery/rendiciones/dia?repartidor_id=${d.repartidor_id}&fecha=${d.dia}`); setDetalle({ titulo: `${d.repartidor} · ${fechaCorta(d.dia)}`, pedidos: r.pedidos }); }
    catch (e) { setDetalle(null); Swal.fire('Atención', mensaje(e), 'warning'); }
  }
  async function verRendicion(x) {
    const titulo = `Rendición de ${x.repartidor} · ${fechaCorta(x.fecha)} ${x.hora}`;
    setDetalle({ titulo, pedidos: null });
    try { const r = await api(`/api/delivery/rendiciones/${x.id}`); setDetalle({ titulo, pedidos: r.pedidos }); }
    catch (e) { setDetalle(null); Swal.fire('Atención', mensaje(e), 'warning'); }
  }

  const totalDebe = (pendientes || []).reduce((t, p) => t + Number(p.efectivo), 0);
  const conDeuda = (pendientes || []).filter(p => p.pedidos > 0);
  const dias = historial ? historial.dias : [];
  const suma = (k) => dias.reduce((t, d) => t + Number(d[k] || 0), 0);

  return (
    <>
      {/* Por rendir */}
      <div className="dl-resumen" id="rn-resumen">
        <div><i className="fas fa-hand-holding-usd"></i><span>Efectivo por rendir</span><b>{soles(totalDebe)}</b></div>
        <div><i className="fas fa-motorcycle"></i><span>Repartidores con cobros</span><b>{conDeuda.length}</b></div>
      </div>
      <div className="table-container mb-3">
        <h6 className="fw-bold mb-2"><i className="fas fa-wallet me-2 text-gf-pink"></i>Por rendir ahora</h6>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Repartidor</th><th className="text-end">Pedidos</th><th className="text-end">Yape/Plin</th><th className="text-end">Tarjeta</th><th className="text-end">Debe (efectivo)</th><th className="text-end">Acción</th></tr></thead>
            <tbody id="rn-pendientes">
              {falla ? <tr><td colSpan={6} className="text-danger">{falla}</td></tr>
                : pendientes === null ? <FilasCargando columnas={6} />
                  : !conDeuda.length ? <FilaVacia columnas={6} icono="fa-check-circle" texto="Nadie tiene cobros por rendir" detalle="Cuando un repartidor cobre al entregar, aparecerá aquí lo que debe entregar." />
                    : conDeuda.map(p => (
                      <tr key={p.repartidor_id} data-repartidor={p.repartidor_id}>
                        <td><div className="fw-bold"><NombrePersona nombre={p.repartidor} /></div><div className="small text-muted">desde {fechaCorta(p.desde)}</div></td>
                        <td className="text-end">{p.pedidos}</td>
                        <td className="text-end">{soles(p.yape_plin)}</td>
                        <td className="text-end">{soles(p.tarjeta)}</td>
                        <td className="text-end"><span className="monto">{soles(p.efectivo)}</span></td>
                        <td className="text-end"><button type="button" className="btn btn-gym btn-sm fw-bold" onClick={() => abrirRendir(p)}><i className="fas fa-hand-holding-usd me-1"></i>Recibir rendición</button></td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
        <small className="text-muted d-block mt-2">Yape/Plin y tarjeta ya llegan a la cuenta del gimnasio: solo el efectivo se entrega en recepción, el mismo día y antes de cerrar la caja (la caja no se cierra con rendiciones pendientes).</small>
      </div>

      {/* Historial por día */}
      <div className="table-container mb-3">
        <div className="d-flex flex-wrap align-items-end gap-2 mb-2">
          <h6 className="fw-bold mb-0 flex-grow-1"><i className="fas fa-calendar-day me-2"></i>Por día</h6>
          <label className="small">Desde<input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" value={desde} max={hasta} onChange={e => e.target.value && setDesde(e.target.value)} /></label>
          <label className="small">Hasta<input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" value={hasta} max={hoyTexto()} onChange={e => e.target.value && setHasta(e.target.value)} /></label>
          <label className="small">Repartidor
            <select className="form-select form-select-sm" value={repartidor} onChange={e => setRepartidor(e.target.value)}>
              <option value="">Todos</option>
              {(repartidores || []).map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
            </select>
          </label>
        </div>
        <div className="table-responsive">
          <table className="table table-hover table-sm align-middle mb-0">
            <thead className="table-active"><tr><th>Día</th><th>Repartidor</th><th className="text-end">Entregados</th><th className="text-end">Yape/Plin</th><th className="text-end">Tarjeta</th><th className="text-end">Efectivo</th><th>Rendición</th></tr></thead>
            <tbody id="rn-dias">
              {fallaHist ? <tr><td colSpan={7} className="text-danger">{fallaHist}</td></tr>
                : historial === null ? <FilasCargando columnas={7} />
                  : !dias.length ? <FilaVacia columnas={7} icono="fa-calendar" texto="Sin entregas en estas fechas" />
                    : dias.map(d => (
                      <tr key={`${d.dia}-${d.repartidor_id}`} className="caja-fila" onClick={() => verDia(d)} title="Ver los pedidos de este día">
                        <td className="fw-semibold">{fechaCorta(d.dia)}</td>
                        <td><NombrePersona nombre={d.repartidor} /></td>
                        <td className="text-end">{d.entregados}</td>
                        <td className="text-end">{soles(d.yape_plin)}</td>
                        <td className="text-end">{soles(d.tarjeta)}</td>
                        <td className="text-end fw-bold">{soles(d.efectivo)}</td>
                        <td>{d.debe > 0 ? <Estado tipo="aviso" icono="fa-clock">Debe {soles(d.debe)}</Estado> : d.efectivo > 0 ? <Estado tipo="ok" icono="fa-check">Rendido</Estado> : <span className="small text-muted">Sin efectivo</span>}</td>
                      </tr>
                    ))}
            </tbody>
            {dias.length > 1 ? (
              <tfoot><tr className="fw-bold"><td colSpan={2}>Total</td><td className="text-end">{suma('entregados')}</td><td className="text-end">{soles(suma('yape_plin'))}</td><td className="text-end">{soles(suma('tarjeta'))}</td><td className="text-end">{soles(suma('efectivo'))}</td><td>{suma('debe') > 0 ? `Debe ${soles(suma('debe'))}` : ''}</td></tr></tfoot>
            ) : null}
          </table>
        </div>
      </div>

      {/* Rendiciones recibidas */}
      <div className="table-container">
        <h6 className="fw-bold mb-2"><i className="fas fa-receipt me-2"></i>Rendiciones recibidas</h6>
        <div className="table-responsive">
          <table className="table table-hover table-sm align-middle mb-0">
            <thead className="table-active"><tr><th>Fecha</th><th>Repartidor</th><th className="text-end">Pedidos</th><th className="text-end">Debía</th><th className="text-end">Entregó</th><th>Resultado</th><th>Recibió</th></tr></thead>
            <tbody id="rn-rendiciones">
              {historial === null ? null
                : !historial.rendiciones.length ? <FilaVacia columnas={7} icono="fa-receipt" texto="Aún no hay rendiciones en estas fechas" />
                  : historial.rendiciones.map(x => (
                    <tr key={x.id} className="caja-fila" onClick={() => verRendicion(x)} title="Ver los pedidos de esta rendición">
                      <td className="fw-semibold">{fechaCorta(x.fecha)} <span className="small text-muted">{x.hora}</span></td>
                      <td><NombrePersona nombre={x.repartidor} /></td>
                      <td className="text-end">{x.pedidos}</td>
                      <td className="text-end">{soles(x.efectivo_esperado)}</td>
                      <td className="text-end fw-bold">{soles(x.efectivo_recibido)}</td>
                      <td>{x.diferencia === 0 ? <span className="caja-etiqueta cuadra">Cuadra</span>
                        : <span className={`caja-etiqueta ${x.diferencia > 0 ? 'sobra' : 'falta'}`} title={x.observaciones || ''}>{x.diferencia > 0 ? 'Sobran' : 'Faltan'} {soles(Math.abs(x.diferencia))}</span>}
                        {x.observaciones ? <div className="small text-muted">{x.observaciones}</div> : null}</td>
                      <td className="small">{x.recibido_por || '-'}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recibir rendición */}
      <Modal show={!!rindiendo} onHide={() => !guardando && setRindiendo(null)} centered size="lg">
        <form onSubmit={recibir}>
          <Modal.Header closeButton><Modal.Title as="h5">Recibir rendición · {rindiendo ? rindiendo.repartidor.nombre : ''}</Modal.Title></Modal.Header>
          <Modal.Body>
            {rindiendo ? (
              <>
                <div className="dl-resumen mb-3">
                  <div><i className="fas fa-mobile-alt"></i><span>Yape/Plin</span><b>{soles(rindiendo.resumen.yape_plin)}</b></div>
                  <div><i className="fas fa-credit-card"></i><span>Tarjeta</span><b>{soles(rindiendo.resumen.tarjeta)}</b></div>
                  <div><i className="fas fa-money-bill-wave"></i><span>Debe en efectivo</span><b>{soles(rindiendo.resumen.efectivo)}</b></div>
                </div>
                <TablaPedidos pedidos={rindiendo.pedidos} verFoto={setFoto} />
                <div className="row g-3 mt-1">
                  <div className="col-md-5"><CampoNumero etiqueta="Efectivo que te entregó (S/)" valor={recibido} alCambiar={setRecibido} decimales={2} min={0} clase="" id="rn-recibido" placeholder={debe.toFixed(2)} /></div>
                  <div className="col-md-7">
                    <div className={`caja-resultado ${dif === null ? 'vacio' : dif === 0 ? 'cuadra' : dif > 0 ? 'sobra' : 'falta'}`} id="rn-diferencia" style={{ minHeight: 0 }}>
                      {dif === null ? <span>Cuenta el efectivo para ver si cuadra</span> : dif === 0 ? <span>Cuadra exacto</span> : <span>{dif > 0 ? 'Sobran' : 'Faltan'} {soles(Math.abs(dif))}</span>}
                    </div>
                  </div>
                  <div className="col-12"><Campo etiqueta={dif ? 'Motivo de la diferencia (obligatorio)' : 'Observaciones (opcional)'} valor={obs} alCambiar={setObs} maxLength={500} id="rn-obs" placeholder="Ej.: dio vuelto de más en el pedido #120" /></div>
                </div>
              </>
            ) : null}
          </Modal.Body>
          <Modal.Footer>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setRindiendo(null)} disabled={guardando}>Cancelar</button>
            <button type="submit" className="btn btn-gym fw-bold" id="rn-confirmar" disabled={guardando || !rindiendo || !rindiendo.pedidos}><i className="fas fa-check me-2"></i>{guardando ? 'Guardando…' : 'Recibir rendición'}</button>
          </Modal.Footer>
        </form>
      </Modal>

      {/* Pedidos de un día o de una rendición */}
      <Modal show={!!detalle} onHide={() => setDetalle(null)} centered size="lg">
        <Modal.Header closeButton><Modal.Title as="h5">{detalle ? detalle.titulo : ''}</Modal.Title></Modal.Header>
        <Modal.Body>{detalle ? <TablaPedidos pedidos={detalle.pedidos} verFoto={setFoto} /> : null}</Modal.Body>
      </Modal>

      <FotoEntrega pedido={foto} alCerrar={() => setFoto(null)} />
    </>
  );
}

// Foto que tomó el repartidor al entregar
export function FotoEntrega({ pedido, alCerrar }) {
  return (
    <Modal show={!!pedido} onHide={alCerrar} centered>
      <Modal.Header closeButton><Modal.Title as="h5">Entrega del pedido #{pedido ? pedido.id : ''}</Modal.Title></Modal.Header>
      <Modal.Body className="text-center">
        {pedido ? <img src={`/api/delivery/pedidos/${pedido.id}/foto-entrega`} alt={`Foto de la entrega del pedido ${pedido.id}`} className="img-fluid rounded" style={{ maxHeight: '70vh' }} /> : null}
      </Modal.Body>
    </Modal>
  );
}
