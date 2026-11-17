// =============================================
// GIRL FIT - Módulo Asistencias (control de ingresos del día)
// =============================================
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/asistencias.js).
//   - Diseño del prototipo: selector Cámara | Manual, buscador con las clientas y su estado de membresía, un botón por
//     clienta (Registrar ingreso, Ya entró, Ir a cobrar o No puede ingresar) y a la derecha los ingresos de hoy.
//   - Registro manual (el servidor devuelve solo 6 coincidencias) y por huella (lector del equipo con WebAuthn).
//   - Lista de asistencias de hoy. Una asistencia por día; si pasa las 3 horas y la cámara la ve, queda "Fuera de horario".
//   - Tiempo real: si cambian asistencias o el aforo, la tabla se actualiza sola.
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Estado, nombrePropio } from '../componentes/Ui.jsx';
import ModoAsistencia from '../componentes/ModoAsistencia.jsx';
import { api } from '../nucleo/api';
import { Swal } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Asistencias.css';

// Cómo se muestra cada método de ingreso (el servidor guarda Manual, Facial o Biométrico)
const METODOS = {
  Manual: { texto: 'Manual', icono: 'fa-hand-pointer' },
  Facial: { texto: 'Rostro', icono: 'fa-smile' },
  'Biométrico': { texto: 'Huella', icono: 'fa-fingerprint' }
};
const TIPO_ESTADO = { Activa: 'ok', 'Por vencer': 'aviso', Vencida: 'error', Congelada: 'info', 'Sin membresía': 'neutro' };
const iniciales = (n) => nombrePropio(n).split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';
const horaCorta = (f) => new Date(f).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
const venceTexto = (c) => (c.dias_restantes === null || c.dias_restantes === undefined ? '' : c.dias_restantes < 0 ? ` · venció hace ${-c.dias_restantes} d`
  : c.dias_restantes === 0 ? ' · vence hoy' : c.dias_restantes <= 7 ? ` · vence en ${c.dias_restantes} d` : '');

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

