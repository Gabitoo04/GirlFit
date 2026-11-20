// =============================================
// GIRL FIT - Caja → Gastos del local
// =============================================
// Luz, agua, alquiler, internet, sueldos, mantenimiento, pago a repartidores... de cualquier fecha (hasta hoy) y
// pagados con efectivo de la caja, Yape/Plin, transferencia o tarjeta. Solo los de "Efectivo de caja" (de hoy) se
// restan del cierre del día. Foto del recibo opcional. Lista por mes con el total por tipo.
// Tiempo real: área 'caja'.
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import { CampoNumero, Campo } from '../componentes/Campos.jsx';
import { AccionesFila, Estado, FilaVacia, FilasCargando } from '../componentes/Ui.jsx';
import { api, fecha as fechaCorta, soles } from '../nucleo/api';
import { error, pedirMotivo, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { rangoFecha } from '../nucleo/fechas';

export const CATEGORIAS_GASTO = ['Luz', 'Agua', 'Alquiler', 'Internet y teléfono', 'Sueldos', 'Mantenimiento', 'Pago a repartidor',
  'Compra', 'Pago a proveedor', 'Retiro del dueño', 'Devolución a clienta', 'Otro'];
const MEDIOS = ['Efectivo de caja', 'Yape/Plin', 'Transferencia', 'Tarjeta'];
const mesActual = () => hoyTexto().slice(0, 7);
const nombreMes = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString('es-PE', { month: 'long', year: 'numeric' });
const vacio = () => ({ monto: '', categoria: 'Luz', medio: 'Transferencia', fecha: hoyTexto(), motivo: '', foto: null });

export default function CajaGastos({ cajaHoyCerrada }) {
  const [mes, setMes] = useState(mesActual());
  const [categoria, setCategoria] = useState('');
  const [datos, setDatos] = useState(null);
  const [falla, setFalla] = useState('');
  const [nuevo, setNuevo] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [foto, setFoto] = useState(null); // gasto con foto abierta

  const cargar = useCallback(async () => {
    try {
      const q = new URLSearchParams({ mes, ...(categoria ? { categoria } : {}) });
      setDatos(await api(`/api/caja/gastos?${q}`)); setFalla('');
    } catch (e) { setFalla(e.message || 'No se pudo cargar'); }
  }, [mes, categoria]);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['caja'], cargar);

  const poner = (k) => (v) => setNuevo(n => ({ ...n, [k]: v }));
  const efectivo = nuevo && nuevo.medio === 'Efectivo de caja';

  async function guardar(ev) {
    ev.preventDefault();
    if (!(Number(nuevo.monto) > 0)) { Swal.fire('Falta el monto', 'Escribe cuánto se pagó.', 'warning'); return; }
    if (nuevo.motivo.trim().length < 4) { Swal.fire('Falta el detalle', 'Escribe en pocas palabras qué se pagó (ej.: recibo de luz de octubre).', 'warning'); return; }
    setGuardando(true);
    try {
      const { foto: archivo, ...cuerpo } = nuevo;
      if (efectivo) cuerpo.fecha = hoyTexto();
      const r = await api('/api/caja/egresos', { metodo: 'POST', cuerpo });
      if (archivo) {
        const resp = await fetch(`/api/caja/egresos/${r.id}/foto`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': archivo.type || 'application/octet-stream' }, body: archivo });
        if (!resp.ok) { const d = await resp.json().catch(() => ({})); toast(`Gasto guardado, pero la foto no: ${d.error || 'inténtalo otra vez'}`, 'warning'); }
      }
      setNuevo(null);
      toast(efectivo ? 'Gasto guardado: se resta del efectivo de la caja de hoy' : 'Gasto guardado');
      if (r.fecha.slice(0, 7) !== mes) setMes(r.fecha.slice(0, 7)); else cargar();
    } catch (e) { error('No se pudo guardar', e.message); }
    setGuardando(false);
  }

  async function anular(g) {
    const motivo = await pedirMotivo({ titulo: 'Anular gasto', texto: `${soles(g.monto)} · ${g.categoria}: ${g.motivo}`, boton: 'Anular', minimo: 4 });
    if (!motivo) return;
    try { await api(`/api/caja/egresos/${g.id}/anular`, { metodo: 'POST', cuerpo: { motivo } }); toast('Gasto anulado'); cargar(); }
    catch (e) { error('No se pudo anular', e.message); }
  }

  const lista = datos ? datos.gastos : null;
  return (
    <>
      <div className="d-flex flex-wrap align-items-end gap-2 mb-3">
        <label className="small">Mes<input type="month" className="form-control" id="gastos_mes" value={mes} max={mesActual()} onChange={e => e.target.value && setMes(e.target.value)} /></label>
        <label className="small">Tipo
          <select className="form-select" id="gastos_categoria" value={categoria} onChange={e => setCategoria(e.target.value)}>
            <option value="">Todos</option>
            {CATEGORIAS_GASTO.map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-gym fw-bold ms-auto" id="gastos_nuevo" onClick={() => setNuevo(vacio())}><i className="fas fa-plus-circle me-2"></i>Registrar gasto</button>
      </div>

      <div className="row g-3 mb-3">
        <div className="col-md-4">
          <div className="table-container h-100">
            <div className="small text-muted">Gastos de {nombreMes(mes)}</div>
            <div className="fs-3 fw-bold" id="gastos_total">{datos ? soles(datos.total) : '…'}</div>
            {datos && datos.porMedio.length ? <div className="small text-muted">{datos.porMedio.map(m => `${m.nombre}: ${soles(m.total)}`).join(' · ')}</div> : null}
          </div>
        </div>
        <div className="col-md-8">
          <div className="table-container h-100">
            <div className="small fw-bold mb-2">Por tipo</div>
            {!datos ? null : !datos.porCategoria.length ? <span className="small text-muted">Sin gastos este mes.</span> : (
              <ul className="list-unstyled mb-0">
                {datos.porCategoria.map(c => (
                  <li key={c.nombre} className="caja-metodo">
                    <div className="d-flex justify-content-between"><span>{c.nombre}</span><strong>{soles(c.total)}</strong></div>
                    <div className="caja-barra"><div style={{ width: `${datos.total ? Math.round(c.total * 100 / datos.total) : 0}%` }}></div></div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="table-container">
        <div className="table-responsive">
          <table className="table table-hover table-sm align-middle mb-0">
            <thead className="table-active"><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th>Cómo se pagó</th><th>Registró</th><th className="text-end">Monto</th><th></th></tr></thead>
            <tbody id="gastos_lista">
              {falla ? <tr><td colSpan={7} className="text-danger">{falla}</td></tr>
                : lista === null ? <FilasCargando columnas={7} />
                  : !lista.length ? <FilaVacia columnas={7} icono="fa-file-invoice-dollar" texto="Sin gastos en este mes" detalle="Anota aquí la luz, el agua, el alquiler, los sueldos y cualquier otro pago del local." />
                    : lista.map(g => (
                      <tr key={g.id} className={g.estado === 'Anulado' ? 'text-muted' : ''}>
                        <td className="fw-semibold">{fechaCorta(g.fecha)}</td>
                        <td>{g.categoria}</td>
                        <td className="small">{g.motivo}{g.estado === 'Anulado' ? <div><Estado tipo="neutro">Anulado</Estado> <span className="small">{g.anulado_motivo} ({g.anulado_por})</span></div> : null}</td>
                        <td className="small">{g.medio}</td>
                        <td className="small">{g.registrado_por || '-'}</td>
                        <td className={`text-end fw-bold ${g.estado === 'Anulado' ? 'monto-anulado' : 'monto-egreso'}`}>− {soles(g.monto)}</td>
                        <td className="text-end">
                          <AccionesFila
                            acciones={g.tiene_foto ? [{ texto: 'Recibo', icono: 'fa-image', clase: 'btn-outline-secondary', onClick: () => setFoto(g) }] : []}
                            menu={g.anulable ? [{ texto: 'Anular gasto', icono: 'fa-ban', peligro: true, onClick: () => anular(g) }] : []} />
                        </td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
        <small className="text-muted d-block mt-2">Solo lo pagado con <b>efectivo de la caja</b> se resta del cierre de hoy. Lo pagado por Yape/Plin, transferencia o tarjeta sale de la cuenta y no toca la caja.</small>
      </div>

      <Modal show={!!nuevo} onHide={() => !guardando && setNuevo(null)} centered>
        <form onSubmit={guardar}>
          <Modal.Header closeButton><Modal.Title as="h5">Registrar gasto</Modal.Title></Modal.Header>
          {nuevo ? (
            <Modal.Body>
              <label className="form-label small fw-bold mb-1" htmlFor="gasto_categoria">Tipo de gasto</label>
              <select id="gasto_categoria" className="form-select mb-2" value={nuevo.categoria} onChange={e => poner('categoria')(e.target.value)}>
                {CATEGORIAS_GASTO.map(c => <option key={c}>{c}</option>)}
              </select>
              <CampoNumero etiqueta="Monto (S/)" valor={nuevo.monto} alCambiar={poner('monto')} decimales={2} min={0} id="gasto_monto" placeholder="Ej.: 180.00" />
              <label className="form-label small fw-bold mb-1" htmlFor="gasto_medio">¿Cómo se pagó?</label>
              <select id="gasto_medio" className="form-select mb-2" value={nuevo.medio} onChange={e => poner('medio')(e.target.value)}>
                {MEDIOS.map(m => <option key={m} disabled={m === 'Efectivo de caja' && cajaHoyCerrada}>{m}{m === 'Efectivo de caja' && cajaHoyCerrada ? ' (la caja de hoy ya se cerró)' : ''}</option>)}
              </select>
              {efectivo ? <p className="small text-muted mb-2"><i className="fas fa-info-circle me-1"></i>Sale del efectivo de la caja de hoy: se resta del cierre.</p> : (
                <>
                  <label className="form-label small fw-bold mb-1" htmlFor="gasto_fecha">Fecha del pago</label>
                  <input type="date" {...rangoFecha('filtro')} id="gasto_fecha" className="form-control mb-2" value={nuevo.fecha} max={hoyTexto()} onChange={e => poner('fecha')(e.target.value)} />
                </>
              )}
              <Campo etiqueta="Detalle" valor={nuevo.motivo} alCambiar={poner('motivo')} maxLength={200} id="gasto_motivo" placeholder="Ej.: recibo de luz de octubre (Ensa)" />
              <label className="form-label small fw-bold mb-1" htmlFor="gasto_foto">Foto del recibo (opcional)</label>
              <input type="file" id="gasto_foto" className="form-control" accept="image/*" onChange={e => poner('foto')(e.target.files[0] || null)} />
            </Modal.Body>
          ) : null}
          <Modal.Footer>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setNuevo(null)} disabled={guardando}>Cancelar</button>
            <button type="submit" className="btn btn-gym fw-bold" id="gasto_guardar" disabled={guardando}><i className="fas fa-check me-2"></i>{guardando ? 'Guardando…' : 'Guardar gasto'}</button>
          </Modal.Footer>
        </form>
      </Modal>

      <Modal show={!!foto} onHide={() => setFoto(null)} centered>
        <Modal.Header closeButton><Modal.Title as="h5">Recibo · {foto ? `${foto.categoria} ${soles(foto.monto)}` : ''}</Modal.Title></Modal.Header>
        <Modal.Body className="text-center">{foto ? <img src={`/api/caja/egresos/${foto.id}/foto`} alt="Foto del recibo" className="img-fluid rounded" style={{ maxHeight: '70vh' }} /> : null}</Modal.Body>
      </Modal>
    </>
  );
}
