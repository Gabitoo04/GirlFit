// =============================================
// GIRL FIT - Módulo Configuración del Sistema
// =============================================
// Migrado de frontend/panel/js/configuracion.js y frontend/panel/js/equipos.js (misma API y mismos mensajes).
//   - Apariencia (modo claro u oscuro), datos del gimnasio, comprobantes (serie de la nota de venta y boletas
//     electrónicas) y el estado de la facturación electrónica
//   - Equipos autorizados para el panel (solo el Administrador; el servidor responde 403 a otros perfiles)
//   - Diseño del prototipo: secciones a la izquierda y la elegida a la derecha. La facturación electrónica solo aparece
//     si está activada (el gimnasio emite solo notas de venta).
import { useCallback, useEffect, useState } from 'react';
import './Configuracion.css';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { AccionesFila, Estado, FilaVacia, NombrePersona, FilasCargando } from '../componentes/Ui.jsx';
import { api, soles } from '../nucleo/api';
import { confirmar, error, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';

// ---------- Facturación ----------
const FACT_MODOS = {
  desactivado: ['Desactivada', 'bg-secondary', 'No se emiten boletas electrónicas: cada pago lleva solo su nota de venta. Se activan en Configuración → Comprobantes.'],
  pruebas: ['Modo pruebas', 'bg-warning text-dark', 'Las boletas son de prueba: no llegan a SUNAT ni tienen validez. Sirve para revisar que todo funcione antes de usarlas de verdad.'],
  produccion: ['Producción', 'bg-success', 'Cada pago cobrado genera su boleta electrónica real en SUNAT.']
};
const FACT_ESTADOS = { Pendiente: 'bg-secondary', Enviado: 'bg-info text-dark', Aceptado: 'bg-success', Rechazado: 'bg-danger', Error: 'bg-warning text-dark' };

// ---------- Equipos ----------
const ESTADOS_EQUIPO = { Activo: 'ok', Pendiente: 'aviso', Revocado: 'neutro' };
const navegador = (ua) => {
  const t = String(ua || '');
  const sistema = /Android/i.test(t) ? 'Android' : /iPhone|iPad/i.test(t) ? 'iPhone' : /Windows/i.test(t) ? 'Windows' : /Mac/i.test(t) ? 'Mac' : '';
  const nav = /Edg\//.test(t) ? 'Edge' : /SamsungBrowser/.test(t) ? 'Samsung Internet' : /Chrome\//.test(t) ? 'Chrome' : /Firefox\//.test(t) ? 'Firefox' : /Safari\//.test(t) ? 'Safari' : '';
  return [nav, sistema].filter(Boolean).join(' · ');
};

const VACIA_EMPRESA = { nombre_comercial: '', ciudad: '', publico: 'mujeres', razon_social: '', ruc: '', telefono: '', direccion: '', correo: '', ejemplo: false };
const etiqueta = (id, texto) => <label className="form-label small fw-bold mb-1" htmlFor={id}>{texto}</label>;

export default function Configuracion({ sesion, ir }) {
  const [seccion, setSeccion] = useState('empresa');
  // ---------- Apariencia ----------
  const [oscuro, setOscuro] = useState(() => document.documentElement.classList.contains('dark-theme'));
  const cambiarTema = () => {
    const nuevo = !document.documentElement.classList.contains('dark-theme');
    document.documentElement.classList.toggle('dark-theme', nuevo);
    document.body.classList.toggle('dark-theme', nuevo);
    try { localStorage.setItem('girlfit_theme', nuevo ? 'dark' : 'light'); } catch (e) { /* sin almacenamiento */ }
    setOscuro(nuevo);
  };

  // ---------- Datos del gimnasio ----------
  const [empresa, setEmpresa] = useState(VACIA_EMPRESA);
  const [guardandoEmp, setGuardandoEmp] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const e = await api('/api/empresa');
        setEmpresa({ nombre_comercial: e.nombre_comercial || '', ciudad: e.ciudad || '', publico: e.publico || 'mujeres', razon_social: e.razon_social || '', ruc: e.ruc || '', telefono: e.telefono || '', direccion: e.direccion || '', correo: e.correo || '', ejemplo: !!e.ejemplo });
      } catch (err) { /* sin permiso o sin conexión: el formulario queda vacío */ }
    })();
  }, []);
  const ponerEmp = (campo) => (valor) => setEmpresa(e => ({ ...e, [campo]: valor }));

  async function guardarEmpresa(ev) {
    ev.preventDefault();
    setGuardandoEmp(true);
    try {
      await api('/api/empresa', { metodo: 'PUT', cuerpo: { nombre_comercial: empresa.nombre_comercial, ciudad: empresa.ciudad, publico: empresa.publico, razon_social: empresa.razon_social, ruc: empresa.ruc, telefono: empresa.telefono, direccion: empresa.direccion, correo: empresa.correo } });
      setEmpresa(e => ({ ...e, ejemplo: false }));
      toast('Datos del gimnasio guardados');
    } catch (e) { Swal.fire('Revisa los datos', e.message || 'No se pudo guardar', 'warning'); }
    setGuardandoEmp(false);
  }

  // ---------- Comprobantes (nota de venta y boletas electrónicas) ----------
  const [comp, setComp] = useState(null); // null = cargando o sin acceso
  const [guardandoComp, setGuardandoComp] = useState(false);
  useEffect(() => { api('/api/comprobantes').then(setComp).catch(() => setComp(null)); }, []);
  const ponerNota = (v) => setComp(c => ({ ...c, nota_serie: v.toUpperCase().replace(/[^A-Z0-9]/g, '') }));
  const ponerBol = (campo) => (v) => setComp(c => ({ ...c, boleta: { ...c.boleta, [campo]: campo.startsWith('serie') ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : v } }));

  async function guardarComprobantes(ev) {
    ev.preventDefault();
    const b = comp.boleta;
    if (b.modo === 'produccion') {
      const si = await confirmar({ titulo: '¿Emitir boletas reales en SUNAT?', html: `Desde el <b>${escaparHTML(b.desde.split('-').reverse().join('/'))}</b>, cada pago cobrado generará una boleta electrónica real con el RUC del gimnasio.`, boton: 'Sí, activar' });
      if (!si) return;
    }
    setGuardandoComp(true);
    try {
      const r = await api('/api/comprobantes', { metodo: 'PUT', cuerpo: { nota_serie: comp.nota_serie, boleta: { ...b, primer_numero: Number(b.primer_numero), igv: Number(b.igv), dias_canje: Number(b.dias_canje) } } });
      setComp(c => ({ ...c, nota_serie: r.nota_serie }));
      toast('Comprobantes guardados');
      cargarFacturacion();
    } catch (e) { Swal.fire('Revisa los datos', e.message || 'No se pudo guardar', 'warning'); }
    setGuardandoComp(false);
  }

  // ---------- Facturación electrónica ----------
  const [fact, setFact] = useState(null); // null = cargando, false = sin acceso
  const [enviando, setEnviando] = useState(false);
  const cargarFacturacion = useCallback(async () => {
    try { setFact(await api('/api/facturacion')); } catch (e) { setFact(false); }
  }, []);
  useEffect(() => { cargarFacturacion(); }, [cargarFacturacion]);

  async function procesar() {
    setEnviando(true);
    try {
      const r = await api('/api/facturacion/procesar', { metodo: 'POST' });
      toast(r.error ? 'Error: ' + r.error : `Enviados: ${r.enviados || 0} · Aceptados: ${r.aceptados || 0}${r.errores ? ' · Con error: ' + r.errores : ''}`, r.error || r.errores ? 'warning' : 'success');
      cargarFacturacion();
    } catch (e) { Swal.fire('No se pudo enviar', e.message || 'Intenta de nuevo', 'warning'); }
    setEnviando(false);
  }

  // ---------- PIN de anulación (solo el Administrador lo ve) ----------
  const [pinHoy, setPinHoy] = useState(null); // null = sin acceso o cargando
  const [verPin, setVerPin] = useState(false);
  useEffect(() => { api('/api/seguridad/pin-anulacion').then(setPinHoy).catch(() => setPinHoy(null)); }, []);

  // ---------- Equipos autorizados ----------
  const [equipos, setEquipos] = useState(null); // { equipos, este } (null = cargando)
  const [fallaEq, setFallaEq] = useState('');
  const [sinEquipos, setSinEquipos] = useState(false); // 403: solo el Administrador ve esta tarjeta
  const cargarEquipos = useCallback(async () => {
    try {
      setEquipos(await api('/api/equipos'));
      setFallaEq('');
    } catch (e) {
      if (e.estado === 403) setSinEquipos(true);
      else setFallaEq(e.message || 'No se pudo cargar');
    }
  }, []);
  useEffect(() => { cargarEquipos(); }, [cargarEquipos]);
  useTiempoReal(['equipos'], cargarEquipos);

  async function autorizar() {
    const r = await Swal.fire({
      title: 'Autorizar un equipo', input: 'text', inputLabel: 'Nombre del equipo', inputPlaceholder: 'Ej.: Tablet recepción, Celular de Ana',
      inputAttributes: { maxlength: 80 }, showCancelButton: true, confirmButtonText: 'Generar código', cancelButtonText: 'Cancelar',
      preConfirm: async (nombre) => {
        try { return await api('/api/equipos', { metodo: 'POST', cuerpo: { nombre } }); } catch (e) { Swal.showValidationMessage(e.message || 'No se pudo generar'); return false; }
      }
    });
    if (!r.isConfirmed) return;
    const c = r.value;
    cargarEquipos();
    Swal.fire({
      title: 'Código de autorización',
      html: `<div style="font-size:2.2rem;font-weight:800;letter-spacing:.15em;color:#8A2F57;margin:.5rem 0">${escaparHTML(c.codigo)}</div>
        <p class="mb-1">Para <b>${escaparHTML(c.nombre)}</b>. Sirve <b>una sola vez</b> y vence en ${escaparHTML(c.vence_minutos)} minutos.</p>
        <p class="small text-muted mb-0"><b>Escríbelo en ese equipo</b> (no en esta laptop): abre allí la dirección del sistema y, cuando diga "Este equipo no está autorizado", escribe el código. Queda autorizado el equipo donde se escribe.</p>`,
      confirmButtonText: 'Listo'
    });
  }

  async function eliminarEquipo(e) {
    const si = await confirmar({ titulo: '¿Eliminar este equipo?', html: `<b>${escaparHTML(e.nombre)}</b> se quita de la lista y, si estaba autorizado, ya no podrá abrir el panel. Para volver a usarlo habrá que autorizarlo de nuevo.`, boton: 'Sí, eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/equipos/${e.id}/eliminar`, { metodo: 'DELETE' });
      toast('Equipo eliminado');
      cargarEquipos();
    } catch (err) { error('No se pudo', err.message || 'Intenta de nuevo'); }
  }

  async function revocarEquipo(e) {
    const si = await confirmar({ titulo: '¿Quitar el acceso a este equipo?', html: `<b>${escaparHTML(e.nombre)}</b> ya no podrá abrir el panel. Seguirá en la lista como Revocado.`, boton: 'Sí, quitar acceso', peligro: true });
    if (!si) return;
    try {
      await api(`/api/equipos/${e.id}`, { metodo: 'DELETE' });
      toast('Autorización quitada');
      cargarEquipos();
    } catch (err) { error('No se pudo', err.message || 'Intenta de nuevo'); }
  }

  // Facturación: textos y resumen ya calculados
  let factVista = null;
  if (fact) {
    const [nombre, clase, texto] = FACT_MODOS[fact.modo] || [fact.modo, 'bg-danger', ''];
    const resumen = {};
    fact.resumen.filter(r => r.modo === (fact.modo === 'desactivado' ? r.modo : fact.modo)).forEach(r => { resumen[r.estado] = (resumen[r.estado] || 0) + r.cantidad; });
    factVista = {
      nombre, clase, resumen,
      explicacion: texto + (fact.activo ? ` Desde el ${fact.desde.split('-').reverse().join('/')}.` : '')
    };
  }

  // Secciones (prototipo): la facturación electrónica solo si está activada; los equipos solo para el Administrador
  const SECCIONES = [['empresa', 'fa-building', 'Datos del gimnasio'], ...(comp ? [['comprobantes', 'fa-receipt', 'Comprobantes']] : []), ...(sinEquipos ? [] : [['equipos', 'fa-laptop-house', 'Equipos autorizados']]), ...(pinHoy ? [['pin', 'fa-lock', 'PIN de anulación']] : []),
    ...(fact && fact.activo ? [['facturacion', 'fa-file-invoice', 'Comprobantes electrónicos']] : []), ['apariencia', 'fa-paint-roller', 'Apariencia']];
  return (
    <Pagina titulo="Configuración" icono="fa-cog" sesion={sesion} ir={ir}>
      <div className="cfg">
        <nav className="cfg-nav" aria-label="Secciones">
          {SECCIONES.map(([id, icono, texto]) => (
            <button key={id} type="button" data-seccion={id} className={seccion === id ? 'activo' : ''} aria-current={seccion === id ? 'page' : undefined} onClick={() => setSeccion(id)}>
              <i className={`fas ${icono}`}></i>{texto}{id === 'empresa' && empresa.ejemplo ? <span className="cfg-punto" title="Faltan completar"></span> : null}
            </button>
          ))}
        </nav>
        <div className="cfg-cuerpo">
      <div className="row">
        {empresa.ejemplo ? (
          <div className="col-12">
            <div className="alert alert-danger fw-bold" id="empresa-ejemplo-aviso" role="alert"><i className="fas fa-exclamation-triangle me-2"></i>Estos datos salen en los comprobantes: complétalos antes de usar el sistema.</div>
          </div>
        ) : null}
        {/* Datos del negocio (razón social, RUC...) */}
        <div className="col-12 mb-4" hidden={seccion !== 'empresa'}>
          <div className="cfg-tarjeta">
            <div className="card-body p-4">
              <h5 className="fw-bold mb-3"><i className="fas fa-building" style={{ color: 'var(--gf-pink)' }}></i> Datos del Gimnasio {empresa.ejemplo ? <span className="badge bg-warning text-dark ms-2" id="empresa-ejemplo">Datos de ejemplo</span> : null}</h5>
                            <p className="text-muted small mb-3">Salen en la web, la app, los correos, los comprobantes, los PDF de inscripción y el Libro de Reclamaciones. Todos los campos son obligatorios.</p>
              <form id="formEmpresa" onSubmit={guardarEmpresa}>
                <div className="row g-2">
                  <div className="col-md-7">
                    {etiqueta('emp_nombre', 'Nombre del gimnasio (el que ve la gente) *')}
                    <Campo id="emp_nombre" valor={empresa.nombre_comercial} alCambiar={ponerEmp('nombre_comercial')} obligatorio maxLength={40} placeholder="Ej.: GIRL FIT" />
                  </div>
                  <div className="col-md-5">
                    {etiqueta('emp_ciudad', 'Ciudad *')}
                    <Campo id="emp_ciudad" valor={empresa.ciudad} alCambiar={ponerEmp('ciudad')} obligatorio maxLength={60} placeholder="Ej.: Chiclayo" />
                  </div>
                </div>
                <Selector etiqueta={<span className="small fw-bold">Público *</span>} id="emp_publico" valor={empresa.publico} alCambiar={ponerEmp('publico')}
                  opciones={[{ valor: 'mujeres', texto: 'Solo mujeres' }, { valor: 'mixto', texto: 'Mixto (mujeres y hombres)' }]} />
                <p className="small text-muted mt-n1 mb-2">Cambia lo que dice la web («solo para mujeres»), la cláusula 2 de los términos y los PDF.</p>
                {etiqueta('emp_razon', 'Razón social (como figura en SUNAT) *')}
                <Campo id="emp_razon" valor={empresa.razon_social} alCambiar={ponerEmp('razon_social')} obligatorio maxLength={150} placeholder="Ej.: GIRL FIT S.A.C." />
                <div className="row g-2">
                  <div className="col-md-5">
                    {etiqueta('emp_ruc', 'RUC *')}
                    <Campo id="emp_ruc" valor={empresa.ruc} alCambiar={ponerEmp('ruc')} obligatorio maxLength={11} inputMode="numeric" solo="digitos" placeholder="Ej.: 20123456789 (11 números)" />
                  </div>
                  <div className="col-md-7">
                    {etiqueta('emp_tel', 'Teléfono *')}
                    <Campo id="emp_tel" valor={empresa.telefono} alCambiar={ponerEmp('telefono')} obligatorio maxLength={30} inputMode="tel" solo="telefono" placeholder="Ej.: +51 987 654 321" />
                  </div>
                </div>
                {etiqueta('emp_dir', 'Dirección del local *')}
                <Campo id="emp_dir" valor={empresa.direccion} alCambiar={ponerEmp('direccion')} obligatorio maxLength={255} placeholder="Ej.: Av. Principal 123, Lima" />
                {etiqueta('emp_correo', 'Correo de contacto *')}
                <Campo id="emp_correo" tipo="email" valor={empresa.correo} alCambiar={ponerEmp('correo')} obligatorio maxLength={150} placeholder="Ej.: contacto@girlfit.com" clase="mb-3" />
                <button type="submit" className="btn btn-gym fw-bold" id="emp_guardar" disabled={guardandoEmp}><i className="fas fa-save me-2"></i> Guardar datos</button>
              </form>
            </div>
          </div>
        </div>

        {/* Comprobantes: serie de la nota de venta y boletas electrónicas */}
        {comp ? (
          <div className="col-12 mb-4" hidden={seccion !== 'comprobantes'}>
            <div className="cfg-tarjeta">
              <div className="card-body p-4">
                <h5 className="fw-bold mb-3"><i className="fas fa-receipt" style={{ color: 'var(--gf-pink)' }}></i> Comprobantes</h5>
                <form id="formComprobantes" onSubmit={guardarComprobantes}>
                  <h6 className="fw-bold">Nota de venta</h6>
                  <p className="text-muted small mb-2">Cada pago lleva su nota de venta. Las que ya se dieron no cambian.</p>
                  <div className="row g-2 align-items-end mb-3">
                    <div className="col-6 col-md-3">
                      {etiqueta('comp_nota', 'Serie *')}
                      <Campo id="comp_nota" valor={comp.nota_serie} alCambiar={ponerNota} obligatorio maxLength={4} placeholder="NV" clase="" />
                    </div>
                    <div className="col-6 col-md-9 small text-muted pb-2" id="comp_nota_ejemplo">Se verá así: <b>{(comp.nota_serie || 'NV')}-000123</b></div>
                  </div>

                  <h6 className="fw-bold">Boletas y facturas electrónicas (SUNAT)</h6>
                  <p className="text-muted small mb-2">Cada pago siempre lleva su nota de venta. Encendidas, la nota se canjea por boleta o factura cuando la clienta la pide (en Pagos, menú ⋮) o se emite sola, según elijas. Antes, quien instala el sistema debe conectar el proveedor de boletas (Nubefact).</p>
                  <div className="row g-2">
                    <div className="col-md-6">
                      <Selector etiqueta="Estado" id="comp_modo" valor={comp.boleta.modo} alCambiar={ponerBol('modo')}
                        opciones={[{ valor: 'desactivado', texto: 'Apagadas' }, { valor: 'pruebas', texto: 'En pruebas (no llegan a SUNAT)' }, { valor: 'produccion', texto: 'En producción (boletas reales)' }]} />
                    </div>
                    {comp.boleta.modo === 'desactivado' ? null : (
                      <>
                        <div className="col-md-6"><Campo etiqueta="Emitir desde el *" id="comp_desde" tipo="date" valor={comp.boleta.desde} alCambiar={ponerBol('desde')} obligatorio /></div>
                        <div className="col-6 col-md-3"><Campo etiqueta="Serie de boletas *" id="comp_serie_b" valor={comp.boleta.serie_boleta} alCambiar={ponerBol('serie_boleta')} obligatorio maxLength={4} placeholder="B001" /></div>
                        <div className="col-6 col-md-3"><Campo etiqueta="Serie de notas de crédito *" id="comp_serie_n" valor={comp.boleta.serie_nota} alCambiar={ponerBol('serie_nota')} obligatorio maxLength={4} placeholder="BC01" /></div>
                        <div className="col-6 col-md-3"><CampoNumero etiqueta="Primer número" id="comp_primero" valor={comp.boleta.primer_numero} alCambiar={ponerBol('primer_numero')} min={1} max={99999999} obligatorio ayuda="Solo si ya emitían boletas en otro sistema" /></div>
                        <div className="col-6 col-md-3">
                          <Selector etiqueta="IGV" id="comp_igv" valor={String(comp.boleta.igv)} alCambiar={ponerBol('igv')} opciones={[{ valor: '18', texto: '18 % (gravado)' }, { valor: '0', texto: '0 % (exonerado)' }]} />
                        </div>
                        <div className="col-md-6">
                          <Selector etiqueta="¿Cuándo se emiten?" id="comp_emision" valor={comp.boleta.emision} alCambiar={ponerBol('emision')}
                            opciones={[{ valor: 'a_pedido', texto: 'Al canjear la nota de venta (a pedido)' }, { valor: 'automatica', texto: 'Automática: una boleta por cada pago' }]} />
                        </div>
                        <div className="col-md-6">
                          <CampoNumero etiqueta="Días para canjear una nota" id="comp_dias" valor={comp.boleta.dias_canje} alCambiar={ponerBol('dias_canje')} min={1} max={31} obligatorio
                            ayuda="Siempre dentro del mismo mes del pago" />
                        </div>
                        <div className="col-12">
                          <div className="form-check form-switch my-2">
                            <input className="form-check-input" type="checkbox" role="switch" id="comp_facturas" checked={!!comp.boleta.facturas}
                              onChange={(e) => { const v = e.target.checked; setComp(c => ({ ...c, boleta: { ...c.boleta, facturas: v } })); }} />
                            <label className="form-check-label" htmlFor="comp_facturas">También facturas (clientes con RUC). <span className="text-muted small">En el Nuevo RUS no se pueden emitir.</span></label>
                          </div>
                        </div>
                        {comp.boleta.facturas ? (
                          <>
                            <div className="col-6 col-md-3"><Campo etiqueta="Serie de facturas *" id="comp_serie_f" valor={comp.boleta.serie_factura} alCambiar={ponerBol('serie_factura')} obligatorio maxLength={4} placeholder="F001" /></div>
                            <div className="col-6 col-md-3"><Campo etiqueta="Serie de sus notas de crédito *" id="comp_serie_fn" valor={comp.boleta.serie_nota_factura} alCambiar={ponerBol('serie_nota_factura')} obligatorio maxLength={4} placeholder="FC01" /></div>
                          </>
                        ) : null}
                      </>
                    )}
                  </div>
                  {fact && fact.problemas.length > 0 && comp.boleta.modo !== 'desactivado' ? <ul className="small text-danger mb-2" id="comp_problemas">{fact.problemas.map((p, i) => <li key={i}>{p}</li>)}</ul> : null}
                  <button type="submit" className="btn btn-gym fw-bold mt-2" id="comp_guardar" disabled={guardandoComp}><i className="fas fa-save me-2"></i> Guardar comprobantes</button>
                </form>
              </div>
            </div>
          </div>
        ) : null}

        {/* Equipos autorizados para el panel (solo el Administrador) */}
        {sinEquipos ? null : (
          <div className="col-12 mb-4" hidden={seccion !== 'equipos'}>
            <div className="cfg-tarjeta">
              <div className="card-body p-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <h5 className="fw-bold m-0"><i className="fas fa-laptop-house" style={{ color: 'var(--gf-pink)' }}></i> Equipos autorizados</h5>
                  <button type="button" className="btn btn-sm btn-gym fw-bold" id="eq-autorizar" onClick={autorizar}><i className="fas fa-plus me-1"></i> Autorizar un equipo</button>
                </div>
                                <p className="text-muted small mb-2">El panel del personal solo se abre en esta laptop y en los equipos que autorices aquí (por ejemplo, la tablet de recepción).</p>
                <p className="small mb-3" id="eq-este">
                  {equipos && equipos.este && equipos.este.local ? <><i className="fas fa-check-circle text-success me-1"></i>Estás en <b>la laptop del gimnasio</b> (siempre tiene acceso).</>
                    : equipos && equipos.este ? <><i className="fas fa-check-circle text-success me-1"></i>Estás en el equipo autorizado <b>{equipos.este.nombre}</b>.</> : null}
                </p>
                <div className="table-responsive">
                  <table className="table table-sm align-middle small mb-0">
                    <thead><tr><th>Equipo</th><th>Estado</th><th className="d-none d-md-table-cell">Autorizado</th><th className="d-none d-md-table-cell">Último uso</th><th className="d-none d-lg-table-cell">Generado por</th><th className="text-end">Acciones</th></tr></thead>
                    <tbody id="eq-tabla">
                      {fallaEq ? <tr><td colSpan={6} className="text-danger text-center">{fallaEq}</td></tr>
                        : equipos === null ? <FilasCargando columnas={6} />
                          : !equipos.equipos.length ? <FilaVacia columnas={6} icono="fa-laptop-house" texto="Aún no hay equipos autorizados" detalle="Esta laptop siempre tiene acceso. Autoriza una tablet o un celular cuando lo necesites." accion={{ texto: 'Autorizar un equipo', icono: 'fa-plus', onClick: autorizar }} />
                            : equipos.equipos.map(e => (
                              <tr key={e.id}>
                                <td><b>{e.nombre}</b>{e.agente ? <div className="text-muted">{navegador(e.agente)}</div> : null}</td>
                                <td><Estado tipo={ESTADOS_EQUIPO[e.estado] || 'neutro'}>{e.estado === 'Pendiente' ? (e.codigo_vencido ? 'Código vencido' : 'Esperando código') : e.estado}</Estado></td>
                                <td className="d-none d-md-table-cell">{e.activado || '—'}</td>
                                <td className="d-none d-md-table-cell">{e.usado || '—'}</td>
                                <td className="d-none d-lg-table-cell">{e.creado_por || '—'}</td>
                                <td className="text-end text-nowrap">
                                  <AccionesFila menu={[
                                    { texto: e.estado === 'Activo' ? 'Revocar acceso' : 'Anular código', icono: 'fa-ban', peligro: true, oculto: e.estado === 'Revocado', onClick: () => revocarEquipo(e) },
                                    { texto: 'Eliminar de la lista', icono: 'fa-trash', peligro: true, onClick: () => eliminarEquipo(e) }
                                  ]} />
                                </td>
                              </tr>
                            ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Facturación electrónica SUNAT (el modo se cambia solo en el .env): solo si está activada */}
        <div className="col-12 mb-4" hidden={seccion !== 'facturacion'}>
          <div className="cfg-tarjeta">
            <div className="card-body p-4">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h5 className="fw-bold m-0"><i className="fas fa-file-invoice" style={{ color: 'var(--gf-pink)' }}></i> Facturación electrónica (SUNAT) <span className={`badge ms-2 ${factVista ? factVista.clase : ''}`} id="fact-modo">{fact === false ? 'Sin acceso' : factVista ? factVista.nombre : '...'}</span></h5>
                {fact && fact.activo ? <button type="button" className="btn btn-sm btn-outline-secondary fw-bold" id="fact-procesar" onClick={procesar} disabled={enviando}><i className="fas fa-paper-plane me-1"></i> Enviar pendientes ahora</button> : null}
              </div>
                            <p className="text-muted small mb-2" id="fact-explicacion">{factVista ? factVista.explicacion : ''}</p>
              {fact && fact.problemas.length ? <ul className="small text-danger mb-2" id="fact-problemas">{fact.problemas.map((p, i) => <li key={i}>{p}</li>)}</ul> : null}
              <div className="d-flex flex-wrap gap-2 mb-3" id="fact-resumen">
                {factVista ? Object.keys(factVista.resumen).map(e => <span key={e} className={`badge ${FACT_ESTADOS[e] || 'bg-secondary'} fs-6 fw-normal`}>{e}: <b>{factVista.resumen[e]}</b></span>) : null}
              </div>
              {fact && fact.ultimos.length ? (
                <div className="table-responsive" id="fact-tabla-caja">
                  <table className="table table-sm align-middle small mb-0">
                    <thead><tr><th>Comprobante</th><th>Clienta</th><th className="d-none d-md-table-cell">Pago</th><th className="text-end">Total</th><th>Estado</th><th className="d-none d-md-table-cell">Respuesta</th></tr></thead>
                    <tbody id="fact-tabla">
                      {fact.ultimos.map((c, i) => (
                        <tr key={i}>
                          <td className="text-nowrap"><b>{c.tipo} {c.serie}-{c.numero}</b>{c.modifica ? <><br /><span className="text-muted">anula {c.modifica}</span></> : null}{c.modo === 'pruebas' ? <> <span className="badge bg-warning text-dark">prueba</span></> : null}</td>
                          <td><NombrePersona nombre={c.cliente_nombre} /></td>
                          <td className="text-nowrap d-none d-md-table-cell">{c.nota_venta || ''}</td>
                          <td className="text-end text-nowrap">{soles(c.total)}</td>
                          <td><span className={`badge ${FACT_ESTADOS[c.estado] || 'bg-secondary'}`}>{c.estado}</span>{c.enlace_pdf ? <> <a href={c.enlace_pdf} target="_blank" rel="noopener">PDF</a></> : null}</td>
                          <td className="text-muted d-none d-md-table-cell" style={{ maxWidth: 280 }}>{c.respuesta || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              <p className="text-muted small mb-0 mt-2"><i className="fas fa-shield-alt me-1"></i> Un comprobante nunca se borra: si anulas un pago con boleta, el sistema la anula ante SUNAT.</p>
            </div>
          </div>
        </div>

        {/* PIN de anulación del día (solo Administrador) */}
        {pinHoy ? (
          <div className="col-12 mb-4" hidden={seccion !== 'pin'}>
            <div className="cfg-tarjeta">
              <div className="card-body p-4">
                <h5 className="fw-bold mb-1"><i className="fas fa-lock" style={{ color: 'var(--gf-pink)' }}></i> PIN de anulación</h5>
                <p className="text-muted small mb-3">Para anular una nota de venta, cualquier persona del personal (también tú) tiene que escribir este PIN. Cambia solo cada día a medianoche: díctalo solo cuando estés de acuerdo con la anulación. Si alguien lo escribe mal 5 veces, queda 15 minutos sin poder anular y te llega un aviso en la campana.</p>
                <div className="cfg-pin">
                  <span className="cfg-pin-numero" id="pin-anulacion">{verPin ? pinHoy.pin : '••••••'}</span>
                  <button type="button" className="btn btn-outline-secondary fw-bold" onClick={() => setVerPin(v => !v)}><i className={`fas ${verPin ? 'fa-eye-slash' : 'fa-eye'} me-2`}></i>{verPin ? 'Ocultar' : 'Ver PIN'}</button>
                </div>
                <small className="text-muted d-block mt-2">Sirve {pinHoy.valido_hasta}. Mañana habrá uno nuevo. Cada anulación queda en Auditoría con quién la hizo y el motivo.</small>
              </div>
            </div>
          </div>
        ) : null}

        {/* Tarjeta de Apariencia */}
        <div className="col-12 mb-4" hidden={seccion !== 'apariencia'}>
          <div className="cfg-tarjeta">
            <div className="card-body p-4">
              <h5 className="fw-bold mb-3"><i className="fas fa-paint-roller" style={{ color: 'var(--gf-pink)' }}></i> Apariencia</h5>
                            <p className="text-muted small mb-3">Elige entre fondo claro u oscuro para trabajar más cómoda.</p>
              <div className="d-flex align-items-center justify-content-between p-3 rounded" style={{ backgroundColor: 'rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.1)' }}>
                <span className="fs-5" id="theme-status-text">Modo actual: <b>{oscuro ? 'Oscuro' : 'Claro'}</b></span>
                <button type="button" className={oscuro ? 'btn btn-light fw-bold text-dark' : 'btn btn-dark fw-bold'} id="btn-config-theme" onClick={cambiarTema} style={{ transition: 'all 0.3s' }}>
                  {oscuro ? <><i className="fas fa-sun me-2"></i> Cambiar a Modo Claro</> : <><i className="fas fa-moon me-2"></i> Cambiar a Modo Oscuro</>}
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>
        </div>
      </div>
    </Pagina>
  );
}
