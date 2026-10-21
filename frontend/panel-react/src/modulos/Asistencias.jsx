// =============================================
// GIRL FIT - Módulo Asistencias (control de ingresos del día)
// =============================================
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/asistencias.js).
//   - Registro manual (lista de clientes activas) y por huella (WebAuthn, simulada por ahora).
//   - Tabla de asistencias de hoy con "Registrar salida" (el aforo de la web deja de contarla al instante).
//   - Tiempo real: si cambian asistencias o el aforo, la tabla se actualiza sola.
import { useCallback, useEffect, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { api } from '../nucleo/api';
import { Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';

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

  useEffect(() => { cargarClientes(); cargarHoy(); }, [cargarClientes, cargarHoy]);
  useTiempoReal(['cuentas', 'aforo'], () => { cargarHoy(); cargarClientes(); });

  async function marcar(ev) {
    ev.preventDefault();
    if (!clienteId) return Swal.fire('Atención', 'Por favor selecciona un cliente.', 'warning');
    try {
      await api('/api/asistencias/registrar', { metodo: 'POST', cuerpo: { cliente_id: clienteId, metodo: 'Manual' } });
      Swal.fire('Éxito', 'Asistencia registrada correctamente', 'success');
      setClienteId('');
      cargarHoy();
    } catch (e) {
      if (e.estado) Swal.fire('Denegado', e.message || 'Error al registrar asistencia', 'error');
      else Swal.fire('Error', 'Hubo un error de conexión al registrar la asistencia.', 'error');
    }
  }

  async function registrarSalida(id) {
    try {
      const d = await api(`/api/asistencias/${id}/salida`, { metodo: 'POST' });
      toast(`Salida registrada a las ${d.salida}`);
      cargarHoy();
    } catch (e) { Swal.fire('No se pudo registrar', e.message || 'Intenta de nuevo', 'warning'); }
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
  const textoPlaceholder = clientes === null ? 'Cargando clientes...'
    : clientes === 'error' ? 'Error al cargar clientes'
      : clientes === 'conexion' ? 'Error de conexión'
        : clientes.length === 0 ? 'No hay clientes disponibles' : 'Seleccione un cliente...';

  return (
    <Pagina titulo="Control de Asistencia" sesion={sesion} ir={ir}>
      <div className="card mb-4 border-0 shadow-sm">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <h5 className="card-title fw-bold mb-0">Registrar Ingreso (Manual)</h5>
            <button type="button" className="btn btn-sm btn-outline-dark" onClick={marcarBiometrica} title="Marcar asistencia con huella">
              <i className="fas fa-fingerprint me-1"></i> Huella
            </button>
          </div>
          <form id="formAsistencia" className="row g-3 align-items-end" onSubmit={marcar}>
            <div className="col-md-8">
              <label htmlFor="asistencia_cliente" className="form-label">Buscar y seleccionar cliente</label>
              <select className="form-select" id="asistencia_cliente" required value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                <option value="" disabled>{textoPlaceholder}</option>
                {activos.map(c => <option key={c.id} value={c.id}>{c.nombre} {c.correo ? `(${c.correo})` : ''}</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <button type="submit" className="btn btn-dark text-white fw-bold w-100"><i className="fas fa-check me-2"></i> Marcar Asistencia</button>
            </div>
          </form>
        </div>
      </div>

      <div className="table-container">
        <h5 className="mb-3 fw-bold text-dark">Asistencias de Hoy</h5>
        <table className="table table-hover align-middle">
          <thead className="table-active">
            <tr><th>ID</th><th>Cliente</th><th>Método</th><th>Estado</th><th>Fecha y Hora</th><th>Salida</th><th>Notas</th></tr>
          </thead>
          <tbody id="tabla-asistencias">
            {falla ? <tr><td colSpan={7} className="text-center text-danger">Error: {falla}</td></tr>
              : asistencias === null ? <tr><td colSpan={7} className="text-center">Cargando asistencias...</td></tr>
                : !asistencias.length ? <tr><td colSpan={7} className="text-center">No hay asistencias registradas hoy</td></tr>
                  : asistencias.map(a => (
                    <tr key={a.id} className="align-middle">
                      <td>{a.id || '-'}</td>
                      <td>{a.Cliente ? a.Cliente.nombre : (a.nombre || a.cliente || a.nombre_cliente || '-')}</td>
                      <td>{a.metodo || '-'}</td>
                      <td><span className={`badge ${a.estado === 'Ingreso Exitoso' ? 'bg-success' : 'bg-danger'}`}>{a.estado || '-'}</span></td>
                      <td>{fechaLocal(a.fecha_hora) || '-'}</td>
                      <td>
                        {a.estado !== 'Ingreso Exitoso' ? '-'
                          : a.salida ? <span className="text-muted"><i className="fas fa-door-open me-1"></i>{a.salida}</span>
                            : <button type="button" className="btn btn-sm btn-outline-secondary" title="La persona ya se retiró" onClick={() => registrarSalida(a.id)}><i className="fas fa-sign-out-alt me-1"></i>Registrar salida</button>}
                      </td>
                      <td>{a.notas || a.observaciones || ''}</td>
                    </tr>
                  ))}
          </tbody>
        </table>
      </div>
    </Pagina>
  );
}
