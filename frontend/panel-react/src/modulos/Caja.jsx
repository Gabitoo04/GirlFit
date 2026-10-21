// =============================================
// GIRL FIT - Cierre de caja diario
// =============================================
// Misma API y mensajes que el módulo antiguo (frontend/panel/js/caja.js).
// Tiempo real: un pago, venta o anulación (áreas 'cuentas' y 'productos') actualiza los montos del día.
import { useCallback, useEffect, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero } from '../componentes/Campos.jsx';
import { Kpi } from '../componentes/Varios.jsx';
import { api, fecha as fechaCorta, soles } from '../nucleo/api';
import { advertencia, confirmar, error, Swal } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';

// Diferencia entre lo contado y lo esperado (con colores)
function TextoDiferencia({ dif }) {
  if (dif === 0) return <span className="text-success">Cuadra exacto</span>;
  return dif > 0 ? <span className="text-primary">Sobran {soles(dif)}</span> : <span className="text-danger">Faltan {soles(-dif)}</span>;
}

// Lo mismo como texto HTML para el aviso de confirmación (solo lleva números)
const htmlDiferencia = (dif) => (dif === 0 ? '<span class="text-success">Cuadra exacto</span>'
  : dif > 0 ? `<span class="text-primary">Sobran ${soles(dif)}</span>` : `<span class="text-danger">Faltan ${soles(-dif)}</span>`);

