// =============================================
// GIRL FIT - Módulo Asistencias (control de ingresos del día)
// =============================================
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/asistencias.js).
//   - Registro manual (lista de clientes activas) y por huella (WebAuthn, simulada por ahora).
//   - Tabla de asistencias de hoy. Una asistencia por día; si pasa las 3 horas y la cámara la ve, queda "Fuera de horario".
//   - Tiempo real: si cambian asistencias o el aforo, la tabla se actualiza sola.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Buscador, Estado, FilaVacia, NombrePersona } from '../componentes/Ui.jsx';
import { api, fecha as fechaCorta } from '../nucleo/api';
import { Swal } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import './Asistencias.css';

// Cómo se muestra cada método de ingreso (el servidor guarda Manual, Facial o Biométrico)
const METODOS = {
  Manual: { texto: 'Manual', icono: 'fa-hand-pointer' },
  Facial: { texto: 'Rostro', icono: 'fa-smile' },
  'Biométrico': { texto: 'Huella', icono: 'fa-fingerprint' }
};
const diasEntre = (hasta, desde) => Math.round((new Date(`${hasta}T00:00:00`) - new Date(`${desde}T00:00:00`)) / 86400000);

// Situación de la membresía de una clienta según la lista de /api/membresias
function situacion(lista, clienteId) {
  const hoy = hoyTexto();
  const dia = (f) => String(f).slice(0, 10);
  const suyas = lista.filter(m => String(m.cliente_id) === String(clienteId) && m.estado !== 'Cancelada');
  const vigentes = suyas.filter(m => m.estado === 'Activa' && dia(m.fecha_inicio) <= hoy && dia(m.fecha_vencimiento) >= hoy);
  if (vigentes.length) {
    const m = vigentes.reduce((a, b) => (dia(b.fecha_vencimiento) > dia(a.fecha_vencimiento) ? b : a));
    const vence = dia(m.fecha_vencimiento);
    const dias = diasEntre(vence, hoy);
    if (m.congelamiento) return { clase: 'aviso', icono: 'fa-snowflake', texto: `Membresía congelada${m.congelamiento.hasta ? ` hasta el ${fechaCorta(m.congelamiento.hasta)}` : ''}`, detalle: 'No puede ingresar mientras dure la pausa.' };
    const cuando = dias === 0 ? 'vence hoy' : dias === 1 ? 'vence mañana' : `vence en ${dias} días`;
    return dias <= 7
      ? { clase: 'aviso', icono: 'fa-exclamation-circle', texto: `Por vencer · ${cuando}`, detalle: `Membresía ${m.tipo} · hasta el ${fechaCorta(vence)}. Avísale que renueve.`, renovar: true }
      : { clase: 'ok', icono: 'fa-check-circle', texto: `Membresía vigente · ${cuando}`, detalle: `Membresía ${m.tipo} · hasta el ${fechaCorta(vence)}` };
  }
  const futura = suyas.find(m => m.estado === 'Activa' && dia(m.fecha_inicio) > hoy);
  if (futura) return { clase: 'aviso', icono: 'fa-hourglass-start', texto: `Su membresía empieza el ${fechaCorta(futura.fecha_inicio)}`, detalle: 'Todavía no puede ingresar.' };
  if (suyas.length) return { clase: 'error', icono: 'fa-times-circle', texto: 'Vencida: cóbrale antes de marcar', detalle: 'No tiene una membresía vigente.', renovar: true };
  return { clase: 'neutro', icono: 'fa-info-circle', texto: 'Sin membresía', detalle: 'Primero inscríbela o cobra una membresía.', renovar: true };
}

