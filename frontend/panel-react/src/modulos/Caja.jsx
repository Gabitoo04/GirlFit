// =============================================
// GIRL FIT - Cierre de caja diario
// =============================================
// Pantalla guiada en 3 pasos: 1) revisar lo cobrado (por medio: Efectivo, POS, Yape/Plin, Online), 2) escribir el
// efectivo contado, 3) cerrar. La diferencia se ve grande y con color. Las salidas de efectivo (egresos) del día se
// anotan aquí con su motivo y se restan de lo que debe haber en la caja. El efectivo que rinden los repartidores
// (Delivery → Rendiciones) se suma el día que se recibe. Pestaña Gastos: gastos del local de cualquier fecha (CajaGastos.jsx).
// Misma API que el módulo antiguo (/api/caja, /api/caja/historial, /api/caja/cerrar).
// Tiempo real: un pago, venta o anulación (áreas 'cuentas' y 'productos') actualiza los montos del día.
import { useCallback, useEffect, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero } from '../componentes/Campos.jsx';
import { Kpi } from '../componentes/Varios.jsx';
import { api, fecha as fechaCorta, soles } from '../nucleo/api';
import { advertencia, confirmar, error, pedirMotivo, Swal, toast } from '../nucleo/avisos';
import { AccionesFila, Estado } from '../componentes/Ui.jsx';
import { EtiquetaMedio } from '../componentes/Medio.jsx';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { puede } from '../nucleo/sesion';
import './Caja.css';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { rangoFecha } from '../nucleo/fechas';
import CajaGastos, { CATEGORIAS_GASTO } from './CajaGastos.jsx';
import CajaPlanilla from './CajaPlanilla.jsx';

const CATEGORIAS = CATEGORIAS_GASTO;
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

