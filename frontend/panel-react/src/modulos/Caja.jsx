// =============================================
// GIRL FIT - Cierre de caja diario
// =============================================
// Pantalla guiada en 3 pasos: 1) revisar lo cobrado, 2) contar el efectivo (con un contador de billetes y
// monedas o escribiendo el total), 3) cerrar. La diferencia se ve grande y con color.
// Misma API que el módulo antiguo (/api/caja, /api/caja/historial, /api/caja/cerrar).
// Tiempo real: un pago, venta o anulación (áreas 'cuentas' y 'productos') actualiza los montos del día.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero } from '../componentes/Campos.jsx';
import { Kpi } from '../componentes/Varios.jsx';
import { api, fecha as fechaCorta, soles } from '../nucleo/api';
import { advertencia, confirmar, error, Swal } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import './Caja.css';

// Billetes y monedas del Perú (en céntimos para no perder decimales)
const BILLETES = [20000, 10000, 5000, 2000, 1000];
const MONEDAS = [500, 200, 100, 50, 20, 10];
const nombreDenominacion = (c) => (c >= 100 ? `S/ ${c / 100}` : `S/ ${(c / 100).toFixed(2)}`);
const ICONO_METODO = { Efectivo: 'fa-money-bill-wave', Yape: 'fa-mobile-alt', Plin: 'fa-mobile-alt', Tarjeta: 'fa-credit-card', Transferencia: 'fa-university' };
const ayer = () => { const d = new Date(); d.setDate(d.getDate() - 1); return hoyTexto(d); };

// Resultado del conteo: cuadra (verde), sobra (ámbar) o falta (rojo)
function estadoDiferencia(dif) {
  if (dif === 0) return { clase: 'cuadra', icono: 'fa-check-circle', texto: 'Cuadra exacto' };
  return dif > 0
    ? { clase: 'sobra', icono: 'fa-arrow-circle-up', texto: `Sobran ${soles(dif)}` }
    : { clase: 'falta', icono: 'fa-exclamation-circle', texto: `Faltan ${soles(-dif)}` };
}
const htmlDiferencia = (dif) => {
  const e = estadoDiferencia(dif);
  const color = { cuadra: 'text-success', sobra: 'text-warning', falta: 'text-danger' }[e.clase];
  return `<span class="${color} fw-bold">${e.texto}</span>`; // solo números: sin datos de la base
};