export default function Asistencias({ sesion, ir }) {
  const [asistencias, setAsistencias] = useState(null);
  const [falla, setFalla] = useState('');
  const [q, setQ] = useState('');
  const [clientas, setClientas] = useState(null); // resultados del buscador (null = cargando)
  const [ultimo, setUltimo] = useState(null); // resultado del último registro { tipo, titulo, nombre, detalle, hora }
  const [marcando, setMarcando] = useState(null); // id de la clienta que se está registrando

  const cargarHoy = useCallback(async () => {
    try {
      const datos = await api('/api/asistencias/hoy');
      if (!Array.isArray(datos)) throw new Error(datos.error || 'Respuesta no es un array');
      setAsistencias(datos);
      setFalla('');
    } catch (e) { setFalla(e.estado ? 'Error al cargar asistencias' : e.message); }
  }, []);

  // Buscador: 6 clientas activas con su estado de membresía (espera a que se deje de escribir)
  const consulta = useRef(0);
  const buscar = useCallback(async (texto) => {
    const n = ++consulta.current;
    try {
      const d = await api(`/api/clientes?${new URLSearchParams({ pagina: 1, por_pagina: 6, activos: 1, resumen: 1, q: texto.trim() })}`);
      if (n === consulta.current) setClientas(d.filas);
    } catch (e) { if (n === consulta.current) setClientas([]); }
  }, []);
  useEffect(() => { const t = setTimeout(() => buscar(q), q ? 300 : 0); return () => clearTimeout(t); }, [q, buscar]);

  useEffect(() => { cargarHoy(); }, [cargarHoy]);
  useTiempoReal(['cuentas', 'aforo'], () => { cargarHoy(); buscar(q); });

  const entraron = new Set((asistencias || []).filter(a => a.estado === 'Ingreso Exitoso').map(a => a.cliente_id));
  const puedeCobrar = sesion.opciones === null || sesion.opciones.includes('pagos');

  async function marcar(c) {
    setMarcando(c.id);
    const nombre = nombrePropio(c.nombre);
    try {
      await api('/api/asistencias/registrar', { metodo: 'POST', cuerpo: { cliente_id: c.id, metodo: 'Manual' } });
      setUltimo({ tipo: 'ok', titulo: 'Ingreso registrado', nombre, detalle: `${c.membresia || 'Membresía'}${venceTexto(c)}`, hora: horaCorta(new Date()) });
      cargarHoy();
    } catch (e) {
      setUltimo({ tipo: 'error', titulo: 'No pudo ingresar', nombre, detalle: e.estado ? (e.message || 'Error al registrar asistencia') : 'Error de conexión al registrar la asistencia.', hora: horaCorta(new Date()) });
    }
    setMarcando(null);
  }

  // Botón de cada clienta según su membresía y si ya entró hoy (el servidor vuelve a revisar al registrar)
  function botonDe(c) {
    if (entraron.has(c.id)) return { texto: 'Ya entró', icono: 'fa-check-double', clase: 'ya', deshabilitado: true };
    if (c.estado_membresia === 'Congelada') return { texto: 'Congelada', icono: 'fa-snowflake', clase: 'bloqueo', deshabilitado: true, titulo: 'No puede ingresar mientras dure la pausa' };
    if (c.estado_membresia === 'Vencida' || c.estado_membresia === 'Sin membresía') {
      return puedeCobrar ? { texto: 'Ir a cobrar', icono: 'fa-cash-register', clase: 'bloqueo', onClick: () => ir(`/pagos?renovar=${c.id}`) }
        : { texto: 'No puede ingresar', icono: 'fa-ban', clase: 'bloqueo', deshabilitado: true };
    }
    return { texto: 'Registrar ingreso', icono: 'fa-right-to-bracket', clase: 'registrar', onClick: () => marcar(c) };
  }

  // Huella de alguien del personal: solo trabajar -> se inicia el turno de una vez; si puede elegir, dos botones
  // grandes ("Vengo a trabajar" / "Vengo a entrenar"); en turno -> confirmar que termina su turno
  async function accionPersonal({ nombre, personal, opciones }) {
    let accion = opciones.length === 1 && opciones[0] === 'trabajar' ? 'trabajar' : null;
    if (!accion && opciones[0] === 'terminar') {
      const r = await Swal.fire({
        title: nombre, icon: 'question', text: `Está en su turno desde las ${personal.desde}. ¿Termina su turno?`,
        footer: 'Durante el turno no se entrena: si viene a entrenar, primero termina su turno.',
        showCancelButton: true, confirmButtonText: '<i class="fas fa-door-closed me-1"></i> Terminar mi turno', cancelButtonText: 'Cancelar'
      });
      accion = r.isConfirmed ? 'terminar' : null;
    } else if (!accion) {
      const r = await Swal.fire({
        title: nombre, icon: 'question', text: '¿A qué viene?',
        footer: personal.planta ? 'Contrato en planta: entrena gratis fuera de su turno.' : 'Entrena como socia, con su membresía.',
        showDenyButton: true, showCancelButton: true,
        confirmButtonText: '<i class="fas fa-id-badge me-1"></i> Vengo a trabajar',
        denyButtonText: '<i class="fas fa-dumbbell me-1"></i> Vengo a entrenar', cancelButtonText: 'Cancelar'
      });
      accion = r.isConfirmed ? 'trabajar' : r.isDenied ? 'entrenar' : null;
    }
    if (!accion) return Swal.fire('Cancelado', 'No se marcó nada.', 'info');
    const r = await enviar('/api/webauthn/clientes/personal', { accion });
    if (r.ok) { Swal.fire('¡Listo!', r.datos.mensaje, 'success'); cargarHoy(); }
    else Swal.fire('Atención', r.datos.error || 'No se pudo marcar', 'warning');
  }

  // Huella: pide la huella al lector, el servidor dice quién es y se registra su ingreso (clientas) o su turno (personal)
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
      if (ver.datos.success && ver.datos.opciones) await accionPersonal(ver.datos);
      else if (ver.datos.success && ver.datos.cliente_id) {
        const reg = await enviar('/api/asistencias/registrar', { cliente_id: ver.datos.cliente_id, metodo: 'Biométrico' });
        Swal.close();
        if (reg.ok) {
          setUltimo({ tipo: 'ok', titulo: 'Ingreso registrado con huella', nombre: nombrePropio(ver.datos.nombre || 'Clienta'), detalle: '', hora: horaCorta(new Date()) });
          cargarHoy();
        } else setUltimo({ tipo: 'error', titulo: 'Huella verificada, pero no pudo ingresar', nombre: nombrePropio(ver.datos.nombre || 'Clienta'), detalle: reg.datos.error, hora: horaCorta(new Date()) });
      } else Swal.fire('Error', ver.datos.error || 'Huella no reconocida', 'error');
    } catch (e) {
      console.error(e);
      Swal.fire('Cancelado', 'Registro biométrico cancelado', 'info');
    }
  }



  const ingresos = Array.isArray(asistencias) ? asistencias.filter(x => x.estado === 'Ingreso Exitoso') : [];
  const dentro = ingresos.filter(x => !x.salida).length;

  return (
    <Pagina titulo="Control de Asistencia" icono="fa-clipboard-check" sesion={sesion} ir={ir}
      ayuda="Busca a la clienta y toca Registrar ingreso. Es una asistencia por día; si su membresía no está al día, te lleva a cobrar."
      acciones={<button type="button" className="btn btn-outline-dark fw-bold" onClick={marcarBiometrica} title="Marcar asistencia con huella"><i className="fas fa-fingerprint me-2"></i>Marcar con huella</button>}>
      <div className="asis-zona">
        <div className="asis-principal">
          <ModoAsistencia actual="asistencias" sesion={sesion} ir={ir} nota="Para quien no tiene rostro registrado o si la cámara falla" />
          <form id="formAsistencia" className="asis-tarjeta" onSubmit={(e) => { e.preventDefault(); const c = (clientas || [])[0]; if (c && clientas.length === 1) { const b = botonDe(c); if (b.onClick) b.onClick(); } }}>
            <div className="asis-buscar">
              <i className="fas fa-search"></i>
              <input id="asistencia_buscar" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o DNI de la clienta" autoComplete="off" autoFocus aria-label="Buscar clienta por nombre o DNI" />
            </div>
            <ul className="asis-resultados" id="asistencia_resultados">
              {clientas === null ? <li className="asis-vacio">Buscando…</li>
                : !clientas.length ? (
                  <li className="asis-vacio">No hay clientas con ese nombre o DNI
                    <button type="button" className="btn btn-link fw-bold p-0 ms-2" onClick={() => ir('/inscripcion')}>Inscribirla ahora</button></li>
                ) : clientas.map(c => {
                  const b = botonDe(c);
                  return (
                    <li key={c.id} data-cliente={c.id}>
                      <span className="asis-avatar">{iniciales(c.nombre)}</span>
                      <div className="asis-clienta">
                        <span className="fw-bold">{nombrePropio(c.nombre)}</span>
                        <span className="small text-muted">DNI {c.documento || 'S/D'}{c.membresia ? ` · ${c.membresia}` : ''}{venceTexto(c)}</span>
                      </div>
                      <Estado tipo={TIPO_ESTADO[c.estado_membresia] || 'neutro'}>{c.estado_membresia}</Estado>
                      <button type="button" className={`asis-boton ${b.clase}`} disabled={b.deshabilitado || marcando === c.id} onClick={b.onClick} title={b.titulo}>
                        <i className={`fas ${marcando === c.id ? 'fa-spinner fa-spin' : b.icono} me-2`}></i>{b.texto}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </form>
          {ultimo ? (
            <div className={`asis-ultimo ${ultimo.tipo}`} id="asis-ultimo" role="status">
              <i className={`fas ${ultimo.tipo === 'ok' ? 'fa-check-circle' : 'fa-times-circle'}`}></i>
              <div className="flex-grow-1"><b>{ultimo.titulo}</b><span>{ultimo.nombre}</span>{ultimo.detalle ? <small>{ultimo.detalle}</small> : null}</div>
              <span className="asis-ultimo-hora">{ultimo.hora}</span>
            </div>
          ) : null}
        </div>

        <aside className="asis-ingresos">
          <div className="asis-ingresos-cabecera">
            <span>Ingresos de hoy</span>
            <b>{ingresos.length} {ingresos.length === 1 ? 'ingreso' : 'ingresos'}</b>
          </div>
          {dentro ? <div className="px-3 pb-2"><Estado tipo="ok" icono="fa-door-open">{dentro === 1 ? '1 persona dentro ahora' : `${dentro} personas dentro ahora`}</Estado></div> : null}
          <ul className="asis-linea" id="tabla-asistencias">
            {falla ? <li className="asis-vacio text-danger">Error: {falla}</li>
              : asistencias === null ? <li className="asis-vacio">Cargando…</li>
                : !asistencias.length ? <li className="asis-vacio"><i className="far fa-clock me-2"></i>Aquí aparecerán las clientas que vayan entrando</li>
                  : asistencias.map(x => {
                    const entro = x.estado === 'Ingreso Exitoso';
                    const fuera = entro && Number(x.fuera_horario);
                    const metodo = METODOS[x.metodo];
                    return (
                      <li key={x.id}>
                        <span className={`asis-punto ${fuera ? 'aviso' : entro ? 'ok' : 'error'}`}></span>
                        <div className="flex-grow-1 min-w-0">
                          <span className="fw-bold d-block text-truncate">{nombrePropio(x.nombre)}</span>
                          <span className={`small ${fuera ? 'text-warning' : entro ? 'text-success' : 'text-danger'}`}>{fuera ? 'Fuera de horario' : entro ? (x.salida ? `Salió a las ${x.salida}` : 'Ingresó') : 'No pudo ingresar'}</span>
                        </div>
                        <div className="text-end">
                          <span className="d-block fw-bold">{horaCorta(x.fecha_hora)}</span>
                          <span className="small text-muted">{metodo ? metodo.texto : ''}</span>
                        </div>
                      </li>
                    );
                  })}
          </ul>
        </aside>
      </div>
    </Pagina>
  );
}
