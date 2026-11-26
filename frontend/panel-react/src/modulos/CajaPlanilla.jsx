// =============================================
// GIRL FIT - Caja → Planilla del personal
// =============================================
// Pedido del usuario: los pagos al personal son egresos del local y salen SIEMPRE en efectivo de la caja (se restan del
// efectivo esperado del día). Cada persona tiene su forma de pago (mensual, quincenal, por hora con sus turnos o por
// clase); los adelantos se descuentan solos de lo que falta y los bonos se suman aparte. Solo con permiso de Personal.
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import { CampoNumero, Campo } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Estado, NombrePersona } from '../componentes/Ui.jsx';
import { api, fecha, soles } from '../nucleo/api';
import { error, pedirMotivo, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { cargo, hoyTexto } from '../nucleo/util';

const FORMAS = [['Mensual', 'Sueldo mensual'], ['Quincenal', 'Por quincena'], ['Por hora', 'Por hora (con sus turnos)'], ['Por clase', 'Por clase']];
const TIPO_POR_FORMA = { Mensual: 'Sueldo', Quincenal: 'Quincena', 'Por hora': 'Horas', 'Por clase': 'Clases' };
const TIPOS = [['Sueldo', 'Sueldo del mes'], ['Quincena', 'Quincena'], ['Horas', 'Horas trabajadas'], ['Clases', 'Clases dictadas'], ['Adelanto', 'Adelanto'], ['Bono', 'Bono']];

export default function CajaPlanilla({ cajaHoyCerrada }) {
  const [mes, setMes] = useState(hoyTexto().slice(0, 7));
  const [datos, setDatos] = useState(null);
  const [falla, setFalla] = useState('');
  const [forma, setForma] = useState(null); // persona cuya forma de pago se edita
  const [pago, setPago] = useState(null); // persona a la que se le paga
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try { setDatos(await api(`/api/caja/planilla?mes=${mes}`)); setFalla(''); } catch (e) { setFalla(e.message || 'No se pudo cargar la planilla'); }
  }, [mes]);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['caja', 'personal'], cargar);

  function abrirForma(p) { setForma({ id: p.id, nombre: p.nombre, forma_pago: p.forma_pago || 'Mensual', sueldo: p.sueldo !== null ? String(p.sueldo) : '', tarifa: p.tarifa !== null ? String(p.tarifa) : '' }); }
  async function guardarForma(ev) {
    ev.preventDefault();
    setGuardando(true);
    try { await api(`/api/caja/planilla/${forma.id}/forma`, { metodo: 'PUT', cuerpo: forma }); toast('Forma de pago guardada'); setForma(null); cargar(); } catch (e) { error('No se guardó', e.message); }
    setGuardando(false);
  }

  // Monto sugerido según el tipo: lo que falta del mes (ya descontados los adelantos), la mitad del sueldo, horas × tarifa...
  function sugerido(p, tipo, cantidad) {
    if (tipo === 'Sueldo') return p.falta ?? '';
    if (tipo === 'Quincena') return p.sueldo ? Math.min(Math.round(p.sueldo * 50) / 100, p.falta ?? p.sueldo) : '';
    if ((tipo === 'Horas' || tipo === 'Clases') && p.tarifa) return Math.round(Number(cantidad || 0) * p.tarifa * 100) / 100 || '';
    return '';
  }
  function abrirPago(p, tipo = null) {
    const t = tipo || TIPO_POR_FORMA[p.forma_pago] || 'Sueldo';
    const cantidad = t === 'Horas' ? String(p.horas || '') : '';
    const monto = sugerido(p, t, cantidad);
    setPago({ persona: p, tipo: t, cantidad, monto: monto === '' ? '' : String(monto), nota: '' });
  }
  const ponerPago = (campo) => (v) => setPago(x => {
    const nuevo = { ...x, [campo]: v };
    if (campo === 'tipo' || campo === 'cantidad') {
      if (campo === 'tipo' && v === 'Horas') nuevo.cantidad = String(x.persona.horas || '');
      if (campo === 'tipo' && v !== 'Horas' && v !== 'Clases') nuevo.cantidad = '';
      const m = sugerido(x.persona, nuevo.tipo, nuevo.cantidad);
      nuevo.monto = m === '' ? (['Adelanto', 'Bono'].includes(nuevo.tipo) ? '' : x.monto) : String(m);
    }
    return nuevo;
  });
  async function pagar(ev) {
    ev.preventDefault();
    if (!(Number(pago.monto) > 0)) return toast('Escribe el monto', 'warning');
    setGuardando(true);
    try {
      await api(`/api/caja/planilla/${pago.persona.id}/pagar`, { metodo: 'POST', cuerpo: { tipo: pago.tipo, monto: pago.monto, cantidad: pago.cantidad, nota: pago.nota, periodo: mes } });
      toast(`Pagado: ${soles(pago.monto)} a ${pago.persona.nombre} (salió de la caja)`);
      setPago(null); cargar();
    } catch (e) { error('No se registró el pago', e.message); }
    setGuardando(false);
  }
  async function anular(m) {
    const motivo = await pedirMotivo({ titulo: 'Anular pago', texto: `${soles(m.monto)} · ${m.motivo}`, boton: 'Anular', minimo: 4 });
    if (!motivo) return;
    try { await api(`/api/caja/egresos/${m.id}/anular`, { metodo: 'POST', cuerpo: { motivo } }); toast('Pago anulado: el efectivo vuelve a la caja'); cargar(); } catch (e) { error('No se pudo anular', e.message); }
  }

  const formaTexto = (p) => !p.forma_pago ? null : p.forma_pago === 'Mensual' ? `${soles(p.sueldo)} al mes` : p.forma_pago === 'Quincenal' ? `${soles(p.sueldo)} al mes (en 2 quincenas)`
    : `${soles(p.tarifa)} ${p.forma_pago === 'Por hora' ? 'por hora' : 'por clase'}`;
  return (
    <div id="caja-planilla">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <label className="small fw-bold mb-0" htmlFor="planilla-mes">Mes</label>
        <input type="month" id="planilla-mes" className="form-control form-control-sm" style={{ width: 'auto' }} max={hoyTexto().slice(0, 7)} value={mes} onChange={e => e.target.value && setMes(e.target.value)} />
        <span className="flex-grow-1"></span>
        {datos ? <span className="fw-bold">Pagado en {datos.nombre_mes}: {soles(datos.total)}</span> : null}
      </div>
      <div className="alert alert-light border small py-2"><i className="fas fa-cash-register me-1"></i>Los pagos al personal salen <b>en efectivo de la caja de hoy</b> y cuentan como gasto del local (Sueldos). Los adelantos se descuentan solos de lo que falta pagar en el mes.
        {cajaHoyCerrada ? <b className="text-danger d-block mt-1">La caja de hoy ya está cerrada: no se pueden registrar pagos hasta mañana.</b> : null}</div>
      {falla ? <div className="alert alert-danger">{falla}</div> : null}
      <div className="table-responsive mb-4">
        <table className="table table-hover align-middle mb-0">
          <thead className="table-active"><tr><th>Persona</th><th>Forma de pago</th><th className="text-end">Horas del mes</th><th className="text-end">Pagado</th><th className="text-end">Adelantos</th><th className="text-end">Falta</th><th></th></tr></thead>
          <tbody id="tabla-planilla">
            {!datos ? <tr><td colSpan={7}><span className="gf-hueso d-block" style={{ height: 40 }}></span></td></tr>
              : datos.personal.map(p => (
                <tr key={p.id} data-persona={p.id}>
                  <td><NombrePersona nombre={p.nombre} /><div className="small text-muted">{cargo(p.perfil, p.genero)}</div></td>
                  <td className="small">{p.forma_pago ? <><b>{FORMAS.find(f => f[0] === p.forma_pago)[1]}</b><div className="text-muted">{formaTexto(p)}</div></> : <span className="text-danger">Sin configurar</span>}</td>
                  <td className="text-end small">{p.horas ? `${p.horas} h` : '—'}</td>
                  <td className="text-end">{soles(p.pagado)}{p.bonos ? <div className="small text-success">+ {soles(p.bonos)} en bonos</div> : null}</td>
                  <td className="text-end">{p.adelantos ? soles(p.adelantos) : '—'}</td>
                  <td className="text-end fw-bold">{p.falta === null ? (p.forma_pago === 'Por clase' ? <span className="small text-muted fw-normal">según clases</span> : '—') : p.falta > 0 ? soles(p.falta) : <Estado tipo="ok">Al día</Estado>}</td>
                  <td className="text-end">
                    <AccionesFila acciones={[p.forma_pago ? { texto: 'Pagar', icono: 'fa-money-bill-wave', clase: 'btn-gym fw-bold', onClick: () => abrirPago(p), deshabilitado: cajaHoyCerrada } : { texto: 'Configurar', icono: 'fa-sliders-h', onClick: () => abrirForma(p) }]}
                      menu={[{ texto: 'Dar un adelanto', icono: 'fa-hand-holding-usd', onClick: () => abrirPago(p, 'Adelanto'), deshabilitado: cajaHoyCerrada },
                        { texto: 'Dar un bono', icono: 'fa-gift', onClick: () => abrirPago(p, 'Bono'), deshabilitado: cajaHoyCerrada },
                        { separador: true }, { texto: 'Forma de pago', icono: 'fa-sliders-h', onClick: () => abrirForma(p) }]} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <h6 className="fw-bold">Pagos de {datos ? datos.nombre_mes : 'este mes'}</h6>
      <div className="table-responsive">
        <table className="table table-sm align-middle mb-0">
          <thead><tr><th>Fecha</th><th>Persona</th><th>Concepto</th><th className="text-end">Monto</th><th>Estado</th><th></th></tr></thead>
          <tbody id="tabla-planilla-pagos">
            {datos && !datos.movimientos.length ? <tr><td colSpan={6} className="text-center text-muted py-3">Todavía no hay pagos este mes.</td></tr>
              : (datos ? datos.movimientos : []).map(m => (
                <tr key={m.id} className={m.estado !== 'Activo' ? 'text-muted' : ''}>
                  <td className="small text-nowrap">{fecha(m.fecha)}</td>
                  <td>{m.persona}</td>
                  <td className="small">{m.tipo}{m.cantidad ? ` · ${m.cantidad} ${m.tipo === 'Horas' ? 'h' : 'clase(s)'}` : ''}{m.registrado_por ? <div className="text-muted">pagó {m.registrado_por}</div> : null}</td>
                  <td className="text-end">{m.estado === 'Activo' ? soles(m.monto) : <s>{soles(m.monto)}</s>}</td>
                  <td>{m.estado === 'Activo' ? <Estado tipo="ok">Pagado</Estado> : <><Estado tipo="error">Anulado</Estado><div className="small">{m.anulado_motivo}</div></>}</td>
                  <td className="text-end">{m.anulable ? <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => anular(m)}>Anular</button> : null}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {/* Forma de pago */}
      <Modal show={!!forma} onHide={() => setForma(null)} centered>
        {forma ? (
          <form onSubmit={guardarForma} noValidate>
            <Modal.Header closeButton><Modal.Title as="h5">Forma de pago · {forma.nombre}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div className="d-flex flex-column gap-2 mb-3" role="radiogroup" aria-label="Forma de pago">
                {FORMAS.map(([v, t]) => (
                  <label key={v} className="form-check"><input className="form-check-input" type="radio" name="forma_pago" checked={forma.forma_pago === v} onChange={() => setForma(f => ({ ...f, forma_pago: v }))} /> <span className="form-check-label">{t}</span></label>
                ))}
              </div>
              {forma.forma_pago === 'Mensual' || forma.forma_pago === 'Quincenal'
                ? <CampoNumero etiqueta="Sueldo del mes (S/)" id="planilla_sueldo" valor={forma.sueldo} alCambiar={(v) => setForma(f => ({ ...f, sueldo: v }))} decimales={2} min={0} obligatorio
                  ayuda={forma.forma_pago === 'Quincenal' ? 'Se paga la mitad en cada quincena.' : null} />
                : <CampoNumero etiqueta={forma.forma_pago === 'Por hora' ? 'Pago por hora (S/)' : 'Pago por clase (S/)'} id="planilla_tarifa" valor={forma.tarifa} alCambiar={(v) => setForma(f => ({ ...f, tarifa: v }))} decimales={2} min={0} obligatorio
                  ayuda={forma.forma_pago === 'Por hora' ? 'Las horas salen de sus turnos (Mi turno, huella o rostro).' : 'Las clases dictadas se escriben al pagar.'} />}
            </Modal.Body>
            <Modal.Footer><BotonesGuardar alCancelar={() => setForma(null)} guardando={guardando} /></Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Pago */}
      <Modal show={!!pago} onHide={() => setPago(null)} centered>
        {pago ? (
          <form onSubmit={pagar} noValidate>
            <Modal.Header closeButton><Modal.Title as="h5">Pagar a {pago.persona.nombre}</Modal.Title></Modal.Header>
            <Modal.Body>
              <label className="form-label" htmlFor="planilla_tipo">Qué se paga</label>
              <select id="planilla_tipo" className="form-select mb-2" value={pago.tipo} onChange={e => ponerPago('tipo')(e.target.value)}>
                {TIPOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              {pago.tipo === 'Horas' || pago.tipo === 'Clases'
                ? <CampoNumero etiqueta={pago.tipo === 'Horas' ? `Horas (sus turnos del mes: ${pago.persona.horas} h)` : 'Clases dictadas'} id="planilla_cantidad" valor={pago.cantidad} alCambiar={ponerPago('cantidad')} decimales={pago.tipo === 'Horas' ? 1 : 0} min={0} obligatorio /> : null}
              <CampoNumero etiqueta="Monto (S/)" id="planilla_monto" valor={pago.monto} alCambiar={ponerPago('monto')} decimales={2} min={0} obligatorio
                ayuda={pago.tipo === 'Sueldo' && pago.persona.adelantos ? `Ya se descontaron ${soles(pago.persona.adelantos)} de adelantos.` : pago.tipo === 'Adelanto' ? 'Se descontará de lo que falta pagar este mes.' : null} />
              <Campo etiqueta="Nota (opcional)" id="planilla_nota" valor={pago.nota} alCambiar={ponerPago('nota')} maxLength={80} placeholder="Ej.: por cubrir el turno del sábado" />
              <div className="small text-muted mt-2"><i className="fas fa-cash-register me-1"></i>Sale del efectivo de la caja de hoy.</div>
            </Modal.Body>
            <Modal.Footer><BotonesGuardar alCancelar={() => setPago(null)} guardando={guardando} texto="Pagar" /></Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