// Paso 2: contador de billetes y monedas (escribe cuántos hay de cada uno y suma solo)
function Contador({ cantidades, alCambiar }) {
  const fila = (c) => (
    <div key={c} className="caja-denominacion">
      <span className={`caja-billete ${c >= 1000 ? 'billete' : 'moneda'}`}>{nombreDenominacion(c)}</span>
      <span className="text-muted">×</span>
      <input type="text" inputMode="numeric" className="form-control form-control-sm" aria-label={`Cantidad de ${nombreDenominacion(c)}`}
        value={cantidades[c] || ''} placeholder="0"
        onChange={(e) => alCambiar({ ...cantidades, [c]: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
      <span className="caja-subtotal">{soles((Number(cantidades[c]) || 0) * c / 100)}</span>
    </div>
  );
  return (
    <div className="row g-3">
      <div className="col-sm-6"><div className="small fw-bold text-muted mb-1">Billetes</div>{BILLETES.map(fila)}</div>
      <div className="col-sm-6"><div className="small fw-bold text-muted mb-1">Monedas</div>{MONEDAS.map(fila)}</div>
    </div>
  );
}

export default function Caja({ sesion, ir }) {
  const [fecha, setFecha] = useState(hoyTexto());
  const [datos, setDatos] = useState(null); // respuesta de /api/caja (null = cargando)
  const [falla, setFalla] = useState('');
  const [historial, setHistorial] = useState(null);
  const [fallaHistorial, setFallaHistorial] = useState('');
  const [modo, setModo] = useState('contar'); // contar (billetes y monedas) | total (escribir el total)
  const [cantidades, setCantidades] = useState({});
  const [escrito, setEscrito] = useState('');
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
  const contado = useMemo(() => Object.entries(cantidades).reduce((t, [c, n]) => t + Number(c) * (Number(n) || 0), 0) / 100, [cantidades]);
  const declarado = modo === 'contar' ? (Object.values(cantidades).some(n => n) ? contado.toFixed(2) : '') : escrito;
  const dif = Math.round((Number(declarado) - esperado) * 100) / 100;
  const hayConteo = declarado !== '';
  const resultado = hayConteo ? estadoDiferencia(dif) : null;

  function limpiar() { setCantidades({}); setEscrito(''); setObservaciones(''); }
  function cambiarFecha(f) { if (f) { setFecha(f); limpiar(); } }

  async function cerrarCaja(ev) {
    ev.preventDefault();
    if (!hayConteo) { advertencia('Falta el conteo', 'Cuenta el efectivo de la caja (paso 2) antes de cerrarla.'); return; }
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
      limpiar();
      cargarCaja();
      cargarHistorial();
    } catch (e) { error('Error', e.message || 'No se pudo cerrar la caja'); }
    setCerrando(false);
  }

  const verDia = (f) => { cambiarFecha(String(f).slice(0, 10)); document.querySelector('.panel-modulo')?.scrollTo({ top: 0, behavior: 'smooth' }); };
  const c = datos && datos.cerrado ? datos.cierre : null;
  const totalMetodos = a ? a.porMetodo.reduce((t, m) => t + Number(m.total), 0) : 0;

  return (
    <Pagina titulo="Cierre de Caja" icono="fa-cash-register" sesion={sesion} ir={ir}>
      {/* Día y estado */}
      <div className="table-container mb-3">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <div className="btn-group" role="group" aria-label="Día">
            <button type="button" className={`btn btn-outline-secondary${fecha === hoyTexto() ? ' active' : ''}`} onClick={() => cambiarFecha(hoyTexto())}>Hoy</button>
            <button type="button" className={`btn btn-outline-secondary${fecha === ayer() ? ' active' : ''}`} onClick={() => cambiarFecha(ayer())}>Ayer</button>
          </div>
          <input type="date" className="form-control" id="caja_fecha" aria-label="Otro día" style={{ width: 'auto' }} value={fecha} max={hoyTexto()} onChange={(e) => cambiarFecha(e.target.value)} />
          <div id="caja_estado" className="ms-auto">
            {falla ? <span className="caja-estado falta"><i className="fas fa-times-circle me-1"></i>{falla}</span>
              : c ? <span className="caja-estado cerrada"><i className="fas fa-lock me-1"></i>Caja cerrada</span>
                : datos ? <span className="caja-estado abierta"><i className="fas fa-lock-open me-1"></i>Caja abierta</span> : null}
          </div>
        </div>
      </div>

      {/* Indicadores del día */}
      <div className="row g-3 mb-3" id="caja_kpis">
        {a ? (
          <>
            <Kpi titulo="Total cobrado" valor={soles(a.totalCobrado)} detalle={`${a.cantidadPagos} pago(s) en todos los métodos`} icono="fa-coins" />
            <Kpi titulo="Efectivo esperado" valor={soles(a.esperadoEfectivo)} detalle="lo que debe haber en la caja" icono="fa-money-bill-wave" color="#198754" />
            <Kpi titulo="Anulados" valor={a.anulados.length} detalle="no cuentan en la caja" icono="fa-ban" color="#dc3545" />
            <Kpi titulo="Pendientes" valor={soles(a.pendientes.total)} detalle={`${a.pendientes.cantidad} sin cobrar`} icono="fa-clock" color="#ffc107" />
          </>
        ) : null}
      </div>

      {c ? (
        /* Caja ya cerrada: resumen del cierre */
        <div className={`table-container mb-3 caja-cerrada ${estadoDiferencia(c.diferencia).clase}`}>
          <div className="d-flex flex-wrap align-items-center gap-3">
            <i className="fas fa-lock fa-2x"></i>
            <div className="flex-grow-1">
              <h5 className="fw-bold mb-1">Caja del {fechaCorta(fecha)} cerrada</h5>
              <div className="small">Por {c.cerradoPor || '?'} el {new Date(c.cerradoEn).toLocaleString('es-PE')}</div>
              {c.observaciones ? <div className="small mt-1"><b>Observaciones:</b> {c.observaciones}</div> : null}
            </div>
            <div className="caja-cifras">
              <div><small>Esperado</small><strong>{soles(c.esperadoEfectivo)}</strong></div>
              <div><small>Contado</small><strong>{soles(c.declaradoEfectivo)}</strong></div>
              <div><small>Resultado</small><strong><i className={`fas ${estadoDiferencia(c.diferencia).icono} me-1`}></i>{estadoDiferencia(c.diferencia).texto}</strong></div>
            </div>
          </div>
          {datos.cambiosPosteriores ? <div className="alert alert-warning mt-3 mb-0 small"><i className="fas fa-exclamation-triangle me-1"></i>Hubo cambios en los pagos de este día después del cierre (los montos de arriba son los actuales). Revísalo en Auditoría.</div> : null}
        </div>
      ) : datos && !falla ? (
        /* Caja abierta: 3 pasos */
        <form id="formCierre" onSubmit={cerrarCaja} className="row g-3 mb-3">
          {/* Paso 1 */}
          <div className="col-xl-4">
            <div className="table-container h-100 caja-paso">
              <div className="caja-paso-titulo"><span>1</span>Revisa los cobros del día</div>
              <ul className="list-unstyled mb-2" id="caja_por_metodo">
                {a.porMetodo.length ? a.porMetodo.map(m => (
                  <li key={m.metodo} className={`caja-metodo${m.metodo === 'Efectivo' ? ' efectivo' : ''}`}>
                    <div className="d-flex justify-content-between align-items-center">
                      <span><i className={`fas ${ICONO_METODO[m.metodo] || 'fa-wallet'} me-2`}></i>{m.metodo} <small className="text-muted">({m.cantidad})</small></span>
                      <strong>{soles(m.total)}</strong>
                    </div>
                    <div className="caja-barra"><div style={{ width: `${totalMetodos ? Math.round(Number(m.total) * 100 / totalMetodos) : 0}%` }}></div></div>
                  </li>
                )) : <li className="text-muted">Sin cobros este día.</li>}
              </ul>
              <p className="small text-muted mb-0">Solo el <b>efectivo</b> debe estar en la caja; Yape, Plin, tarjeta y transferencias llegan a la cuenta.</p>
              {a.anulados.length || a.pendientes.cantidad ? (
                <p className="small mb-0 mt-2">
                  {a.anulados.length ? <span className="text-danger me-2"><i className="fas fa-ban me-1"></i>{a.anulados.length} anulado(s)</span> : null}
                  {a.pendientes.cantidad ? <span className="text-warning"><i className="fas fa-clock me-1"></i>{a.pendientes.cantidad} pendiente(s)</span> : null}
                  <span className="text-muted"> (ver detalle abajo)</span>
                </p>
              ) : null}
            </div>
          </div>

          {/* Paso 2 */}
          <div className="col-xl-5">
            <div className="table-container h-100 caja-paso">
              <div className="caja-paso-titulo"><span>2</span>Cuenta el efectivo de la caja</div>
              <div className="caja-esperado">Debe haber <strong>{soles(esperado)}</strong></div>
              <div className="btn-group btn-group-sm mb-3" role="group" aria-label="Cómo contar">
                <button type="button" className={`btn btn-outline-secondary${modo === 'contar' ? ' active' : ''}`} onClick={() => setModo('contar')}><i className="fas fa-calculator me-1"></i>Contar billetes y monedas</button>
                <button type="button" className={`btn btn-outline-secondary${modo === 'total' ? ' active' : ''}`} onClick={() => setModo('total')}><i className="fas fa-keyboard me-1"></i>Escribir el total</button>
              </div>
              {modo === 'contar' ? (
                <>
                  <Contador cantidades={cantidades} alCambiar={setCantidades} />
                  <div className="caja-total-contado">Total contado: <strong>{soles(contado)}</strong>
                    {Object.values(cantidades).some(n => n) ? <button type="button" className="btn btn-link btn-sm" onClick={() => setCantidades({})}>Limpiar</button> : null}
                  </div>
                </>
              ) : (
                <CampoNumero etiqueta="Efectivo contado en caja (S/)" valor={escrito} alCambiar={setEscrito} decimales={2} min={0} clase="" id="caja_declarado" />
              )}
            </div>
          </div>

          {/* Paso 3 */}
          <div className="col-xl-3">
            <div className="table-container h-100 caja-paso">
              <div className="caja-paso-titulo"><span>3</span>Cierra la caja</div>
              <div id="caja_diferencia" className={`caja-resultado ${resultado ? resultado.clase : 'vacio'}`}>
                {resultado ? <><i className={`fas ${resultado.icono}`}></i><span>{resultado.texto}</span></> : <span>Cuenta el efectivo para ver si cuadra</span>}
              </div>
              <Campo etiqueta={dif !== 0 && hayConteo ? 'Motivo de la diferencia (obligatorio)' : 'Observaciones (opcional)'} valor={observaciones} alCambiar={setObservaciones}
                maxLength={500} placeholder="Ej.: faltó sencillo, se dio vuelto de más..." id="caja_observaciones" />
              <button type="submit" className="btn btn-gym fw-bold w-100" id="btn-cerrar-caja" disabled={cerrando || !hayConteo}>
                <i className="fas fa-lock me-2"></i>{cerrando ? 'Cerrando…' : 'Cerrar caja del día'}
              </button>
              <small className="text-muted d-block mt-2">Un cierre no se puede modificar después.</small>
            </div>
          </div>
        </form>
      ) : null}

      {/* Detalle */}
      <details className="table-container mb-3 caja-detalle">
        <summary className="fw-bold"><i className="fas fa-list me-2"></i>Detalle por persona{a && a.anulados.length ? ' y pagos anulados' : ''}</summary>
        <div className="row g-3 mt-1">
          <div className={a && a.anulados.length ? 'col-lg-6' : 'col-12'}>
            <h6 className="fw-bold mb-2">Cobrado por cada persona del personal</h6>
            <table className="table table-sm mb-0">
              <thead><tr><th>Usuario</th><th className="text-end">Pagos</th><th className="text-end">Efectivo</th><th className="text-end">Total</th></tr></thead>
              <tbody id="caja_por_usuario">
                {a ? (a.porUsuario.length
                  ? a.porUsuario.map(u => <tr key={u.usuario}><td>{u.usuario}</td><td className="text-end">{u.cantidad}</td><td className="text-end">{soles(u.efectivo)}</td><td className="text-end fw-bold">{soles(u.total)}</td></tr>)
                  : <tr><td colSpan={4} className="text-muted">Sin cobros este día</td></tr>) : null}
              </tbody>
            </table>
          </div>
          {a && a.anulados.length ? (
            <div className="col-lg-6" id="caja_anulados_box">
              <h6 className="fw-bold mb-2 text-danger">Pagos anulados <small className="text-muted fw-normal">(no cuentan en la caja)</small></h6>
              <table className="table table-sm mb-0">
                <thead><tr><th>NV</th><th>Método</th><th className="text-end">Monto</th><th>Anuló</th><th>Motivo</th></tr></thead>
                <tbody id="caja_anulados">
                  {a.anulados.map(p => (
                    <tr key={p.id}><td>{p.comprobante || '#' + p.id}</td><td>{p.metodo_pago}</td><td className="text-end">{soles(p.monto)}</td><td>{p.anulado_por || '-'}</td><td className="small">{p.anulado_motivo || ''}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </details>

      {/* Historial */}
      <div className="table-container">
        <h6 className="fw-bold mb-2"><i className="fas fa-history me-2"></i>Últimos cierres <small className="text-muted fw-normal">(toca un día para verlo)</small></h6>
        <div className="table-responsive">
          <table className="table table-hover table-sm align-middle mb-0">
            <thead className="table-active"><tr><th>Día</th><th className="text-end">Total cobrado</th><th className="text-end">Efectivo esperado</th><th className="text-end">Contado</th><th>Resultado</th><th>Cerró</th><th>Observaciones</th></tr></thead>
            <tbody id="caja_historial">
              {fallaHistorial ? <tr><td colSpan={7} className="text-danger">{fallaHistorial}</td></tr>
                : historial === null ? null
                  : !historial.length ? <tr><td colSpan={7} className="text-center text-muted">Aún no hay cierres registrados</td></tr>
                    : historial.map(h => {
                      const e = estadoDiferencia(Number(h.diferencia));
                      return (
                        <tr key={String(h.fecha)} className="caja-fila" onClick={() => verDia(h.fecha)} title="Ver este día">
                          <td className="fw-semibold">{fechaCorta(h.fecha)}</td>
                          <td className="text-end">{soles(h.total_cobrado)}</td><td className="text-end">{soles(h.esperado_efectivo)}</td><td className="text-end">{soles(h.declarado_efectivo)}</td>
                          <td><span className={`caja-etiqueta ${e.clase}`}>{e.texto}</span></td>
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