export default function Caja({ sesion, ir }) {
  const [fecha, setFecha] = useState(hoyTexto());
  const [datos, setDatos] = useState(null); // respuesta de /api/caja (null = cargando)
  const [falla, setFalla] = useState('');
  const [historial, setHistorial] = useState(null);
  const [fallaHistorial, setFallaHistorial] = useState('');
  const [declarado, setDeclarado] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [cerrando, setCerrando] = useState(false);

  const cargarCaja = useCallback(async () => {
    try { setDatos(await api(`/api/caja?fecha=${fecha}`)); setFalla(''); } catch (e) { setFalla(e.message || 'No se pudo cargar la caja'); }
  }, [fecha]);
  const cargarHistorial = useCallback(async () => {
    try { setHistorial(await api('/api/caja/historial?limite=30')); setFallaHistorial(''); } catch (e) { setFallaHistorial(e.message || 'Error'); }
  }, []);

  useEffect(() => { cargarCaja(); }, [cargarCaja]);
  useEffect(() => { cargarHistorial(); }, [cargarHistorial]);
  useTiempoReal(['cuentas', 'productos'], () => { cargarCaja(); cargarHistorial(); });

  const a = datos ? datos.actual : null;
  const esperado = a ? a.esperadoEfectivo : 0;
  const dif = Math.round((Number(declarado) - esperado) * 100) / 100;

  async function cerrarCaja(ev) {
    ev.preventDefault();
    const obs = observaciones.trim();
    if (dif !== 0 && obs.length < 5) {
      advertencia('Falta explicar la diferencia', 'Hay una diferencia en el efectivo: escribe el motivo en observaciones.');
      return;
    }
    const si = await confirmar({
      titulo: `¿Cerrar la caja del ${fechaCorta(fecha)}?`,
      html: `Efectivo esperado: <b>${soles(esperado)}</b><br>Contado: <b>${soles(declarado)}</b><br>${htmlDiferencia(dif)}<br><small class="text-muted">Un cierre no se puede modificar después.</small>`,
      boton: 'Cerrar caja', icono: 'question'
    });
    if (!si) return;
    setCerrando(true);
    try {
      await api('/api/caja/cerrar', { metodo: 'POST', cuerpo: { fecha, declarado_efectivo: declarado, observaciones: obs } });
      Swal.fire('Caja cerrada', `Diferencia: ${dif === 0 ? 'ninguna' : soles(dif)}`, 'success');
      setDeclarado('');
      setObservaciones('');
      cargarCaja();
      cargarHistorial();
    } catch (e) { error('Error', e.message || 'No se pudo cerrar la caja'); }
    setCerrando(false);
  }

  // Al pulsar un día del historial, se muestra esa caja arriba
  const verDia = (f) => {
    setFecha(String(f).slice(0, 10));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const c = datos && datos.cerrado ? datos.cierre : null;

  return (
    <Pagina titulo="Cierre de Caja" icono="fa-cash-register" sesion={sesion} ir={ir}>
      <div className="table-container mb-3">
        <div className="row g-2 align-items-end">
          <div className="col-md-3">
            <label className="form-label small fw-bold" htmlFor="caja_fecha">Día</label>
            <input type="date" className="form-control" id="caja_fecha" value={fecha} max={hoyTexto()} onChange={(e) => e.target.value && setFecha(e.target.value)} />
          </div>
          <div className="col-md-9" id="caja_estado">
            {falla ? <div className="alert alert-danger mb-0">{falla}</div>
              : c ? (
                <div className={`alert ${datos.cambiosPosteriores ? 'alert-warning' : 'alert-success'} mb-0`}>
                  <i className="fas fa-lock me-2"></i><strong>Caja cerrada</strong> por {c.cerradoPor || '?'} el {new Date(c.cerradoEn).toLocaleString('es-PE')} —{' '}
                  Contado {soles(c.declaradoEfectivo)} de {soles(c.esperadoEfectivo)} esperados: <TextoDiferencia dif={c.diferencia} />.
                  {c.observaciones ? <div className="small mt-1">Obs.: {c.observaciones}</div> : null}
                  {datos.cambiosPosteriores ? <div className="fw-bold mt-1"><i className="fas fa-exclamation-triangle me-1"></i>Hubo cambios en los pagos de este día después del cierre (los montos de arriba son los actuales). Revísalo en Auditoría.</div> : null}
                </div>
              ) : datos ? <div className="alert alert-info mb-0"><i className="fas fa-lock-open me-2"></i>La caja de este día está <strong>abierta</strong>. Cuenta el efectivo y ciérrala al final del turno.</div>
                : null}
          </div>
        </div>
      </div>

      <div className="row g-3 mb-3" id="caja_kpis">
        {a ? (
          <>
            <Kpi titulo="Total cobrado" valor={soles(a.totalCobrado)} detalle={`${a.cantidadPagos} pago(s)`} icono="fa-coins" />
            <Kpi titulo="Efectivo esperado" valor={soles(a.esperadoEfectivo)} detalle="lo que debería haber en caja" icono="fa-money-bill-wave" color="#198754" />
            <Kpi titulo="Anulados" valor={a.anulados.length} detalle="no cuentan en la caja" icono="fa-ban" color="#dc3545" />
            <Kpi titulo="Pendientes" valor={soles(a.pendientes.total)} detalle={`${a.pendientes.cantidad} sin cobrar`} icono="fa-clock" color="#ffc107" />
          </>
        ) : null}
      </div>

      <div className="row g-3 mb-3">
        <div className="col-lg-6">
          <div className="table-container h-100">
            <h6 className="fw-bold mb-2"><i className="fas fa-wallet me-2"></i>Esperado por método</h6>
            <table className="table table-sm mb-0">
              <thead><tr><th>Método</th><th className="text-end">Pagos</th><th className="text-end">Total</th></tr></thead>
              <tbody id="caja_por_metodo">
                {a ? (a.porMetodo.length
                  ? a.porMetodo.map(m => <tr key={m.metodo}><td>{m.metodo}</td><td className="text-end">{m.cantidad}</td><td className="text-end fw-bold">{soles(m.total)}</td></tr>)
                  : <tr><td colSpan={3} className="text-muted">Sin cobros este día</td></tr>) : null}
              </tbody>
            </table>
          </div>
        </div>
        <div className="col-lg-6">
          <div className="table-container h-100">
            <h6 className="fw-bold mb-2"><i className="fas fa-user-tie me-2"></i>Cobrado por usuario del staff</h6>
            <table className="table table-sm mb-0">
              <thead><tr><th>Usuario</th><th className="text-end">Pagos</th><th className="text-end">Efectivo</th><th className="text-end">Total</th></tr></thead>
              <tbody id="caja_por_usuario">
                {a ? (a.porUsuario.length
                  ? a.porUsuario.map(u => <tr key={u.usuario}><td>{u.usuario}</td><td className="text-end">{u.cantidad}</td><td className="text-end">{soles(u.efectivo)}</td><td className="text-end fw-bold">{soles(u.total)}</td></tr>)
                  : <tr><td colSpan={4} className="text-muted">Sin cobros este día</td></tr>) : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="table-container mb-3" id="caja_anulados_box" style={{ display: a && a.anulados.length ? '' : 'none' }}>
        <h6 className="fw-bold mb-2"><i className="fas fa-ban me-2 text-danger"></i>Pagos anulados del día <small className="text-muted fw-normal">(no cuentan en la caja)</small></h6>
        <table className="table table-sm mb-0">
          <thead><tr><th>NV</th><th>Método</th><th className="text-end">Monto</th><th>Anuló</th><th>Motivo</th></tr></thead>
          <tbody id="caja_anulados">
            {a ? a.anulados.map(p => (
              <tr key={p.id}><td>{p.comprobante || '#' + p.id}</td><td>{p.metodo_pago}</td><td className="text-end">{soles(p.monto)}</td><td>{p.anulado_por || '-'}</td><td className="small">{p.anulado_motivo || ''}</td></tr>
            )) : null}
          </tbody>
        </table>
      </div>

      <div className="table-container mb-3" id="caja_form_box" style={{ display: datos && !datos.cerrado ? '' : 'none' }}>
        <h6 className="fw-bold mb-3"><i className="fas fa-lock me-2"></i>Cerrar la caja</h6>
        <form id="formCierre" className="row g-3 align-items-end" onSubmit={cerrarCaja}>
          <div className="col-md-3">
            <CampoNumero etiqueta="Efectivo contado en caja (S/)" valor={declarado} alCambiar={setDeclarado} decimales={2} min={0} obligatorio clase="" id="caja_declarado" />
          </div>
          <div className="col-md-3"><div className="small text-muted">Diferencia</div><div className="fs-4 fw-bold" id="caja_diferencia">{declarado === '' ? '—' : <TextoDiferencia dif={dif} />}</div></div>
          <div className="col-md-6">
            <Campo etiqueta="Observaciones (obligatorio si hay diferencia)" valor={observaciones} alCambiar={setObservaciones} maxLength={500} placeholder="Ej.: faltó sencillo, se dio vuelto de más..." clase="" id="caja_observaciones" />
          </div>
          <div className="col-12"><button type="submit" className="btn btn-gym fw-bold" id="btn-cerrar-caja" disabled={cerrando}><i className="fas fa-lock me-2"></i>Cerrar caja del día</button></div>
        </form>
      </div>

      <div className="table-container">
        <h6 className="fw-bold mb-2"><i className="fas fa-history me-2"></i>Últimos cierres</h6>
        <div className="table-responsive">
          <table className="table table-hover table-sm align-middle mb-0">
            <thead className="table-active"><tr><th>Día</th><th className="text-end">Total cobrado</th><th className="text-end">Efectivo esperado</th><th className="text-end">Contado</th><th className="text-end">Diferencia</th><th>Cerró</th><th>Observaciones</th></tr></thead>
            <tbody id="caja_historial">
              {fallaHistorial ? <tr><td colSpan={7} className="text-danger">{fallaHistorial}</td></tr>
                : historial === null ? null
                  : !historial.length ? <tr><td colSpan={7} className="text-center text-muted">Aún no hay cierres registrados</td></tr>
                    : historial.map(h => {
                      const d = Number(h.diferencia);
                      return (
                        <tr key={String(h.fecha)}>
                          <td><a href="#" onClick={(e) => { e.preventDefault(); verDia(h.fecha); }}>{fechaCorta(h.fecha)}</a></td>
                          <td className="text-end">{soles(h.total_cobrado)}</td><td className="text-end">{soles(h.esperado_efectivo)}</td><td className="text-end">{soles(h.declarado_efectivo)}</td>
                          <td className={`text-end fw-bold ${d < 0 ? 'text-danger' : d > 0 ? 'text-primary' : 'text-success'}`}>{d === 0 ? '—' : soles(d)}</td>
                          <td>{h.cerrado_por || '-'}</td><td className="small">{h.observaciones || ''}</td>
                        </tr>
                      );
                    })}
            </tbody>
          </table>
        </div>
      </div>
    </Pagina>
  );
}
