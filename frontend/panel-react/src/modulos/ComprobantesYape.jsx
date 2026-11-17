// =============================================
// GIRL FIT - Comprobantes de Yape por revisar (dentro de Pagos)
// =============================================
// Las socias pagan un pago pendiente con Yape desde la app y suben la captura con el número de operación.
// Recepción revisa en su Yape que el dinero llegó y aprueba (el pago queda Pagado con Yape, entra a la caja de hoy y
// conserva su nota de venta) o rechaza con el motivo (la socia lo ve en la app y puede subir otro).
// Solo se muestra si hay comprobantes esperando. En tiempo real: llega uno nuevo y aparece solo.
import { useCallback, useEffect, useState } from 'react';
import Offcanvas from 'react-bootstrap/Offcanvas';
import { api } from '../nucleo/api';
import { Swal, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';

const soles = (n) => `S/ ${Number(n || 0).toFixed(2)}`;
const imagen = (id) => `/api/pagos/comprobantes-yape/${id}/imagen`;
// Si la captura ya no está en el servidor (por ejemplo, un respaldo restaurado sin la carpeta datos-privados), se
// avisa en vez de mostrar una imagen rota: hay que pedirle a la clienta que la vuelva a subir.
function CapturaYape({ id, alt, style }) {
  const [falla, setFalla] = useState(false);
  if (falla) return <span className="d-inline-flex align-items-center justify-content-center text-center small text-muted rounded-3" style={{ ...(style || { width: '100%', minHeight: 120 }), background: '#EFE9E1', padding: 4, fontSize: 11 }}>Imagen no disponible</span>;
  return <img src={imagen(id)} alt={alt} style={style} onError={() => setFalla(true)} />;
}

// abrirId: id del comprobante a abrir (botón "Revisar" de la lista de Pagos); alAbrir() avisa que ya se abrió
export default function ComprobantesYape({ alCambiar, abrirId, alAbrir }) {
  const [lista, setLista] = useState([]);
  const [viendo, setViendo] = useState(null);
  const [ocupado, setOcupado] = useState(null);

  const cargar = useCallback(async () => {
    try { setLista(await api('/api/pagos/comprobantes-yape')); } catch { setLista([]); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    if (!abrirId) return;
    const c = lista.find(x => x.id === abrirId);
    if (c) { setViendo(c); if (alAbrir) alAbrir(); }
  }, [abrirId, lista, alAbrir]);
  useTiempoReal(['comprobantes', 'cuentas'], cargar);

  async function aprobar(c) {
    const r = await Swal.fire({
      title: 'Aprobar comprobante',
      html: `Revisa en el Yape del gimnasio que llegó <b>${soles(c.monto)}</b> con la operación <b>${escaparHTML(c.operacion)}</b>.<br><br>
             <small class="text-muted">El pago de ${escaparHTML(c.cliente)} quedará cobrado con Yape y entrará a la caja de hoy.</small>`,
      icon: 'question', showCancelButton: true, confirmButtonColor: '#198754', confirmButtonText: 'Sí, llegó el dinero', cancelButtonText: 'Volver'
    });
    if (!r.isConfirmed) return;
    setOcupado(c.id);
    try {
      const d = await api(`/api/pagos/comprobantes-yape/${c.id}/aprobar`, { metodo: 'POST' });
      toast(`Pago cobrado con Yape · ${d.comprobante || ''}`, 'success');
      setViendo(null);
      await cargar();
      if (alCambiar) alCambiar();
    } catch (e) { Swal.fire('No se pudo aprobar', e.message, 'error'); }
    setOcupado(null);
  }

  async function rechazar(c) {
    const r = await Swal.fire({
      title: 'Rechazar comprobante',
      html: `<small class="text-muted">${escaparHTML(c.cliente)} verá el motivo en su app y podrá subir otro.</small>`,
      input: 'text', inputLabel: 'Motivo', inputPlaceholder: 'Ej.: el monto no coincide, no llegó el Yape...',
      inputValidator: (v) => ((!v || v.trim().length < 5) ? 'Escribe el motivo (mínimo 5 caracteres)' : undefined),
      icon: 'warning', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Rechazar', cancelButtonText: 'Volver'
    });
    if (!r.isConfirmed) return;
    setOcupado(c.id);
    try {
      await api(`/api/pagos/comprobantes-yape/${c.id}/rechazar`, { metodo: 'POST', cuerpo: { motivo: r.value.trim() } });
      toast('Comprobante rechazado. La socia verá el motivo.', 'success');
      setViendo(null);
      await cargar();
    } catch (e) { Swal.fire('No se pudo rechazar', e.message, 'error'); }
    setOcupado(null);
  }

  if (!lista.length) return null;
  return (
    <div className="table-container mb-3 p-3" id="comprobantes-yape" style={{ borderLeft: '4px solid #AD5577' }}>
      <h6 className="fw-bold mb-1"><i className="fas fa-mobile-alt me-2" style={{ color: '#AD5577' }}></i>Comprobantes de Yape por revisar ({lista.length})</h6>
      <p className="small text-muted mb-3">Las socias los subieron desde la app. Revisa en el Yape del gimnasio que llegó el dinero antes de aprobar.</p>
      <div className="d-flex flex-column gap-2">
        {lista.map(c => (
          <div key={c.id} className="d-flex flex-wrap align-items-center gap-3 border rounded-3 p-2">
            <button type="button" className="btn p-0 border-0" onClick={() => setViendo(c)} title="Ver la captura">
              <CapturaYape id={c.id} alt={`Captura del Yape de ${c.cliente}`} style={{ width: 54, height: 72, objectFit: 'cover', borderRadius: 8 }} />
            </button>
            <div className="flex-grow-1" style={{ minWidth: 180 }}>
              <div className="fw-bold">{c.cliente}</div>
              <div className="small text-muted">{c.concepto} · {c.comprobante || '#' + c.pago_id}</div>
              <div className="small">Op. <b>{c.operacion}</b> · enviado {c.fecha.slice(8, 10)}/{c.fecha.slice(5, 7)} {c.fecha.slice(11)}</div>
            </div>
            <div className="fw-bold fs-5">{soles(c.monto)}</div>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setViendo(c)}><i className="fas fa-eye me-1"></i>Ver</button>
              <button type="button" className="btn btn-outline-danger btn-sm" disabled={ocupado === c.id} onClick={() => rechazar(c)}><i className="fas fa-times me-1"></i>Rechazar</button>
              <button type="button" className="btn btn-success btn-sm fw-bold" disabled={ocupado === c.id} onClick={() => aprobar(c)}><i className="fas fa-check me-1"></i>Aprobar</button>
            </div>
          </div>
        ))}
      </div>

      {/* Revisar comprobante (prototipo): la captura, los datos del pago y Aprobar / Rechazar */}
      <Offcanvas show={!!viendo} onHide={() => setViendo(null)} placement="end" className="yape-revisar">
        <Offcanvas.Header closeButton><Offcanvas.Title as="h5" className="fw-bold">Revisar comprobante</Offcanvas.Title></Offcanvas.Header>
        {viendo ? (
          <Offcanvas.Body className="d-flex flex-column gap-3">
            <a href={imagen(viendo.id)} target="_blank" rel="noopener noreferrer" className="yape-captura" title="Abrir la captura en grande">
              <CapturaYape key={viendo.id} id={viendo.id} alt={`Captura del Yape de ${viendo.cliente}`} />
            </a>
            <dl className="yape-datos">
              <div><dt>Clienta</dt><dd>{viendo.cliente}</dd></div>
              <div><dt>Monto</dt><dd>{soles(viendo.monto)}</dd></div>
              <div><dt>Concepto</dt><dd>{viendo.concepto}</dd></div>
              <div><dt>N.º de operación</dt><dd>{viendo.operacion}</dd></div>
              <div><dt>Enviado</dt><dd>{viendo.fecha.slice(8, 10)}/{viendo.fecha.slice(5, 7)} {viendo.fecha.slice(11)}</dd></div>
            </dl>
            <div className="yape-aviso"><i className="fas fa-circle-info me-2"></i>Compara el monto y el N.º de operación con el Yape del gimnasio antes de aprobar.</div>
            <div className="d-flex gap-2 mt-auto">
              <button type="button" className="btn btn-outline-danger fw-bold flex-fill" disabled={ocupado === viendo.id} onClick={() => rechazar(viendo)}>Rechazar</button>
              <button type="button" className="btn btn-gym fw-bold flex-fill" disabled={ocupado === viendo.id} onClick={() => aprobar(viendo)}>Aprobar pago</button>
            </div>
          </Offcanvas.Body>
        ) : null}
      </Offcanvas>
    </div>
  );
}
