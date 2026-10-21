// =============================================
// GIRL FIT - Módulo Configuración del Sistema
// =============================================
// Migrado de frontend/panel/js/configuracion.js y frontend/panel/js/equipos.js (misma API y mismos mensajes).
//   - Apariencia (modo claro u oscuro), datos del gimnasio, facturación electrónica (solo lectura)
//   - Equipos autorizados para el panel (solo el Administrador; el servidor responde 403 a otros perfiles)
import { useCallback, useEffect, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo } from '../componentes/Campos.jsx';
import { api, soles } from '../nucleo/api';
import { confirmar, error, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';

// ---------- Facturación ----------
const FACT_MODOS = {
  desactivado: ['Desactivada', 'bg-secondary', 'No se emiten boletas electrónicas: cada pago lleva solo su nota de venta interna (NV-...). Para activarla, el técnico configura FACTURACION_MODO en el archivo .env del servidor.'],
  pruebas: ['Modo pruebas', 'bg-warning text-dark', 'Las boletas se emiten en la cuenta de PRUEBA del proveedor: no llegan a SUNAT ni tienen validez. Sirve para revisar que todo funcione antes de pasar a producción.'],
  produccion: ['Producción', 'bg-success', 'Cada pago cobrado genera su boleta electrónica real en SUNAT.']
};
const FACT_ESTADOS = { Pendiente: 'bg-secondary', Enviado: 'bg-info text-dark', Aceptado: 'bg-success', Rechazado: 'bg-danger', Error: 'bg-warning text-dark' };

// ---------- Equipos ----------
const ESTADOS_EQUIPO = { Activo: 'text-bg-success', Pendiente: 'text-bg-warning', Revocado: 'text-bg-secondary' };
const navegador = (ua) => {
  const t = String(ua || '');
  const sistema = /Android/i.test(t) ? 'Android' : /iPhone|iPad/i.test(t) ? 'iPhone' : /Windows/i.test(t) ? 'Windows' : /Mac/i.test(t) ? 'Mac' : '';
  const nav = /Edg\//.test(t) ? 'Edge' : /SamsungBrowser/.test(t) ? 'Samsung Internet' : /Chrome\//.test(t) ? 'Chrome' : /Firefox\//.test(t) ? 'Firefox' : /Safari\//.test(t) ? 'Safari' : '';
  return [nav, sistema].filter(Boolean).join(' · ');
};

const VACIA_EMPRESA = { razon_social: '', ruc: '', telefono: '', direccion: '', correo: '', ejemplo: false };
const etiqueta = (id, texto) => <label className="form-label small fw-bold mb-1" htmlFor={id}>{texto}</label>;

export default function Configuracion({ sesion, ir }) {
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
        setEmpresa({ razon_social: e.razon_social || '', ruc: e.ruc || '', telefono: e.telefono || '', direccion: e.direccion || '', correo: e.correo || '', ejemplo: !!e.ejemplo });
      } catch (err) { /* sin permiso o sin conexión: el formulario queda vacío */ }
    })();
  }, []);
  const ponerEmp = (campo) => (valor) => setEmpresa(e => ({ ...e, [campo]: valor }));

  async function guardarEmpresa(ev) {
    ev.preventDefault();
    setGuardandoEmp(true);
    try {
      await api('/api/empresa', { metodo: 'PUT', cuerpo: { razon_social: empresa.razon_social, ruc: empresa.ruc, telefono: empresa.telefono, direccion: empresa.direccion, correo: empresa.correo } });
      setEmpresa(e => ({ ...e, ejemplo: false }));
      toast('Datos del gimnasio guardados');
    } catch (e) { Swal.fire('Revisa los datos', e.message || 'No se pudo guardar', 'warning'); }
    setGuardandoEmp(false);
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
    const si = await confirmar({ titulo: '¿Eliminar este equipo?', html: `<b>${escaparHTML(e.nombre)}</b> se quita de la lista y, si estaba autorizado, ya no podrá abrir el panel.`, boton: 'Sí, eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/equipos/${e.id}/eliminar`, { metodo: 'DELETE' });
      toast('Equipo eliminado');
      cargarEquipos();
    } catch (err) { error('No se pudo', err.message || 'Intenta de nuevo'); }
  }

  async function revocarEquipo(e) {
    const si = await confirmar({ titulo: '¿Quitar la autorización?', html: `<b>${escaparHTML(e.nombre)}</b> ya no podrá abrir el panel.`, boton: 'Sí, quitar', peligro: true });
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
      explicacion: texto + (fact.activo ? ` Desde el ${fact.desde.split('-').reverse().join('/')}, series ${fact.series.boleta} (boletas) y ${fact.series.nota} (notas de crédito), proveedor ${fact.proveedor}.` : '')
    };
  }

  return (
    <Pagina titulo="Configuración del Sistema" icono="fa-cog" sesion={sesion} ir={ir}>
      <div className="row">
        {/* Tarjeta de Apariencia */}
        <div className="col-md-6 mb-4">
          <div className="card-box border-0 shadow-sm" style={{ borderRadius: 12, height: '100%' }}>
            <div className="card-body p-4">
              <h5 className="fw-bold mb-3"><i className="fas fa-paint-roller" style={{ color: 'var(--gf-pink)' }}></i> Apariencia</h5>
              <hr className="text-muted" />
              <p className="text-muted mb-4">Personaliza la interfaz visual del sistema. Cambiar entre Modo Claro y Oscuro ajustará automáticamente todos los colores de la aplicación para que sean agradables a la vista.</p>
              <div className="d-flex align-items-center justify-content-between p-3 rounded" style={{ backgroundColor: 'rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.1)' }}>
                <span className="fs-5" id="theme-status-text">Modo actual: <b>{oscuro ? 'Oscuro' : 'Claro'}</b></span>
                <button type="button" className={oscuro ? 'btn btn-light fw-bold text-dark' : 'btn btn-dark fw-bold'} id="btn-config-theme" onClick={cambiarTema} style={{ transition: 'all 0.3s' }}>
                  {oscuro ? <><i className="fas fa-sun me-2"></i> Cambiar a Modo Claro</> : <><i className="fas fa-moon me-2"></i> Cambiar a Modo Oscuro</>}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Datos del negocio (razón social, RUC...) */}
        <div className="col-md-6 mb-4">
          <div className="card-box border-0 shadow-sm" style={{ borderRadius: 12, height: '100%' }}>
            <div className="card-body p-4">
              <h5 className="fw-bold mb-3"><i className="fas fa-building" style={{ color: 'var(--gf-pink)' }}></i> Datos del Gimnasio {empresa.ejemplo ? <span className="badge bg-warning text-dark ms-2" id="empresa-ejemplo">Datos de ejemplo</span> : null}</h5>
              <hr className="text-muted" />
              <p className="text-muted small mb-3">Aparecen en los términos y condiciones, la política de privacidad, los PDF de cada inscripción y el Libro de Reclamaciones.</p>
              <form id="formEmpresa" onSubmit={guardarEmpresa}>
                {etiqueta('emp_razon', 'Razón social')}
                <Campo id="emp_razon" valor={empresa.razon_social} alCambiar={ponerEmp('razon_social')} obligatorio maxLength={150} placeholder="GIRL FIT S.A.C." />
                <div className="row g-2">
                  <div className="col-md-5">
                    {etiqueta('emp_ruc', 'RUC')}
                    <Campo id="emp_ruc" valor={empresa.ruc} alCambiar={ponerEmp('ruc')} obligatorio maxLength={11} inputMode="numeric" solo="digitos" placeholder="20XXXXXXXXX" />
                  </div>
                  <div className="col-md-7">
                    {etiqueta('emp_tel', 'Teléfono')}
                    <Campo id="emp_tel" valor={empresa.telefono} alCambiar={ponerEmp('telefono')} obligatorio maxLength={30} inputMode="tel" solo="telefono" placeholder="+51 9XX XXX XXX" />
                  </div>
                </div>
                {etiqueta('emp_dir', 'Dirección (domicilio fiscal)')}
                <Campo id="emp_dir" valor={empresa.direccion} alCambiar={ponerEmp('direccion')} obligatorio maxLength={255} />
                {etiqueta('emp_correo', 'Correo de contacto')}
                <Campo id="emp_correo" tipo="email" valor={empresa.correo} alCambiar={ponerEmp('correo')} obligatorio maxLength={150} clase="mb-3" />
                <button type="submit" className="btn btn-gym fw-bold" id="emp_guardar" disabled={guardandoEmp}><i className="fas fa-save me-2"></i> Guardar datos</button>
              </form>
            </div>
          </div>
        </div>

        {/* Facturación electrónica SUNAT (el modo se cambia solo en el .env) */}
        <div className="col-12 mb-4">
          <div className="card-box border-0 shadow-sm" style={{ borderRadius: 12 }}>
            <div className="card-body p-4">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h5 className="fw-bold m-0"><i className="fas fa-file-invoice" style={{ color: 'var(--gf-pink)' }}></i> Facturación electrónica (SUNAT) <span className={`badge ms-2 ${factVista ? factVista.clase : ''}`} id="fact-modo">{fact === false ? 'Sin acceso' : factVista ? factVista.nombre : '...'}</span></h5>
                {fact && fact.activo ? <button type="button" className="btn btn-sm btn-outline-secondary fw-bold" id="fact-procesar" onClick={procesar} disabled={enviando}><i className="fas fa-paper-plane me-1"></i> Enviar pendientes ahora</button> : null}
              </div>
              <hr className="text-muted" />
              <p className="text-muted small mb-2" id="fact-explicacion">{factVista ? factVista.explicacion : ''}</p>
              {fact && fact.problemas.length ? <ul className="small text-danger mb-2" id="fact-problemas">{fact.problemas.map((p, i) => <li key={i}>{p}</li>)}</ul> : null}
              <div className="d-flex flex-wrap gap-2 mb-3" id="fact-resumen">
                {factVista ? Object.keys(factVista.resumen).map(e => <span key={e} className={`badge ${FACT_ESTADOS[e] || 'bg-secondary'} fs-6 fw-normal`}>{e}: <b>{factVista.resumen[e]}</b></span>) : null}
              </div>
              {fact && fact.ultimos.length ? (
                <div className="table-responsive" id="fact-tabla-caja">
                  <table className="table table-sm align-middle small mb-0">
                    <thead><tr><th>Comprobante</th><th>Clienta</th><th>Pago</th><th className="text-end">Total</th><th>Estado</th><th>Respuesta</th></tr></thead>
                    <tbody id="fact-tabla">
                      {fact.ultimos.map((c, i) => (
                        <tr key={i}>
                          <td className="text-nowrap"><b>{c.tipo} {c.serie}-{c.numero}</b>{c.modifica ? <><br /><span className="text-muted">anula {c.modifica}</span></> : null}{c.modo === 'pruebas' ? <> <span className="badge bg-warning text-dark">prueba</span></> : null}</td>
                          <td>{c.cliente_nombre}</td>
                          <td className="text-nowrap">{c.nota_venta || ''}</td>
                          <td className="text-end text-nowrap">{soles(c.total)}</td>
                          <td><span className={`badge ${FACT_ESTADOS[c.estado] || 'bg-secondary'}`}>{c.estado}</span>{c.enlace_pdf ? <> <a href={c.enlace_pdf} target="_blank" rel="noopener">PDF</a></> : null}</td>
                          <td className="text-muted" style={{ maxWidth: 280 }}>{c.respuesta || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              <p className="text-muted small mb-0 mt-2"><i className="fas fa-shield-alt me-1"></i> Un comprobante nunca se borra: si anulas un pago que ya tiene boleta, el sistema emite una <b>nota de crédito</b> que la anula ante SUNAT.</p>
            </div>
          </div>
        </div>

        {/* Equipos autorizados para el panel (solo el Administrador) */}
        {sinEquipos ? null : (
          <div className="col-12 mb-4">
            <div className="card-box border-0 shadow-sm" style={{ borderRadius: 12 }}>
              <div className="card-body p-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <h5 className="fw-bold m-0"><i className="fas fa-laptop-house" style={{ color: 'var(--gf-pink)' }}></i> Equipos autorizados para el panel</h5>
                  <button type="button" className="btn btn-sm btn-gym fw-bold" id="eq-autorizar" onClick={autorizar}><i className="fas fa-plus me-1"></i> Autorizar un equipo</button>
                </div>
                <hr className="text-muted" />
                <p className="text-muted small mb-2">La página web, la app y Mi cuenta son públicas. El <b>panel del personal</b> solo se abre en esta laptop y en los equipos que autorices aquí (por ejemplo, la tablet de recepción o el celular de una entrenadora). En cualquier otro equipo se ve "Este equipo no está autorizado".</p>
                <p className="small mb-3" id="eq-este">
                  {equipos && equipos.este && equipos.este.local ? <><i className="fas fa-check-circle text-success me-1"></i>Estás en <b>la laptop del gimnasio</b> (siempre tiene acceso).</>
                    : equipos && equipos.este ? <><i className="fas fa-check-circle text-success me-1"></i>Estás en el equipo autorizado <b>{equipos.este.nombre}</b>.</> : null}
                </p>
                <div className="table-responsive">
                  <table className="table table-sm align-middle small mb-0">
                    <thead><tr><th>Equipo</th><th>Estado</th><th>Autorizado</th><th>Último uso</th><th>Generado por</th><th className="text-end">Acción</th></tr></thead>
                    <tbody id="eq-tabla">
                      {fallaEq ? <tr><td colSpan={6} className="text-danger text-center">{fallaEq}</td></tr>
                        : equipos === null ? <tr><td colSpan={6} className="text-muted text-center">Cargando...</td></tr>
                          : !equipos.equipos.length ? <tr><td colSpan={6} className="text-muted text-center">Aún no hay equipos autorizados. Esta laptop siempre tiene acceso.</td></tr>
                            : equipos.equipos.map(e => (
                              <tr key={e.id}>
                                <td><b>{e.nombre}</b>{e.agente ? <div className="text-muted">{navegador(e.agente)}</div> : null}</td>
                                <td><span className={`badge ${ESTADOS_EQUIPO[e.estado] || 'text-bg-light'}`}>{e.estado === 'Pendiente' ? (e.codigo_vencido ? 'Código vencido' : 'Esperando código') : e.estado}</span></td>
                                <td>{e.activado || '—'}</td>
                                <td>{e.usado || '—'}</td>
                                <td>{e.creado_por || '—'}</td>
                                <td className="text-end text-nowrap">
                                  {e.estado !== 'Revocado' ? <button type="button" className="btn btn-sm btn-outline-warning" title="Quitar el acceso (queda en la lista)" onClick={() => revocarEquipo(e)}><i className="fas fa-ban me-1"></i>{e.estado === 'Activo' ? 'Revocar' : 'Anular'}</button> : null}{' '}
                                  <button type="button" className="btn btn-sm btn-outline-danger" title="Eliminar de la lista" onClick={() => eliminarEquipo(e)}><i className="fas fa-trash"></i></button>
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
      </div>
    </Pagina>
  );
}