// base64url <-> bytes (lo pide WebAuthn)
function base64urlABytes(base64url) {
  const relleno = '='.repeat((4 - base64url.length % 4) % 4);
  const crudo = window.atob((base64url + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  const salida = new Uint8Array(crudo.length);
  for (let i = 0; i < crudo.length; ++i) salida[i] = crudo.charCodeAt(i);
  return salida;
}
function bytesABase64url(bytes) {
  let texto = '';
  for (let i = 0; i < bytes.byteLength; i++) texto += String.fromCharCode(bytes[i]);
  return window.btoa(texto).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// POST que devuelve { ok, datos } sin lanzar error (para mostrar el mensaje del servidor como antes)
async function enviar(url, cuerpo) {
  const r = await fetch(url, {
    method: 'POST', credentials: 'same-origin',
    headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined, body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  return { ok: r.ok, datos: await r.json().catch(() => ({})) };
}

function fechaLocal(valor) {
  if (!valor) return valor;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? valor : d.toLocaleString('es-ES');
}


export default function Asistencias({ sesion, ir }) {
  const [clientes, setClientes] = useState(null); // null = cargando, 'error' / 'conexion' = falló
  const [asistencias, setAsistencias] = useState(null);
  const [falla, setFalla] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [membresias, setMembresias] = useState(null); // null = cargando, 'sin' = no se pudo leer (sin permiso o sin conexión)

  const cargarClientes = useCallback(async () => {
    try {
      setClientes(await api('/api/clientes'));
    } catch (e) { setClientes(e.estado ? 'error' : 'conexion'); }
  }, []);

  const cargarHoy = useCallback(async () => {
    try {
      const datos = await api('/api/asistencias/hoy');
      if (!Array.isArray(datos)) throw new Error(datos.error || 'Respuesta no es un array');
      setAsistencias(datos);
      setFalla('');
    } catch (e) { setFalla(e.estado ? 'Error al cargar asistencias' : e.message); }
  }, []);

  // Para avisar si la clienta tiene la membresía al día. Si el perfil no puede verlas (403), no se muestra el aviso.
  const cargarMembresias = useCallback(async () => {
    try {
      const d = await api('/api/membresias');
      setMembresias(Array.isArray(d) ? d : 'sin');
    } catch (e) { setMembresias('sin'); }
  }, []);

  useEffect(() => { cargarClientes(); cargarHoy(); cargarMembresias(); }, [cargarClientes, cargarHoy, cargarMembresias]);
  useTiempoReal(['cuentas', 'aforo'], () => { cargarHoy(); cargarClientes(); cargarMembresias(); });
  const estadoClienta = useMemo(() => (clienteId && Array.isArray(membresias) ? situacion(membresias, clienteId) : null), [clienteId, membresias]);

  async function marcar(ev) {
    ev.preventDefault();
    if (!clienteId) return Swal.fire('Atención', 'Por favor selecciona un cliente.', 'warning');
    try {
      await api('/api/asistencias/registrar', { metodo: 'POST', cuerpo: { cliente_id: clienteId, metodo: 'Manual' } });
      Swal.fire('Éxito', 'Asistencia registrada correctamente', 'success');
      setClienteId('');
      setBusqueda('');
      cargarHoy();
    } catch (e) {
      if (e.estado) Swal.fire('Denegado', e.message || 'Error al registrar asistencia', 'error');
      else Swal.fire('Error', 'Hubo un error de conexión al registrar la asistencia.', 'error');
    }
  }


  // Huella: pide la huella al lector, el servidor dice quién es y se registra su ingreso
  async function marcarBiometrica() {
    if (!window.PublicKeyCredential) return Swal.fire('Atención', 'Tu navegador no soporta biometría', 'error');
    try {
      Swal.fire({ title: 'Coloca tu huella', text: 'Esperando al lector biométrico...', icon: 'info', showConfirmButton: false, allowOutsideClick: false });
      const opc = await enviar('/api/webauthn/clientes/login-options');
      if (!opc.ok) throw new Error('Error al obtener opciones');
      const opciones = { ...opc.datos, challenge: base64urlABytes(opc.datos.challenge) };
      const cred = await navigator.credentials.get({ publicKey: opciones });
      const ver = await enviar('/api/webauthn/clientes/login-verify', {
        id: cred.id,
        rawId: bytesABase64url(new Uint8Array(cred.rawId)),
        type: cred.type,
        response: {
          authenticatorData: bytesABase64url(new Uint8Array(cred.response.authenticatorData)),
          clientDataJSON: bytesABase64url(new Uint8Array(cred.response.clientDataJSON)),
          signature: bytesABase64url(new Uint8Array(cred.response.signature)),
          userHandle: cred.response.userHandle ? bytesABase64url(new Uint8Array(cred.response.userHandle)) : null
        }
      });
      if (ver.datos.success && ver.datos.cliente_id) {
        const reg = await enviar('/api/asistencias/registrar', { cliente_id: ver.datos.cliente_id, metodo: 'Biométrico' });
        if (reg.ok) {
          Swal.fire('¡Éxito!', 'Asistencia biométrica registrada para ' + (ver.datos.nombre || 'el cliente'), 'success');
          cargarHoy();
        } else Swal.fire('Atención', 'Verificado, pero denegado: ' + reg.datos.error, 'warning');
      } else Swal.fire('Error', ver.datos.error || 'Huella no reconocida', 'error');
    } catch (e) {
      console.error(e);
      Swal.fire('Cancelado', 'Registro biométrico cancelado', 'info');
    }
  }

  const activos = Array.isArray(clientes) ? clientes.filter(c => c.estado === 'Activo') : [];
  // Búsqueda rápida por nombre, DNI o correo (sin importar tildes ni mayúsculas)
  const plano = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const filtro = plano(busqueda.trim());
  const visibles = filtro ? activos.filter(c => plano(`${c.nombre} ${c.documento} ${c.correo}`).includes(filtro)) : activos;
  function buscar(texto) {
    setBusqueda(texto);
    const f = plano(texto.trim());
    if (!f) return;
    const encontradas = activos.filter(c => plano(`${c.nombre} ${c.documento} ${c.correo}`).includes(f));
    if (encontradas.length === 1) setClienteId(String(encontradas[0].id)); // una sola coincidencia: queda elegida
    else if (!encontradas.some(c => String(c.id) === String(clienteId))) setClienteId('');
  }
  const textoPlaceholder = clientes === null ? 'Cargando clientes...'
    : clientes === 'error' ? 'Error al cargar clientes'
      : clientes === 'conexion' ? 'Error de conexión'
        : clientes.length === 0 ? 'No hay clientes disponibles' : 'Seleccione un cliente...';


  const dentro = Array.isArray(asistencias) ? asistencias.filter(a => a.estado === 'Ingreso Exitoso' && !a.salida).length : 0;
  const puedeCobrar = sesion.opciones === null || sesion.opciones.includes('pagos');

  return (
    <Pagina titulo="Control de Asistencia" icono="fa-clipboard-check" sesion={sesion} ir={ir}
      ayuda="Elige a la clienta, mira si su membresía está al día y marca su ingreso. Es una asistencia por día."
      acciones={<button type="button" className="btn btn-outline-dark" onClick={marcarBiometrica} title="Marcar asistencia con huella"><i className="fas fa-fingerprint me-1"></i> Marcar con huella</button>}>
      <div className="card mb-4 border-0 shadow-sm">
        <div className="card-body">
          <h5 className="card-title fw-bold mb-3">Registrar Ingreso (Manual)</h5>
          <form id="formAsistencia" className="row g-3 align-items-end" onSubmit={marcar}>
            <div className="col-md-5">
              <label htmlFor="asistencia_buscar" className="form-label">Buscar cliente</label>
              <Buscador id="asistencia_buscar" valor={busqueda} alCambiar={buscar} placeholder="Nombre, DNI o correo" ancho="100%" />
            </div>
            <div className="col-md-7">
              <label htmlFor="asistencia_cliente" className="form-label">
                Seleccionar cliente{filtro ? <span className="text-muted small ms-2">{visibles.length === 1 ? '1 coincidencia' : `${visibles.length} coincidencias`}</span> : null}
              </label>
              <select className="form-select" id="asistencia_cliente" required value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                <option value="" disabled>{filtro && !visibles.length ? 'Nadie coincide con la búsqueda' : textoPlaceholder}</option>
                {visibles.map(c => <option key={c.id} value={c.id}>{c.nombre}{c.documento ? ` · DNI ${c.documento}` : ''}</option>)}
              </select>
            </div>
            {estadoClienta ? (
              <div className="col-12">
                <div className={`asis-membresia ${estadoClienta.clase}`} id="asistencia_membresia" role="status">
                  <i className={`fas ${estadoClienta.icono}`}></i>
                  <div className="flex-grow-1">
                    <div className="asis-membresia-titulo">{estadoClienta.texto}</div>
                    {estadoClienta.detalle ? <div className="asis-membresia-detalle">{estadoClienta.detalle}</div> : null}
                  </div>
                  {estadoClienta.renovar && puedeCobrar ? (
                    <button type="button" className="btn btn-gym fw-bold" onClick={() => ir(`/pagos?renovar=${clienteId}`)}><i className="fas fa-cash-register me-1"></i>Ir a cobrar</button>
                  ) : null}
                </div>
              </div>
            ) : null}
            <div className="col-12">
              <button type="submit" className="btn btn-gym btn-lg fw-bold w-100"><i className="fas fa-check me-2"></i> Marcar Asistencia</button>
            </div>
          </form>
        </div>
      </div>

      <div className="table-container">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 className="m-0 fw-bold text-dark">Asistencias de Hoy</h5>
          {dentro ? <Estado tipo="ok" icono="fa-door-open">{dentro === 1 ? '1 persona dentro ahora' : `${dentro} personas dentro ahora`}</Estado> : null}
        </div>
        <div className="table-responsive">
          <table className="table table-hover align-middle">
            <thead className="table-active">
              <tr><th>Cliente</th><th>Método</th><th>Estado</th><th>Fecha y Hora</th><th className="d-none d-md-table-cell">Notas</th></tr>
            </thead>
            <tbody id="tabla-asistencias">
              {falla ? <tr><td colSpan={5} className="text-center text-danger">Error: {falla}</td></tr>
                : asistencias === null ? <tr><td colSpan={5} className="text-center">Cargando asistencias...</td></tr>
                  : !asistencias.length ? <FilaVacia columnas={5} icono="fa-user-clock" texto="Todavía no ha entrado nadie hoy" detalle="Cuando marques una asistencia, aparecerá aquí." />
                    : asistencias.map(a => {
                      const metodo = METODOS[a.metodo];
                      const entro = a.estado === 'Ingreso Exitoso';
                      return (
                        <tr key={a.id} className="align-middle">
                          <td><NombrePersona nombre={a.Cliente ? a.Cliente.nombre : (a.nombre || a.cliente || a.nombre_cliente)} /></td>
                          <td>{metodo ? <span className="text-nowrap"><i className={`fas ${metodo.icono} me-1 text-muted`}></i>{metodo.texto}</span> : <span className="text-muted">No indicado</span>}</td>
                          <td>{entro && Number(a.fuera_horario) ? <Estado tipo="aviso" icono="fa-hourglass-end">Fuera de horario</Estado>
                            : entro ? <Estado tipo="ok" icono="fa-check">Ingresó</Estado> : <Estado tipo="error" icono="fa-times">No pudo ingresar</Estado>}</td>
                          <td>{fechaLocal(a.fecha_hora) || '-'}</td>
                          <td className="d-none d-md-table-cell">{a.notas || a.observaciones || ''}</td>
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
