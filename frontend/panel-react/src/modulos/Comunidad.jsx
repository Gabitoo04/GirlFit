// =============================================
// GIRL FIT - Comunidad: "Trae a tu amiga" y Rachas y retos
// =============================================
// Ideas innovadoras elegidas por el usuario (25/11/2026) para que descarguen la app, vuelvan y traigan amigas:
//   - Canjear premio: recepción escribe el código del cupón que la socia muestra en su app y lo entrega (una vez).
//   - Retos y racha: el gimnasio arma los retos (visitas en el mes, racha de semanas o visitas en total) con su premio;
//     la racha cuenta semanas seguidas con N visitas. Ranking del mes.
//   - Trae a tu amiga: cuántos días gana cada una, y la lista de invitaciones (las mejores embajadoras arriba).
// Tiempo real: áreas 'comunidad' y 'cuentas'.
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Estado, FiltrosRapidos, NombrePersona } from '../componentes/Ui.jsx';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { api, fecha, soles } from '../nucleo/api';
import { confirmar, error, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Comunidad.css';

const TIPO_TEXTO = { visitas_mes: 'visitas en el mes', racha_semanas: 'semanas de racha', visitas_total: 'visitas en total' };
const VACIO = { nombre: '', tipo: 'visitas_mes', meta: '12', premio: '', dias_canje: '30', activo: true };

export default function Comunidad({ sesion, ir }) {
  const [pestana, setPestana] = useState('canjear');
  const [premios, setPremios] = useState(null);
  const [retos, setRetos] = useState(null);
  const [referidos, setReferidos] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [canjeando, setCanjeando] = useState(false);
  const [editando, setEditando] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [diasSemana, setDiasSemana] = useState('');
  const [cfgAmiga, setCfgAmiga] = useState(null);
  const [pases, setPases] = useState(null);
  const [buscarPase, setBuscarPase] = useState('');
  const [cfgPase, setCfgPase] = useState(null);

  const cargar = useCallback(async () => {
    try {
      const [p, r, f, ps] = await Promise.all([api('/api/comunidad/premios'), api('/api/comunidad/retos'), api('/api/comunidad/referidos'), api('/api/comunidad/pases')]);
      setPremios(p); setRetos(r); setReferidos(f); setPases(ps);
      setCfgPase(c => c || { activo: ps.config.activo, descuento: String(ps.config.descuento) });
      setDiasSemana(d => d || String(r.config.visitas_semana));
      setCfgAmiga(c => c || { activo: f.config.activo, dias_invita: String(f.config.dias_invita), dias_amiga: String(f.config.dias_amiga) });
    } catch (e) { toast(e.message || 'No se pudo cargar Comunidad', 'error'); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['comunidad', 'cuentas'], cargar);

  const disponibles = (premios || []).filter(p => p.estado === 'Disponible');
  const listaPases = (pases ? pases.filas : []).filter(p => !buscarPase.trim() || p.documento.startsWith(buscarPase.trim()) || p.nombre.toLowerCase().includes(buscarPase.trim().toLowerCase()));
  const pagPases = usePaginaLocal(listaPases);
  async function usarPase(p) {
    if (!(await confirmar({ icono: 'question', titulo: 'Registrar ingreso', texto: `¿Verificaste el DNI ${p.documento} de ${p.nombre}? El pase vale una sola vez.`, boton: 'Sí, entra' }))) return;
    try { await api(`/api/comunidad/pases/${p.id}/usar`, { metodo: 'POST' }); toast(`Bienvenida, ${p.nombre.split(' ')[0]}: ingreso registrado`); cargar(); } catch (e) { error('No se pudo', e.message); }
  }
  async function guardarPase() {
    try { await api('/api/comunidad/pases/config', { metodo: 'PUT', cuerpo: cfgPase }); toast('Pase de invitada actualizado'); cargar(); } catch (e) { error('No se guardó', e.message); }
  }
  const pagPremios = usePaginaLocal(premios);
  const pagReferidos = usePaginaLocal(referidos && referidos.filas);

  async function canjear(c = codigo) {
    if (!String(c).trim()) return toast('Escribe el código del cupón', 'warning');
    const p = (premios || []).find(x => x.codigo === String(c).trim().toUpperCase());
    if (p && !(await confirmar({ icono: 'question', titulo: 'Entregar premio', texto: `${p.premio} para ${p.cliente}. ¿Lo entregas ahora?`, boton: 'Sí, entregado' }))) return;
    setCanjeando(true);
    try {
      const r = await api('/api/comunidad/premios/canjear', { metodo: 'POST', cuerpo: { codigo: c } });
      toast(`Entregado: ${r.premio} a ${r.cliente}`);
      setCodigo('');
      cargar();
    } catch (e) { error('No se puede canjear', e.message); }
    setCanjeando(false);
  }

  function abrir(r) {
    setEditando(r ? { id: r.id, nombre: r.nombre, tipo: r.tipo, meta: String(r.meta), premio: r.premio, dias_canje: String(r.dias_canje), activo: r.estado === 'Activo' } : { ...VACIO });
  }
  const poner = (campo) => (v) => setEditando(e => ({ ...e, [campo]: v }));
  async function guardarReto(ev) {
    ev.preventDefault();
    setGuardando(true);
    try {
      const cuerpo = { nombre: editando.nombre, tipo: editando.tipo, meta: editando.meta, premio: editando.premio, dias_canje: editando.dias_canje, estado: editando.activo ? 'Activo' : 'Inactivo' };
      await api(editando.id ? `/api/comunidad/retos/${editando.id}` : '/api/comunidad/retos', { metodo: editando.id ? 'PUT' : 'POST', cuerpo });
      toast(editando.id ? 'Reto actualizado' : 'Reto creado');
      setEditando(null);
      cargar();
    } catch (e) { error('No se guardó', e.message); }
    setGuardando(false);
  }
  async function estadoReto(r) {
    const estado = r.estado === 'Activo' ? 'Inactivo' : 'Activo';
    try { await api(`/api/comunidad/retos/${r.id}/estado`, { metodo: 'PATCH', cuerpo: { estado } }); toast(estado === 'Activo' ? 'Reto activado: ya cuenta en la app' : 'Reto pausado'); cargar(); } catch (e) { error('No se pudo', e.message); }
  }
  async function eliminarReto(r) {
    if (!(await confirmar({ icono: 'warning', titulo: 'Eliminar reto', texto: `"${r.nombre}" deja de aparecer en la app. Los cupones ya ganados siguen siendo válidos.`, boton: 'Sí, eliminar' }))) return;
    try { await api(`/api/comunidad/retos/${r.id}`, { metodo: 'DELETE' }); toast('Reto eliminado'); cargar(); } catch (e) { error('No se pudo', e.message); }
  }
  async function guardarRacha() {
    try { await api('/api/comunidad/retos/config', { metodo: 'PUT', cuerpo: { visitas_semana: diasSemana } }); toast('Racha actualizada'); cargar(); } catch (e) { error('No se guardó', e.message); }
  }
  async function guardarAmiga() {
    try { await api('/api/comunidad/referidos/config', { metodo: 'PUT', cuerpo: cfgAmiga }); toast('"Trae a tu amiga" actualizado'); cargar(); } catch (e) { error('No se guardó', e.message); }
  }

  const activos = retos ? retos.retos.filter(r => r.estado === 'Activo').length : 0;
  return (
    <Pagina titulo="Comunidad" icono="fa-heart" sesion={sesion} ir={ir}
      ayuda="Premios por constancia y días gratis por traer amigas: lo que hace que vuelvan y recomienden el gimnasio.">
      <div className="mb-3" id="com-pestanas">
        <FiltrosRapidos valor={pestana} alCambiar={setPestana} opciones={[
          { id: 'canjear', texto: 'Canjear premio', n: premios ? disponibles.length : undefined, tipo: disponibles.length ? 'aviso' : '' },
          { id: 'retos', texto: 'Retos y racha', n: retos ? activos : undefined },
          { id: 'amigas', texto: 'Trae a tu amiga', n: referidos ? referidos.resumen.inscritas : undefined },
          { id: 'pases', texto: 'Pases de invitada', n: pases ? pases.resumen.hoy : undefined, tipo: pases && pases.resumen.hoy ? 'aviso' : '' }
        ]} />
      </div>

      {/* ---------- Canjear premio ---------- */}
      <div hidden={pestana !== 'canjear'}>
        <div className="com-tarjeta mb-3">
          <form className="d-flex flex-wrap align-items-end gap-2" onSubmit={(e) => { e.preventDefault(); canjear(); }}>
            <div className="flex-grow-1" style={{ maxWidth: 360 }}>
              <label className="form-label fw-bold" htmlFor="com_codigo">Código del cupón</label>
              <input id="com_codigo" className="form-control form-control-lg text-uppercase com-codigo" maxLength={10} autoComplete="off" placeholder="GF7K2Q9M"
                value={codigo} onChange={e => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            </div>
            <button type="submit" className="btn btn-gym btn-lg fw-bold" disabled={canjeando} id="com_canjear"><i className="fas fa-gift me-2"></i>Entregar premio</button>
          </form>
          <small className="text-muted d-block mt-2">La socia muestra el cupón en su app (Comunidad → Mis premios). Cada código vale una sola vez.</small>
        </div>
        <div className="com-tarjeta">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead><tr><th>Socia</th><th>Premio</th><th>Código</th><th>Ganado</th><th>Estado</th><th></th></tr></thead>
              <tbody id="tabla-premios">
                {premios === null ? <tr><td colSpan={6}><span className="gf-hueso d-block" style={{ height: 40 }}></span></td></tr>
                  : !premios.length ? <tr><td colSpan={6} className="text-center text-muted py-4">Todavía nadie ganó un premio. Activa un reto en "Retos y racha".</td></tr>
                    : pagPremios.filas.map(p => (
                      <tr key={p.id}>
                        <td><NombrePersona nombre={p.cliente} /><div className="small text-muted">DNI {p.documento || 'S/D'}</div></td>
                        <td><b>{p.premio}</b><div className="small text-muted">{p.reto}</div></td>
                        <td className="text-nowrap"><code className="com-cupon">{p.codigo}</code></td>
                        <td className="small text-nowrap">{fecha(p.ganado)}{p.vence ? <div className="text-muted">vence {fecha(p.vence)}</div> : null}</td>
                        <td>{p.estado === 'Canjeado' ? <><Estado tipo="ok">Entregado</Estado><div className="small text-muted">{fecha(p.canjeado)}{p.canjeado_por ? ` · ${p.canjeado_por}` : ''}</div></>
                          : p.vencido ? <Estado tipo="neutro">Venció</Estado> : <Estado tipo="aviso">Por entregar</Estado>}</td>
                        <td className="text-end">{p.estado === 'Disponible' && !p.vencido ? <AccionesFila acciones={[{ texto: 'Entregar', icono: 'fa-gift', clase: 'btn-gym fw-bold', onClick: () => canjear(p.codigo) }]} /> : null}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          <ControlesPagina lista={pagPremios} />
        </div>
      </div>

      {/* ---------- Retos y racha ---------- */}
      <div hidden={pestana !== 'retos'}>
        <div className="com-fila mb-3">
          <div className="com-tarjeta">
            <b>Racha</b>
            <p className="small text-muted mb-2">Cuenta las semanas seguidas (lunes a domingo) en que la socia vino al menos estas veces. Descansar entre días no la corta; faltar una semana entera, sí. Las semanas con la membresía congelada no cuentan.</p>
            <div className="d-flex align-items-end gap-2">
              <CampoNumero etiqueta="Visitas por semana" id="com_visitas_semana" valor={diasSemana} alCambiar={setDiasSemana} min={1} max={7} clase="mb-0" />
              <button type="button" className="btn btn-outline-dark fw-bold" onClick={guardarRacha}>Guardar</button>
            </div>
          </div>
          <div className="com-tarjeta">
            <b>Las que más vinieron este mes</b>
            {retos && retos.ranking.length ? (
              <ol className="com-ranking mb-0">{retos.ranking.map((r, i) => <li key={r.id}><span className="com-puesto">{i + 1}</span><span className="flex-grow-1">{r.nombre}</span><b>{r.visitas}</b></li>)}</ol>
            ) : <p className="small text-muted mb-0 mt-2">Aún no hay asistencias este mes.</p>}
          </div>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
          <p className="small text-muted mb-0 flex-grow-1">Al cumplir un reto activo, la socia gana un cupón en su app. Visitas del mes: se puede ganar cada mes. Racha: una vez por racha. Visitas en total: una sola vez.</p>
          <button type="button" className="btn btn-gym fw-bold" id="btn-nuevo-reto" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Nuevo reto</button>
        </div>
        <div className="com-retos" id="tabla-retos">
          {(retos ? retos.retos : []).map(r => (
            <article key={r.id} className={`com-reto${r.estado !== 'Activo' ? ' apagado' : ''}`} data-reto={r.id}>
              <div className="d-flex align-items-start gap-2"><b className="flex-grow-1">{r.nombre}</b>{r.estado === 'Activo' ? <Estado tipo="ok">Activo</Estado> : <Estado tipo="neutro">Pausado</Estado>}</div>
              <div className="small">Meta: <b>{r.meta} {TIPO_TEXTO[r.tipo]}</b></div>
              <div className="com-premio"><i className="fas fa-gift me-1"></i>{r.premio}</div>
              <div className="small text-muted">{r.ganados} ganado(s) · {r.canjeados} entregado(s) · se canjea en {r.dias_canje} días</div>
              <AccionesFila acciones={[{ texto: 'Editar', icono: 'fa-pen', onClick: () => abrir(r) }]}
                menu={[{ texto: r.estado === 'Activo' ? 'Pausar' : 'Activar', icono: r.estado === 'Activo' ? 'fa-pause' : 'fa-play', onClick: () => estadoReto(r) },
                  { separador: true }, { texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminarReto(r) }]} />
            </article>
          ))}
        </div>
      </div>

      {/* ---------- Trae a tu amiga ---------- */}
      <div hidden={pestana !== 'amigas'}>
        <div className="com-fila mb-3">
          <div className="com-tarjeta">
            <b>Días de regalo</b>
            <p className="small text-muted mb-2">Cuando una amiga se inscribe con el código de una socia y paga, las dos ganan estos días. Si se anula ese pago, se quitan. Si la que invitó no tiene membresía vigente, los días se suman a su próxima.</p>
            {cfgAmiga ? (
              <>
                <div className="row g-2">
                  <div className="col-6"><CampoNumero etiqueta="Para quien invita" id="com_dias_invita" valor={cfgAmiga.dias_invita} alCambiar={(v) => setCfgAmiga(c => ({ ...c, dias_invita: v }))} min={0} max={60} clase="mb-1" /></div>
                  <div className="col-6"><CampoNumero etiqueta="Para la amiga" id="com_dias_amiga" valor={cfgAmiga.dias_amiga} alCambiar={(v) => setCfgAmiga(c => ({ ...c, dias_amiga: v }))} min={0} max={60} clase="mb-1" /></div>
                </div>
                <div className="d-flex align-items-center gap-3 mt-2">
                  <div className="form-check mb-0"><input className="form-check-input" type="checkbox" id="com_amiga_activo" checked={cfgAmiga.activo} onChange={e => setCfgAmiga(c => ({ ...c, activo: e.target.checked }))} /><label className="form-check-label" htmlFor="com_amiga_activo">Activo</label></div>
                  <button type="button" className="btn btn-outline-dark fw-bold ms-auto" onClick={guardarAmiga}>Guardar</button>
                </div>
              </>
            ) : null}
          </div>
          <div className="com-tarjeta">
            <b>Resultados</b>
            {referidos ? (
              <>
                <div className="com-cifras"><div><span>Amigas inscritas</span><b>{referidos.resumen.inscritas}</b></div><div><span>Lo que pagaron</span><b>{soles(referidos.resumen.ingresos)}</b></div></div>
                {referidos.resumen.mejores.length ? <><div className="small fw-bold mt-2">Las que más amigas trajeron</div>
                  <ol className="com-ranking mb-0">{referidos.resumen.mejores.map((m, i) => <li key={i}><span className="com-puesto">{i + 1}</span><span className="flex-grow-1">{m.nombre}</span><b>{m.n}</b></li>)}</ol></> : null}
              </>
            ) : null}
          </div>
        </div>
        <div className="com-tarjeta">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead><tr><th>Fecha</th><th>Invitó</th><th>Amiga</th><th>Días</th><th>Estado</th></tr></thead>
              <tbody id="tabla-referidos">
                {referidos === null ? <tr><td colSpan={5}><span className="gf-hueso d-block" style={{ height: 40 }}></span></td></tr>
                  : !referidos.filas.length ? <tr><td colSpan={5} className="text-center text-muted py-4">Todavía nadie se inscribió con el código de una amiga.</td></tr>
                    : pagReferidos.filas.map(f => (
                      <tr key={f.id}>
                        <td className="small text-nowrap">{fecha(f.fecha)}</td>
                        <td><NombrePersona nombre={f.invito} /><div className="small text-muted">DNI {f.invito_dni || 'S/D'}</div></td>
                        <td><NombrePersona nombre={f.amiga} /><div className="small text-muted">{f.comprobante || ''}{f.monto !== null ? ` · ${soles(f.monto)}` : ''}</div></td>
                        <td className="small">+{f.dias_referidora} / +{f.dias_referida}{f.como === 'A favor' ? <div className="text-muted">a favor (sin membresía vigente)</div> : null}</td>
                        <td>{f.estado === 'Otorgado' ? <Estado tipo="ok">Días entregados</Estado> : f.estado === 'Anulado' ? <Estado tipo="error">Anulado</Estado> : <Estado tipo="aviso">Esperando el pago</Estado>}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          <ControlesPagina lista={pagReferidos} />
        </div>
      </div>

      {/* ---------- Pases de invitada ---------- */}
      <div hidden={pestana !== 'pases'}>
        <div className="com-fila mb-3">
          <div className="com-tarjeta">
            <b>Cómo funciona</b>
            <p className="small text-muted mb-2">Quien todavía no es socia pide en la web un día gratis (con su correo verificado, uno por persona) y elige el día. Ese día la buscas aquí por su DNI y registras su ingreso. Al día siguiente le llega un correo con este descuento para inscribirse en las siguientes 48 horas; sale solo al inscribirse con su DNI.</p>
            {cfgPase ? (
              <div className="d-flex align-items-end gap-2 flex-wrap">
                <CampoNumero etiqueta="Descuento para inscribirse (S/)" id="com_pase_descuento" valor={cfgPase.descuento} alCambiar={(v) => setCfgPase(c => ({ ...c, descuento: v }))} decimales={2} min={0} clase="mb-0" />
                <div className="form-check mb-2"><input className="form-check-input" type="checkbox" id="com_pase_activo" checked={cfgPase.activo} onChange={e => setCfgPase(c => ({ ...c, activo: e.target.checked }))} /><label className="form-check-label" htmlFor="com_pase_activo">Activo en la web</label></div>
                <button type="button" className="btn btn-outline-dark fw-bold" onClick={guardarPase}>Guardar</button>
              </div>
            ) : null}
          </div>
          <div className="com-tarjeta">
            <b>Resultados</b>
            {pases ? <div className="com-cifras"><div><span>Vienen hoy</span><b>{pases.resumen.hoy}</b></div><div><span>Próximos días</span><b>{pases.resumen.proximos}</b></div>
              <div><span>Vinieron</span><b>{pases.resumen.vinieron}</b></div><div><span>Se inscribieron</span><b>{pases.resumen.inscritas}</b></div></div> : null}
          </div>
        </div>
        <div className="com-tarjeta">
          <input className="form-control mb-2" style={{ maxWidth: 360 }} id="com_buscar_pase" inputMode="search" placeholder="Buscar por DNI o nombre" value={buscarPase} onChange={e => setBuscarPase(e.target.value)} />
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead><tr><th>Invitada</th><th>Día</th><th>Contacto</th><th>Estado</th><th></th></tr></thead>
              <tbody id="tabla-pases">
                {pases === null ? <tr><td colSpan={5}><span className="gf-hueso d-block" style={{ height: 40 }}></span></td></tr>
                  : !listaPases.length ? <tr><td colSpan={5} className="text-center text-muted py-4">{buscarPase ? 'Nadie con ese DNI o nombre pidió un pase.' : 'Todavía nadie pidió un pase de invitada.'}</td></tr>
                    : pagPases.filas.map(p => (
                      <tr key={p.id} data-pase={p.id}>
                        <td><NombrePersona nombre={p.nombre} /><div className="small text-muted">DNI {p.documento}</div></td>
                        <td className="small text-nowrap">{p.es_hoy ? <b>Hoy</b> : fecha(p.fecha_visita)}</td>
                        <td className="small">{p.telefono}<div className="text-muted">{p.correo}</div></td>
                        <td>{p.estado === 'Usado' ? <><Estado tipo="ok">Vino</Estado><div className="small text-muted">{fecha(p.usado_en)}{p.inscrita ? ' · se inscribió' : p.oferta_hasta ? ` · oferta hasta ${fecha(p.oferta_hasta)}` : ''}</div></>
                          : p.estado === 'Vencido' ? <Estado tipo="neutro">No vino</Estado> : p.estado === 'Cancelado' ? <Estado tipo="error">Cancelado</Estado>
                            : p.es_hoy ? <Estado tipo="aviso">Viene hoy</Estado> : <Estado tipo="info">Reservado</Estado>}</td>
                        <td className="text-end">{p.estado === 'Reservado' && p.es_hoy ? <AccionesFila acciones={[{ texto: 'Registrar ingreso', icono: 'fa-door-open', clase: 'btn-gym fw-bold', onClick: () => usarPase(p) }]} /> : null}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          <ControlesPagina lista={pagPases} />
        </div>
      </div>

      <Modal show={!!editando} onHide={() => setEditando(null)} centered>
        {editando ? (
          <form onSubmit={guardarReto} noValidate>
            <Modal.Header closeButton><Modal.Title as="h5">{editando.id ? 'Editar reto' : 'Nuevo reto'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <Campo etiqueta="Nombre del reto" id="reto_nombre" valor={editando.nombre} alCambiar={poner('nombre')} obligatorio maxLength={100} placeholder="Ej.: 12 visitas en el mes" />
              <label className="form-label" htmlFor="reto_tipo">Tipo</label>
              <select id="reto_tipo" className="form-select mb-2" value={editando.tipo} onChange={e => poner('tipo')(e.target.value)}>
                <option value="visitas_mes">Visitas en el mes (se gana cada mes)</option>
                <option value="racha_semanas">Racha de semanas (una vez por racha)</option>
                <option value="visitas_total">Visitas en total (una sola vez)</option>
              </select>
              <div className="row g-2">
                <div className="col-6"><CampoNumero etiqueta={`Meta (${TIPO_TEXTO[editando.tipo]})`} id="reto_meta" valor={editando.meta} alCambiar={poner('meta')} min={1} obligatorio /></div>
                <div className="col-6"><CampoNumero etiqueta="Días para canjear" id="reto_dias" valor={editando.dias_canje} alCambiar={poner('dias_canje')} min={1} max={365} /></div>
              </div>
              <Campo etiqueta="Premio" id="reto_premio" valor={editando.premio} alCambiar={poner('premio')} obligatorio maxLength={150} placeholder="Ej.: Shaker GIRL FIT o 10% en la tienda" />
              <div className="form-check mt-2"><input className="form-check-input" type="checkbox" id="reto_activo" checked={editando.activo} onChange={e => poner('activo')(e.target.checked)} /><label className="form-check-label" htmlFor="reto_activo">Activo (se ve en la app y cuenta las visitas)</label></div>
            </Modal.Body>
            <Modal.Footer><BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} /></Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