export default function Caja({ sesion, ir }) {
  const [pestana, setPestana] = useState('cierre'); // cierre | gastos | planilla
  const [fecha, setFecha] = useState(hoyTexto());
  const [datos, setDatos] = useState(null); // respuesta de /api/caja (null = cargando)
  const [falla, setFalla] = useState('');
  const [historial, setHistorial] = useState(null);
  const [fallaHistorial, setFallaHistorial] = useState('');
  const [declarado, setDeclarado] = useState(''); // efectivo contado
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
  useTiempoReal(['cuentas', 'productos', 'caja'], () => { cargarCaja(); cargarHistorial(); });

  // Comprobantes de Yape que las socias subieron desde la app: no entran a la caja hasta que se aprueban en Pagos
  const conPagos = puede(sesion, 'pagos');
  const [yapes, setYapes] = useState([]);
  const cargarYapes = useCallback(async () => {
    if (!conPagos) return;
    try { setYapes(await api('/api/pagos/comprobantes-yape')); } catch (e) { setYapes([]); }
  }, [conPagos]);
  useEffect(() => { cargarYapes(); }, [cargarYapes]);
  useTiempoReal(['comprobantes', 'cuentas'], cargarYapes);

  const a = datos ? datos.actual : null;
  const esperado = a ? a.esperadoEfectivo : 0;
  const dif = Math.round((Number(declarado) - esperado) * 100) / 100;
  const hayConteo = declarado !== '';
  const resultado = hayConteo ? estadoDiferencia(dif) : null;

  function limpiar() { setDeclarado(''); setObservaciones(''); }
  function cambiarFecha(f) { if (f) { setFecha(f); limpiar(); } }

  async function cerrarCaja(ev) {
    ev.preventDefault();
    if (!hayConteo) { advertencia('Falta el conteo', 'Escribe el efectivo que contaste en la caja (paso 2) antes de cerrarla.'); return; }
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
  const totalMetodos = a ? a.porMedio.reduce((t, m) => t + Number(m.total), 0) : 0;
  const esHoy = fecha === hoyTexto();

  // ----- Salidas de efectivo -----
  async function registrarSalida() {
    const r = await Swal.fire({
      title: 'Registrar salida de efectivo',
      html: `<div class="text-start">
        <p class="small text-muted mb-2">En la caja debería haber <b>${soles(esperado)}</b>. Lo que saques se resta de ahí. (Gastos pagados por Yape, transferencia o tarjeta: pestaña Gastos del local.)</p>
        <label class="form-label small fw-bold mb-1" for="egr_monto">Monto (S/)</label>
        <input id="egr_monto" class="form-control mb-2" inputmode="decimal" placeholder="Ej.: 25.00" autocomplete="off">
        <label class="form-label small fw-bold mb-1" for="egr_cat">Tipo de salida</label>
        <select id="egr_cat" class="form-select mb-2">${CATEGORIAS.map(c => `<option>${c}</option>`).join('')}</select>
        <label class="form-label small fw-bold mb-1" for="egr_motivo">Motivo</label>
        <input id="egr_motivo" class="form-control" maxlength="200" placeholder="Ej.: compra de papel higiénico">
      </div>`,
      showCancelButton: true, confirmButtonText: 'Registrar salida', cancelButtonText: 'Cancelar', focusConfirm: false,
      didOpen: () => {
        const m = document.getElementById('egr_monto');
        m.addEventListener('input', () => { m.value = m.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1'); });
        m.focus();
      },
      preConfirm: () => {
        const monto = Number(document.getElementById('egr_monto').value);
        const motivo = document.getElementById('egr_motivo').value.trim();
        if (!(monto > 0)) { Swal.showValidationMessage('Escribe el monto'); return false; }
        if (monto > esperado) { Swal.showValidationMessage(`En la caja solo debería haber ${soles(esperado)}`); return false; }
        if (motivo.length < 4) { Swal.showValidationMessage('Escribe para qué se sacó el dinero'); return false; }
        return { monto, categoria: document.getElementById('egr_cat').value, motivo, medio: 'Efectivo de caja' };
      }
    });
    if (!r.isConfirmed) return;
    try {
      await api('/api/caja/egresos', { metodo: 'POST', cuerpo: r.value });
      toast('Salida de efectivo registrada');
      cargarCaja();
    } catch (e) { error('No se pudo registrar', e.message); }
  }
  async function anularSalida(e) {
    const motivo = await pedirMotivo({ titulo: 'Anular salida de efectivo', texto: `${soles(e.monto)} · ${e.categoria}: ${e.motivo}`, boton: 'Anular', minimo: 4 });
    if (!motivo) return;
    try {
      await api(`/api/caja/egresos/${e.id}/anular`, { metodo: 'POST', cuerpo: { motivo } });
      toast('Salida anulada');
      cargarCaja();
    } catch (err) { error('No se pudo anular', err.message); }
  }

  const pagHistorial = usePaginaLocal(historial);
  return (
    <Pagina titulo="Cierre de Caja" icono="fa-cash-register" sesion={sesion} ir={ir}>
      <ul className="nav nav-pills mb-3" role="tablist">
        {[['cierre', 'fa-cash-register', 'Cierre del día'], ['gastos', 'fa-file-invoice-dollar', 'Gastos del local'],
          ...(sesion.opciones === null || (sesion.opciones || []).includes('usuarios') ? [['planilla', 'fa-users', 'Planilla del personal']] : [])].map(([id, icono, texto]) => (
          <li key={id} className="nav-item" role="presentation">
            <button type="button" role="tab" aria-selected={pestana === id} className={`nav-link${pestana === id ? ' active' : ''}`} id={`caja-tab-${id}`} onClick={() => setPestana(id)}>
              <i className={`fas ${icono} me-2`}></i>{texto}
            </button>
          </li>
        ))}
      </ul>
      {pestana === 'gastos' ? <CajaGastos cajaHoyCerrada={esHoy && !!c} /> : null}
      {pestana === 'planilla' ? <CajaPlanilla cajaHoyCerrada={esHoy && !!c} /> : null}
      <div hidden={pestana !== 'cierre'}>
      {/* Día y estado */}
      <div className="mb-3">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <div className="caja-dias" role="group" aria-label="Día">
            <button type="button" className={fecha === hoyTexto() ? 'active' : ''} onClick={() => cambiarFecha(hoyTexto())}>Hoy</button>
            <button type="button" className={fecha === ayer() ? 'active' : ''} onClick={() => cambiarFecha(ayer())}>Ayer</button>
          </div>
          <input type="date" {...rangoFecha('filtro')} className="form-control" id="caja_fecha" aria-label="Otro día" style={{ width: 'auto' }} value={fecha} max={hoyTexto()} onChange={(e) => cambiarFecha(e.target.value)} />
          <div id="caja_estado" className="ms-auto">
            {falla ? <span className="caja-estado falta"><i className="fas fa-times-circle me-1"></i>{falla}</span>
              : c ? <span className="caja-estado cerrada"><i className="fas fa-lock me-1"></i>Caja cerrada</span>
                : datos ? <span className="caja-estado abierta"><i className="fas fa-lock-open me-1"></i>Caja abierta</span> : null}
          </div>
        </div>
      </div>

      {/* Indicadores del día */}
        {fecha === hoyTexto() && yapes.length ? (
          <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2 py-2" id="caja-yapes" role="status">
            <i className="fas fa-mobile-alt"></i>
            <span className="flex-grow-1"><b>{yapes.length} comprobante{yapes.length === 1 ? '' : 's'} de Yape por revisar</b> ({soles(yapes.reduce((t, y) => t + y.monto, 0))}). No cuentan en la caja hasta que los apruebes.</span>
            <button type="button" className="btn btn-sm btn-dark fw-bold" onClick={() => ir('/pagos')}>Revisar en Pagos</button>
          </div>
        ) : null}
      <div className="row g-3 mb-3" id="caja_kpis">
        {a ? (
          <>
            <Kpi titulo="Total cobrado" valor={soles(a.totalCobrado)} detalle={`${a.cantidadPagos} pago(s) en todos los métodos`} icono="fa-coins" color="#FF9EC4" oscura />
            <Kpi titulo="Efectivo esperado" valor={soles(a.esperadoEfectivo)} detalle="lo que debe haber en la caja" icono="fa-money-bill-wave" color="#198754" />
            <Kpi titulo="Anulados" valor={a.anulados.length} detalle="no cuentan en la caja" icono="fa-ban" color="#dc3545" />
            <Kpi titulo="Por validar" valor={soles(a.pendientes.total)} detalle={`${a.pendientes.cantidad} pago(s) sin cobrar`} icono="fa-clock" color="#E0B300" />
          </>
        ) : null}
      </div>

      {!c && a && a.porRendir && a.porRendir.length ? (
        <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2 py-2" id="caja_por_rendir" role="status">
          <i className="fas fa-motorcycle"></i>
          <span className="flex-grow-1"><b>Falta recibir la rendición de {a.porRendir.map(r => `${r.repartidor} (${soles(r.efectivo)})`).join(', ')}.</b> Recíbela antes de cerrar la caja: ese efectivo se suma a lo que debe haber.</span>
          <button type="button" className="btn btn-sm btn-dark fw-bold" onClick={() => ir('/delivery')}>Ir a Delivery</button>
        </div>
      ) : null}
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
          <div className="col-lg-4">
            <div className="table-container h-100 caja-paso">
              <div className="caja-paso-titulo"><span>1</span>Revisa los cobros del día</div>
              <ul className="list-unstyled mb-2" id="caja_por_metodo">
                {totalMetodos ? a.porMedio.map(m => (
                  <li key={m.medio} className={`caja-metodo${m.medio === 'Efectivo' ? ' efectivo' : ''}`}>
                    <div className="d-flex justify-content-between align-items-center">
                      <span><EtiquetaMedio medio={m.medio} /> <small className="text-muted">({m.cantidad})</small></span>
                      <strong>{soles(m.total)}</strong>
                    </div>
                    <div className="caja-barra"><div style={{ width: `${totalMetodos ? Math.round(Number(m.total) * 100 / totalMetodos) : 0}%` }}></div></div>
                  </li>
                )) : <li className="text-muted">Sin cobros este día.</li>}
              </ul>
              <p className="small text-muted mb-0">Solo el <b>efectivo</b> va en la caja; POS, Yape/Plin y lo pagado online llegan a la cuenta.</p>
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
          <div className="col-lg-4">
            <div className="table-container h-100 caja-paso">
              <div className="caja-paso-titulo"><span>2</span>Cuenta el efectivo de la caja</div>
              <div className="caja-esperado">Debe haber <strong>{soles(esperado)}</strong></div>
              {a.totalEgresos || a.totalRendido ? <div className="small text-muted mb-2" id="caja_desglose">Efectivo cobrado {soles(a.efectivoCobrado)}{a.totalRendido ? <> + rendido por repartidores {soles(a.totalRendido)}</> : null}{a.totalEgresos ? <> − salidas {soles(a.totalEgresos)}</> : null}</div> : null}
              {a.rendidoPorYape ? <div className="small text-muted mb-2" id="caja_rendido_yape">Además, repartidores rindieron {soles(a.rendidoPorYape)} por Yape/Plin a la cuenta del gimnasio (no está en la caja física).</div> : null}

              <CampoNumero etiqueta="Efectivo contado en caja (S/)" valor={declarado} alCambiar={setDeclarado} decimales={2} min={0} clase="" id="caja_declarado" placeholder="Ej.: 350.00" />
            </div>
          </div>

          {/* Paso 3 */}
          <div className="col-lg-4">
            <div className="table-container h-100 caja-paso">
              <div className="caja-paso-titulo"><span>3</span>Cierra la caja</div>
              <div id="caja_diferencia" className={`caja-resultado ${resultado ? resultado.clase : 'vacio'}`}>
                {resultado ? <><i className={`fas ${resultado.icono}`}></i><span>{resultado.texto}</span></> : <span>Escribe el efectivo contado para ver si cuadra</span>}
              </div>
              <Campo etiqueta={dif !== 0 && hayConteo ? 'Motivo de la diferencia (obligatorio)' : 'Observaciones (opcional)'} valor={observaciones} alCambiar={setObservaciones}
                maxLength={500} placeholder="Ej.: faltó sencillo, se dio vuelto de más..." id="caja_observaciones" />
              <button type="submit" className="btn btn-gym fw-bold w-100" id="btn-cerrar-caja" disabled={cerrando || !hayConteo || !!(a.porRendir && a.porRendir.length)}>
                <i className="fas fa-lock me-2"></i>{cerrando ? 'Cerrando…' : 'Cerrar caja del día'}
              </button>
              <small className="text-muted d-block mt-2">Un cierre no se puede modificar después.</small>
            </div>
          </div>
        </form>
      ) : null}

      {/* Salidas de efectivo del día */}
      <div className="table-container mb-3" id="caja_egresos">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <h6 className="fw-bold mb-0"><i className="fas fa-sign-out-alt me-2 text-danger"></i>Salidas de efectivo {a && a.totalEgresos ? <span className="text-danger">· {soles(a.totalEgresos)}</span> : null}</h6>
          {esHoy && datos && !c ? <button type="button" className="btn btn-outline-danger btn-sm fw-bold" onClick={registrarSalida}><i className="fas fa-minus-circle me-1"></i>Registrar salida de efectivo</button> : null}
        </div>
        {!a || !a.egresos.length ? <p className="small text-muted mb-0">{esHoy ? 'Si sacas dinero de la caja (compras, pago a un proveedor, retiro del dueño), anótalo aquí para que el cierre cuadre.' : 'No hubo salidas de efectivo este día.'}</p> : (
          <table className="table table-sm align-middle mb-0">
            <thead><tr><th>Hora</th><th>Tipo</th><th>Motivo</th><th>Registró</th><th className="text-end">Monto</th><th></th></tr></thead>
            <tbody>
              {a.egresos.map(e => (
                <tr key={e.id} className={e.estado === 'Anulado' ? 'text-muted' : ''}>
                  <td>{new Date(e.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</td>
                  <td>{e.categoria}</td>
                  <td className="small">{e.motivo}{e.estado === 'Anulado' ? <div><Estado tipo="neutro">Anulada</Estado> <span className="small">{e.anulado_motivo} ({e.anulado_por})</span></div> : null}</td>
                  <td className="small">{e.registrado_por || '-'}</td>
                  <td className={`text-end fw-bold ${e.estado === 'Anulado' ? 'monto-anulado' : 'monto-egreso'}`}>− {soles(e.monto)}</td>
                  <td className="text-end">{esHoy && !c && e.estado === 'Activo'
                    ? <AccionesFila menu={[{ texto: 'Anular salida', icono: 'fa-ban', peligro: true, onClick: () => anularSalida(e) }]} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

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
                    : pagHistorial.filas.map(h => {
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
          <ControlesPagina lista={pagHistorial} />
      </div>
      </div>
    </Pagina>
  );
}
