// =============================================
// GIRL FIT - Gestión de Clientes y registro facial
// =============================================
// Pasado a React desde frontend/panel/js/clientes.js. Mismas rutas de la API, mismos cuerpos y mensajes.
//   - Lista paginada con búsqueda en el servidor (usePaginado) y menú ⋮ por fila.
//   - Editar (el nombre validado con RENIEC queda bloqueado mientras no cambie el DNI) y eliminar (borrado lógico).
//   - Autorización biométrica (Ley 29733): sin ella no se registra rostro ni huella; revocar borra la biometría.
//   - Registro facial guiado con la MISMA librería del panel antiguo (frontend/panel/js/escaneoFacial.js):
//     máscara sobre el video, guía de 5 pasos debajo y selector de cámara. Al salir se apaga la cámara.
//   - Tiempo real: área "cuentas" (cualquier cambio en /api/clientes, inscripción, asistencias, pagos...).
import { useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Dropdown from 'react-bootstrap/Dropdown';
import Pagina from '../componentes/Pagina.jsx';
import { Campo } from '../componentes/Campos.jsx';
import { CamposNombre } from '../componentes/Varios.jsx';
import { ControlesPagina, usePaginado } from '../componentes/Paginado.jsx';
import { api } from '../nucleo/api';
import { Swal, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { cargarEscaneo } from '../nucleo/escaneoFacial';
import { SOLO } from '../nucleo/validar';
import { dividirNombre, edadDesde, unirNombre } from '../nucleo/util';

const MAYORIA_EDAD = 18;

// La librería del escaneo usa, en el selector de cámara, dos funciones globales del panel antiguo (common.js)
function globalesDelEscaneo() {
  if (!window.escaparHTML) window.escaparHTML = escaparHTML;
  if (!window.showToast) window.showToast = (m, tipo) => toast(m, tipo);
}

// Campos con data-solo dentro de una ventana de SweetAlert (en el panel antiguo lo hacía common.js)
function soloEnVentana() {
  const popup = Swal.getPopup();
  if (!popup) return;
  popup.addEventListener('input', (e) => {
    const regla = e.target && e.target.dataset && SOLO[e.target.dataset.solo];
    if (!regla) return;
    const limpio = regla(e.target.value);
    if (limpio !== e.target.value) e.target.value = limpio;
  });
}

// Mensaje del servidor (o el de respaldo si no mandó ninguno)
const errorDelServidor = (e, respaldo) => (e.datos && e.datos.error) || respaldo;

export default function Clientes({ sesion, ir, ruta }) {
  const lista = usePaginado('/api/clientes');
  const recargar = lista.recargar;
  useTiempoReal(['cuentas'], () => recargar());

  const [editando, setEditando] = useState(null); // formulario de edición (null = cerrado)
  const [guardando, setGuardando] = useState(false);

  // ---------- Registro facial ----------
  const [facial, setFacial] = useState(null); // { id, nombre, count, antiguos } (null = ventana cerrada)
  const [camaraActiva, setCamaraActiva] = useState(false);
  const [escaneando, setEscaneando] = useState(false);
  const [estadoCamara, setEstadoCamara] = useState({ tipo: 'texto', texto: 'Esperando cámara...' }); // null = oculto
  const [videoOculto, setVideoOculto] = useState(false);
  const [exito, setExito] = useState('');
  const video = useRef(null);
  const lienzo = useRef(null);
  const cajaGuia = useRef(null);
  const flujo = useRef(null);
  const control = useRef(null);
  const activa = useRef(false);
  const temporizadorExito = useRef(null);

  // Al salir del módulo: se cancela el escaneo y se apaga la cámara
  useEffect(() => () => {
    if (control.current) control.current.cancelado = true;
    if (flujo.current) flujo.current.getTracks().forEach(t => t.stop());
    clearTimeout(temporizadorExito.current);
  }, []);

  // Viene de otro módulo con ?openFacial=ID: abre el registro facial una sola vez
  const atendida = useRef(null);
  useEffect(() => {
    const id = new URLSearchParams(String(ruta || '').split('?')[1] || '').get('openFacial');
    if (!id || !lista.datos || atendida.current === ruta) return;
    atendida.current = ruta;
    const c = lista.filas.find(x => String(x.id) === String(id));
    if (c) setTimeout(() => abrirRegistroFacial(c), 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta, lista.datos]);

  // ---------- Editar ----------
  function editarCliente(c) {
    // Nombres y apellidos (los antiguos, guardados en un solo campo, se separan solos)
    const partes = c.nombres ? { nombres: c.nombres, apellidos: c.apellidos || '' } : dividirNombre(c.nombre);
    setEditando({
      id: c.id, documento: c.documento || '', nombres: partes.nombres, apellidos: partes.apellidos,
      telefono: c.telefono || '', correo: c.correo || '', direccion: c.direccion || '',
      original: { documento: c.documento || '', ...partes, verificado: !!c.nombre_verificado }
    });
  }
  // Nombre validado con RENIEC: no se edita (solo cambiando el DNI); el servidor también lo impide
  const nombreFijo = (e) => !!e && e.original.verificado && e.documento.trim() === e.original.documento;
  const poner = (campo) => (valor) => setEditando(e => {
    const n = { ...e, [campo]: valor };
    if (campo === 'documento' && nombreFijo(n)) { n.nombres = e.original.nombres; n.apellidos = e.original.apellidos; }
    return n;
  });

  async function guardarCliente(ev) {
    ev.preventDefault();
    const { id, documento, nombres, apellidos, telefono, correo, direccion } = editando;
    const datos = { documento, nombre: unirNombre(nombres, apellidos), nombres: nombres.trim(), apellidos: apellidos.trim(), telefono, correo, direccion };
    setGuardando(true);
    try {
      await api(id ? `/api/clientes/${id}` : '/api/clientes', { metodo: id ? 'PUT' : 'POST', cuerpo: datos });
      setEditando(null);
      recargar();
    } catch (e) {
      if (e.estado) Swal.fire('Atención', 'Error: ' + errorDelServidor(e, e.message), 'info');
      else Swal.fire('Atención', 'Hubo un error al guardar el cliente.', 'error');
    }
    setGuardando(false);
  }

  async function eliminarCliente(id) {
    const r = await Swal.fire({
      title: 'Confirmación', text: '¿Estás seguro de que deseas eliminar este cliente?', icon: 'warning',
      showCancelButton: true, confirmButtonColor: 'var(--gf-pink)', cancelButtonColor: '#6c757d', confirmButtonText: 'Sí, eliminar'
    });
    if (!r.isConfirmed) return;
    try {
      await api(`/api/clientes/${id}`, { metodo: 'DELETE' });
      Swal.fire('Eliminado', 'El cliente ha sido eliminado con éxito.', 'success');
      recargar();
    } catch (e) {
      Swal.fire('Atención', e.estado ? errorDelServidor(e, e.message) : 'Error de conexión', 'error');
    }
  }

  // ---------- Autorización biométrica (Ley 29733) ----------
  function tieneConsentimiento(c) {
    if (c && c.consentimiento_biometrico) return true;
    Swal.fire({
      icon: 'warning', title: 'Falta la autorización',
      text: 'Antes de registrar rostro o huella, registra la autorización de datos biométricos de la clienta.',
      showCancelButton: true, confirmButtonText: 'Registrar autorización', cancelButtonText: 'Cancelar'
    }).then(r => { if (r.isConfirmed && c) gestionarConsentimiento(c); });
    return false;
  }

  async function gestionarConsentimiento(c) {
    const id = c.id;
    let historial = [], texto = null;
    try {
      [historial, texto] = await Promise.all([api(`/api/clientes/${id}/consentimiento`), api('/api/clientes/consentimiento/texto')]);
    } catch (e) {
      return Swal.fire('Error', e.estado ? errorDelServidor(e, 'No se pudo cargar') : e.message, 'error');
    }
    const filasHistorial = historial.length
      ? historial.map(h => `<tr><td class="text-nowrap">${new Date(h.creado_en).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td>
          <td><span class="badge ${h.accion === 'Otorgado' ? 'bg-success' : 'bg-danger'}">${escaparHTML(h.accion)}</span></td>
          <td class="small">${h.es_menor ? `Menor (${escaparHTML(h.edad)}) · ${escaparHTML(h.apoderado_parentesco || '')}: ${escaparHTML(h.apoderado_nombre || '')} (${escaparHTML(h.apoderado_documento || '')})` : escaparHTML(h.motivo || (h.edad ? h.edad + ' años' : ''))}</td>
          <td class="small">${escaparHTML(h.usuario || '-')}</td></tr>`).join('')
      : '<tr><td colspan="4" class="text-muted text-center">Sin registros</td></tr>';
    const tablaHistorial = `<div class="text-start mt-3"><h6 class="fw-bold">Historial</h6>
      <div class="table-responsive" style="max-height:180px"><table class="table table-sm mb-0"><tbody>${filasHistorial}</tbody></table></div></div>`;

    if (c.consentimiento_biometrico) {
      const r = await Swal.fire({
        title: 'Autorización vigente',
        html: `<p class="mb-1"><b>${escaparHTML(c.nombre)}</b> autorizó el uso de sus datos biométricos.</p>
               <p class="small text-muted">Revocar borra de inmediato sus patrones faciales y huellas; podrá seguir asistiendo con registro manual.</p>${tablaHistorial}`,
        width: 650, showCancelButton: true, showConfirmButton: true,
        confirmButtonText: 'Revocar y borrar biometría', confirmButtonColor: '#d33', cancelButtonText: 'Cerrar'
      });
      if (!r.isConfirmed) return undefined;
      const m = await Swal.fire({
        title: 'Revocar autorización', input: 'text', inputLabel: 'Motivo',
        inputPlaceholder: 'Ej.: la clienta lo solicitó', showCancelButton: true, confirmButtonText: 'Revocar', confirmButtonColor: '#d33',
        inputValidator: (v) => ((!v || v.trim().length < 3) ? 'Indica el motivo' : undefined)
      });
      if (!m.isConfirmed) return undefined;
      try {
        const d = await api(`/api/clientes/${id}/consentimiento/revocar`, { metodo: 'POST', cuerpo: { motivo: m.value.trim() } });
        Swal.fire('Autorización revocada', `Se borraron ${d.patrones} patrón(es) facial(es) y ${d.huellas} huella(s).`, 'success');
      } catch (e) { return Swal.fire('Error', errorDelServidor(e, 'No se pudo revocar'), 'error'); }
      return recargar();
    }

    const r = await Swal.fire({
      title: 'Autorización de datos biométricos',
      width: 700,
      html: `<div class="text-start">
          <p class="mb-2"><b>${escaparHTML(c.nombre)}</b> (DNI ${escaparHTML(c.documento || 'S/D')})</p>
          <div class="small border rounded p-2 bg-light mb-2" style="max-height:150px;overflow:auto">${texto.texto.map(p => `<p class="mb-1">${escaparHTML(p)}</p>`).join('')}</div>
          <label class="form-label small mb-1">Fecha de nacimiento</label>
          <input type="date" id="cs_nacimiento" class="form-control form-control-sm mb-1" value="${escaparHTML(c.fecha_nacimiento || '')}">
          <small id="cs_edad" class="text-muted d-block mb-2"></small>
          <div id="cs_apoderado" class="d-none border rounded p-2 mb-2">
            <div class="alert alert-warning py-1 small mb-2">${escaparHTML(texto.texto_menor)}</div>
            <div class="row g-1 mb-1"><div class="col-6"><input id="cs_ap_nombres" class="form-control form-control-sm" placeholder="Nombres del padre, madre o tutor" maxlength="75"></div>
              <div class="col-6"><input id="cs_ap_apellidos" class="form-control form-control-sm" placeholder="Apellidos" maxlength="75"></div></div>
            <div class="row g-1"><div class="col-6"><input id="cs_ap_doc" class="form-control form-control-sm" placeholder="DNI / CE del apoderado" maxlength="12" data-solo="documento"></div>
            <div class="col-6"><select id="cs_ap_par" class="form-select form-select-sm"><option value="">Parentesco...</option>${texto.parentescos.map(p => `<option>${escaparHTML(p)}</option>`).join('')}</select></div></div>
          </div>
          <div class="form-check"><input class="form-check-input" type="checkbox" id="cs_acepta"><label class="form-check-label" for="cs_acepta">La clienta (o su apoderado) <b>autoriza</b> el tratamiento descrito.</label></div>
        </div>${tablaHistorial}`,
      showCancelButton: true, confirmButtonText: 'Registrar autorización', cancelButtonText: 'Cancelar',
      didOpen: () => {
        soloEnVentana();
        const actualizar = () => {
          const edad = edadDesde(document.getElementById('cs_nacimiento').value);
          document.getElementById('cs_edad').innerText = edad === null ? '' : `${edad} años${edad < texto.mayoria_edad ? ' · menor de edad: autoriza su padre, madre o tutor' : ''}`;
          document.getElementById('cs_apoderado').classList.toggle('d-none', !(edad !== null && edad >= 0 && edad < texto.mayoria_edad));
        };
        document.getElementById('cs_nacimiento').addEventListener('change', actualizar);
        actualizar();
      },
      preConfirm: async () => {
        const valor = (x) => document.getElementById(x).value.trim();
        const cuerpo = {
          acepta: document.getElementById('cs_acepta').checked,
          fecha_nacimiento: document.getElementById('cs_nacimiento').value,
          apoderado_nombre: unirNombre(valor('cs_ap_nombres'), valor('cs_ap_apellidos')),
          apoderado_documento: valor('cs_ap_doc'),
          apoderado_parentesco: document.getElementById('cs_ap_par').value
        };
        try {
          return await api(`/api/clientes/${id}/consentimiento`, { metodo: 'POST', cuerpo });
        } catch (e) { Swal.showValidationMessage(escaparHTML(errorDelServidor(e, 'No se pudo registrar'))); return false; }
      }
    });
    if (!r.isConfirmed) return undefined;
    Swal.fire('Autorización registrada', r.value.es_menor ? `Menor de edad (${r.value.edad} años): quedó registrado su apoderado.` : 'Ya puedes registrar su rostro o huella.', 'success');
    return recargar();
  }

  // Apoderado de un menor: datos, correo para "Mi cuenta" y aviso con foto en cada ingreso
  async function gestionarApoderado(c) {
    const v = (x) => escaparHTML(x || '');
    const ap = dividirNombre(c.apoderado_nombre);
    const r = await Swal.fire({
      title: 'Apoderado de ' + escaparHTML(String(c.nombre || '').split(' ')[0]),
      html: `<div class="text-start small">
          <div class="row g-2 mb-2">
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_nombres">Nombres del padre, madre o tutor</label><input id="ap_nombres" class="form-control form-control-sm" maxlength="75" value="${v(ap.nombres)}"></div>
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_apellidos">Apellidos</label><input id="ap_apellidos" class="form-control form-control-sm" maxlength="75" value="${v(ap.apellidos)}"></div>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_doc">DNI / CE</label><input id="ap_doc" class="form-control form-control-sm" maxlength="12" data-solo="documento" value="${v(c.apoderado_documento)}"></div>
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_par">Parentesco</label><select id="ap_par" class="form-select form-select-sm">${['Madre', 'Padre', 'Tutor legal'].map(p => `<option${c.apoderado_parentesco === p ? ' selected' : ''}>${p}</option>`).join('')}</select></div>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-7"><label class="form-label fw-bold mb-1" for="ap_correo">Correo</label><input id="ap_correo" type="email" class="form-control form-control-sm" maxlength="150" value="${v(c.apoderado_correo)}"></div>
            <div class="col-5"><label class="form-label fw-bold mb-1" for="ap_tel">Celular</label><input id="ap_tel" class="form-control form-control-sm" maxlength="15" data-solo="telefono" value="${v(c.apoderado_telefono)}"></div>
          </div>
          <div class="form-check"><input class="form-check-input" type="checkbox" id="ap_aviso"${c.aviso_ingreso_apoderado ? ' checked' : ''}>
            <label class="form-check-label" for="ap_aviso">El apoderado <b>autoriza</b> recibir un correo en cada ingreso, con la hora y una foto de la cámara de ingreso (recortada al rostro; no se guarda).</label></div>
          <p class="text-muted mt-2 mb-0">Con su DNI y este correo, el apoderado entra a <b>Mi cuenta</b> en la página web y ve la membresía, rutina, asistencias y pagos del menor.</p>
        </div>`,
      showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar', focusConfirm: false,
      didOpen: soloEnVentana,
      preConfirm: async () => {
        const valor = (x) => document.getElementById(x).value.trim();
        const cuerpo = {
          apoderado_nombre: unirNombre(valor('ap_nombres'), valor('ap_apellidos')),
          apoderado_documento: valor('ap_doc'),
          apoderado_parentesco: document.getElementById('ap_par').value,
          apoderado_correo: valor('ap_correo'),
          apoderado_telefono: valor('ap_tel'),
          aviso_ingreso_apoderado: document.getElementById('ap_aviso').checked
        };
        try {
          await api(`/api/clientes/${c.id}/apoderado`, { metodo: 'PUT', cuerpo });
          return true;
        } catch (e) { Swal.showValidationMessage(errorDelServidor(e, 'No se pudo guardar')); return false; }
      }
    });
    if (r.isConfirmed) { toast('Datos del apoderado guardados', 'success'); recargar(); }
  }

  // Verificación del correo desde recepción: se envía un código y la clienta lo dicta
  async function verificarCorreoCliente(c) {
    try {
      await api(`/api/clientes/${c.id}/correo/codigo`, { metodo: 'POST' });
    } catch (e) {
      const msj = errorDelServidor(e, '');
      if (!/hace un momento/.test(msj)) return Swal.fire('No se pudo enviar', msj || 'Error enviando el código', 'error');
    }
    const r = await Swal.fire({
      title: 'Verificar correo',
      html: `Enviamos un código de 6 dígitos a <b>${escaparHTML(c.correo)}</b>.<br><small class="text-muted">Pídele a la clienta que lo revise y te lo dicte.</small>`,
      input: 'text', inputAttributes: { inputmode: 'numeric', maxlength: 6, 'data-solo': 'digitos' }, inputPlaceholder: '000000',
      showCancelButton: true, confirmButtonText: 'Verificar', cancelButtonText: 'Cancelar', showLoaderOnConfirm: true,
      didOpen: soloEnVentana,
      preConfirm: async (codigo) => {
        try {
          await api(`/api/clientes/${c.id}/correo/verificar`, { metodo: 'POST', cuerpo: { codigo: String(codigo || '').trim() } });
          return true;
        } catch (e) { Swal.showValidationMessage(escaparHTML(errorDelServidor(e, 'Código incorrecto'))); return false; }
      }
    });
    if (!r.isConfirmed) return undefined;
    toast('Correo verificado', 'success');
    return recargar();
  }

  // ---------- Huella (simulada, igual que en Inscripción, hasta tener lector real) ----------
  async function agregarHuellaCliente(c) {
    if (!tieneConsentimiento(c)) return;
    const res = await Swal.fire({
      title: 'Registrar Huella', text: `¿${c.nombre} ha colocado el dedo en el sensor biométrico?`, icon: 'info',
      showCancelButton: true, confirmButtonText: 'Sí, capturar huella', cancelButtonText: 'Cancelar'
    });
    if (!res.isConfirmed) return;
    try {
      const d = await api(`/api/clientes/${c.id}/huellas`, { metodo: 'POST' });
      if (d.success) { Swal.fire('Huella Registrada', 'La huella se asoció al cliente.', 'success'); recargar(); }
      else Swal.fire('Error', d.error || 'No se pudo registrar la huella', 'error');
    } catch (e) {
      Swal.fire('Error', e.estado ? errorDelServidor(e, 'No se pudo registrar la huella') : 'Fallo de conexión', 'error');
    }
  }

  async function limpiarPatronesRapido(id) {
    const res = await Swal.fire({
      title: 'Restablecer Biometría', text: '¿Qué datos biométricos deseas borrar de este cliente?', icon: 'question',
      showDenyButton: true, showCancelButton: true,
      confirmButtonColor: '#f192b9', denyButtonColor: '#6f42c1', cancelButtonColor: '#6c757d',
      confirmButtonText: '<i class="fas fa-camera"></i> Solo Rostro',
      denyButtonText: '<i class="fas fa-fingerprint"></i> Solo Huella',
      cancelButtonText: 'Cancelar'
    });
    if (!res.isConfirmed && !res.isDenied) return;
    const [tipo, mensaje] = res.isConfirmed ? ['patrones', 'El rostro ha sido borrado exitosamente.'] : ['huellas', 'La huella ha sido borrada exitosamente.'];
    try {
      await api(`/api/clientes/${id}/${tipo}`, { metodo: 'DELETE' });
      Swal.fire('Restablecido', mensaje, 'success');
      recargar();
    } catch (e) {
      Swal.fire('Error', (e.estado ? errorDelServidor(e, '') : e.message) || 'Ocurrió un problema', 'error');
    }
  }

  // ---------- Registro facial (motor del servidor, ver frontend/panel/js/escaneoFacial.js) ----------
  function abrirRegistroFacial(c) {
    if (!tieneConsentimiento(c)) return;
    setExito('');
    setEscaneando(false);
    setCamaraActiva(false);
    activa.current = false;
    setVideoOculto(false);
    setEstadoCamara({ tipo: 'texto', texto: 'Esperando cámara...' });
    setFacial({ id: c.id, nombre: c.nombre, count: c.patrones_count || 0, antiguos: c.patrones_antiguos || 0 });
  }

  async function iniciarCamara() {
    if (activa.current) return;
    setEstadoCamara({ tipo: 'cargando', texto: 'Iniciando cámara...' });
    let lib;
    try {
      lib = await cargarEscaneo();
      globalesDelEscaneo();
      if (flujo.current) flujo.current.getTracks().forEach(t => t.stop());
      flujo.current = await lib.abrirCamara(video.current);
      setVideoOculto(false);
    } catch (e) {
      setEstadoCamara({ tipo: 'error', texto: lib ? lib.mensajeErrorCamara(e) : e.message });
      return;
    }
    try {
      setEstadoCamara({ tipo: 'cargando', texto: 'Conectando con el motor facial...' });
      await lib.verificarMotor();
    } catch (e) {
      setEstadoCamara({ tipo: 'error', texto: e.message });
      return;
    }
    activa.current = true;
    setCamaraActiva(true);
    setEstadoCamara(null);
  }

  function detenerCamara() {
    activa.current = false;
    setCamaraActiva(false);
    if (control.current) control.current.cancelado = true;
    if (flujo.current) { flujo.current.getTracks().forEach(t => t.stop()); flujo.current = null; }
    if (video.current) video.current.srcObject = null;
    setVideoOculto(true);
    if (cajaGuia.current && window.EscaneoFacial) window.EscaneoFacial.crearGuia(cajaGuia.current); // vuelve al estado inicial
    setEstadoCamara({ tipo: 'texto', texto: 'Cámara inactiva' });
  }

  function cerrarFacial() {
    detenerCamara();
    setFacial(null);
  }

  async function iniciarEscaneoGuiado() {
    if (!activa.current) { Swal.fire('Error', 'Primero inicia la cámara', 'error'); return; }
    if (control.current && !control.current.cancelado) return; // ya hay un escaneo en curso
    const lib = await cargarEscaneo();
    // Guía debajo del video: la bolita sigue la cabeza y el aro marca a dónde llevarla
    const guia = lib.crearGuia(cajaGuia.current);
    setEscaneando(true);
    const clienteId = facial.id; // fijo aunque se abra otro cliente durante el escaneo
    const ctrl = control.current = { cancelado: false };
    try {
      const patrones = await lib.escaneoGuiado({ videoEl: video.current, canvasEl: lienzo.current, control: ctrl, guia });
      if (!patrones) return; // cancelado (ventana cerrada)
      guia.texto('Guardando en el servidor...', 100);
      const d = await api(`/api/clientes/${clienteId}/patrones`, { metodo: 'POST', cuerpo: { patrones } });
      if (d.success) {
        setExito(`¡Se agregaron ${patrones.length} patrones con éxito!`);
        clearTimeout(temporizadorExito.current);
        temporizadorExito.current = setTimeout(() => setExito(''), 3000);
        recargar();
      } else Swal.fire('Error', d.error || 'No se guardaron los patrones', 'error');
    } catch (e) {
      if (e.estado) Swal.fire(e.estado === 409 ? 'Rostro ya registrado' : 'Error', errorDelServidor(e, 'No se guardaron los patrones'), 'error');
      else Swal.fire('Error', e.message || 'Problema de conexión.', 'error');
    } finally {
      ctrl.cancelado = true;
      setEscaneando(false);
    }
  }

  // ---------- Tabla ----------
  function fila(c) {
    const edad = edadDesde(c.fecha_nacimiento);
    const menor = edad !== null && edad < MAYORIA_EDAD;
    const badgeFacial = c.patrones_count > 0
      ? <span title="Facial Registrado"><i className="fas fa-camera fa-lg text-success"></i> <small className="fw-bold text-muted">({c.patrones_count})</small></span>
      : c.patrones_antiguos > 0
        ? <span title="Registrado con el sistema anterior: volver a escanear"><i className="fas fa-camera fa-lg text-warning"></i> <small className="fw-bold text-warning">Re-escanear</small></span>
        : <span title="Sin registro facial"><i className="fas fa-camera fa-lg text-secondary opacity-25"></i></span>;
    const badgeHuella = c.huella_count > 0
      ? <span title="Huella Registrada"><i className="fas fa-fingerprint fa-lg text-success"></i></span>
      : <span title="Sin huella"><i className="fas fa-fingerprint fa-lg text-secondary opacity-25"></i></span>;
    const badgeConsentimiento = c.consentimiento_biometrico
      ? <span className="badge bg-success" title="Autorización vigente">Vigente{menor ? ' · menor' : ''}</span>
      : (c.patrones_count || c.huella_count)
        ? <span className="badge bg-danger" title="Tiene biometría pero no autorización: el escáner no la reconoce">Falta</span>
        : <span className="badge bg-light text-muted border">No</span>;
    return (
      <tr key={c.id} className="align-middle">
        <td>{c.id}</td>
        <td className="fw-bold">{c.documento || '-'}</td>
        <td>{c.nombre}{c.rutina_actual ? <div className="small text-muted"><i className="fas fa-dumbbell me-1"></i>{c.rutina_actual}</div> : null}</td>
        <td>{c.telefono || '-'}</td>
        <td>
          {c.correo || '-'}
          {c.correo ? (c.correo_verificado
            ? <> <i className="fas fa-check-circle text-success" title="Correo verificado"></i></>
            : <> <button type="button" className="btn btn-link btn-sm p-0 ms-1" onClick={() => verificarCorreoCliente(c)} title="Enviar código para verificar el correo">Verificar</button></>) : null}
        </td>
        <td className="text-center">{badgeFacial}</td>
        <td className="text-center">{badgeHuella}</td>
        <td className="text-center">{badgeConsentimiento}</td>
        <td style={{ whiteSpace: 'nowrap' }}>
          {menor && !c.apoderado_correo ? <button type="button" className="btn btn-sm btn-warning me-1" onClick={() => gestionarApoderado(c)} title="Falta el correo del apoderado"><i className="fas fa-child"></i></button> : null}
          <button type="button" className="btn btn-sm btn-outline-primary me-1" onClick={() => editarCliente(c)} title="Editar datos"><i className="fas fa-edit"></i></button>
          <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => abrirRegistroFacial(c)} title="Registrar rostro"><i className="fas fa-camera"></i></button>
          <Dropdown className="d-inline-block">
            {/* bsPrefix="btn": el botón ⋮ sin la flechita de "dropdown-toggle", como en el panel antiguo */}
            <Dropdown.Toggle as="button" type="button" bsPrefix="btn" className="btn-sm btn-outline-dark" title="Más opciones"><i className="fas fa-ellipsis-v px-1"></i></Dropdown.Toggle>
            <Dropdown.Menu align="end" className="shadow-sm" popperConfig={{ strategy: 'fixed' }}>
              {menor ? (
                <Dropdown.Item as="button" type="button" onClick={() => gestionarApoderado(c)}>
                  <i className="fas fa-child fa-fw me-2 text-info"></i>Apoderado{c.aviso_ingreso_apoderado ? <> <small className="text-muted">(aviso con foto)</small></> : null}
                </Dropdown.Item>
              ) : null}
              <Dropdown.Item as="button" type="button" onClick={() => gestionarConsentimiento(c)}><i className="fas fa-user-shield fa-fw me-2"></i>Autorización biométrica</Dropdown.Item>
              <Dropdown.Item as="button" type="button" onClick={() => agregarHuellaCliente(c)}><i className="fas fa-fingerprint fa-fw me-2 text-success"></i>Registrar huella</Dropdown.Item>
              <Dropdown.Item as="button" type="button" onClick={() => limpiarPatronesRapido(c.id)}><i className="fas fa-sync-alt fa-fw me-2 text-warning"></i>Restablecer biometría</Dropdown.Item>
              <Dropdown.Divider />
              <Dropdown.Item as="button" type="button" className="text-danger" onClick={() => eliminarCliente(c.id)}><i className="fas fa-trash fa-fw me-2"></i>Eliminar clienta</Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>
        </td>
      </tr>
    );
  }

  const fijo = nombreFijo(editando);

  return (
    <Pagina titulo="Gestión de Clientes" sesion={sesion} ir={ir}>
      <div className="mb-3">
        <div className="input-group" style={{ maxWidth: 400 }}>
          <span className="input-group-text"><i className="fas fa-search"></i></span>
          <input type="text" className="form-control" id="buscador-clientes" placeholder="Buscar por DNI, Nombre..." autoComplete="off"
            value={lista.q} onChange={(e) => lista.buscar(e.target.value)} />
        </div>
      </div>
      <div className="table-container">
        <table className="table table-hover align-middle">
          <thead className="table-active">
            <tr>
              <th>ID</th>
              <th>Documento</th>
              <th>Nombre</th>
              <th>Teléfono</th>
              <th>Correo</th>
              <th className="text-center"><i className="fas fa-camera"></i> Facial</th>
              <th className="text-center"><i className="fas fa-fingerprint"></i> Huella</th>
              <th className="text-center" title="Autorización para datos biométricos (Ley 29733)"><i className="fas fa-user-shield"></i> Autorización</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody id="tabla-clientes">
            {lista.error && !lista.datos ? <tr><td colSpan={9} className="text-center text-danger">Error cargando los datos</td></tr>
              : lista.cargando ? <tr><td colSpan={9} className="text-center">Cargando clientes...</td></tr>
                : !lista.filas.length ? <tr><td colSpan={9} className="text-center">No se encontraron clientas</td></tr>
                  : lista.filas.map(fila)}
          </tbody>
        </table>
        <div id="paginacion-clientes"><ControlesPagina lista={lista} /></div>
      </div>

      {/* Crear / Editar Cliente */}
      <Modal show={!!editando} onHide={() => setEditando(null)} id="modalCliente" aria-labelledby="modalClienteLabel">
        {editando ? (
          <form id="formCliente" onSubmit={guardarCliente}>
            <Modal.Header closeButton><Modal.Title as="h5" className="fw-bold" id="modalClienteLabel">{editando.id ? 'Editar Cliente' : 'Nuevo Cliente'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <Campo etiqueta="Documento" valor={editando.documento} alCambiar={poner('documento')} validar="dni" obligatorio clase="mb-3" id="documento" />
              <div className="mb-3">
                <CamposNombre nombres={editando.nombres} apellidos={editando.apellidos} alCambiarNombres={poner('nombres')} alCambiarApellidos={poner('apellidos')} readOnly={fijo} />
                <small className="text-success fw-semibold" id="nombre_reniec">{fijo ? <><i className="fas fa-lock me-1"></i>Validado con RENIEC: solo cambia si cambias el DNI</> : null}</small>
              </div>
              <Campo etiqueta="Teléfono" tipo="tel" valor={editando.telefono} alCambiar={poner('telefono')} validar="celular" obligatorio placeholder="9XXXXXXXX" clase="mb-3" id="telefono" />
              <Campo etiqueta="Correo Electrónico" tipo="email" valor={editando.correo} alCambiar={poner('correo')} validar="correo" obligatorio clase="mb-3" id="correo" />
              <Campo etiqueta="Dirección" valor={editando.direccion} alCambiar={poner('direccion')} obligatorio maxLength={255} clase="mb-3" id="direccion" />
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setEditando(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym text-white fw-bold" disabled={guardando}>Guardar Cambios</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Registro Facial */}
      <Modal show={!!facial} onHide={cerrarFacial} backdrop="static" centered size="lg" id="modalFacial" aria-labelledby="modalFacialLabel">
        {facial ? (
          <>
            <Modal.Header closeButton><Modal.Title as="h5" className="fw-bold" id="modalFacialLabel">Registro Facial — {facial.nombre}</Modal.Title></Modal.Header>
            <Modal.Body className="text-center">
              <div className="alert alert-info" id="facial_info">
                Este cliente tiene <b>{facial.count} patrón(es) facial(es)</b> registrado(s).
                {facial.antiguos > 0 && facial.count === 0 ? <><br /><span className="text-danger fw-bold">Sus {facial.antiguos} patrones son del sistema anterior: hay que volver a escanearlo para que sea reconocido.</span></> : null}
                <br />Pulsa &quot;Iniciar Cámara&quot; para capturar más y mejorar el reconocimiento. Si suele venir con gorra, escanéalo también con gorra.
              </div>

              <div id="scan-success-msg" className={`alert alert-success fw-bold${exito ? '' : ' d-none'}`}>
                {exito ? <><i className="fas fa-check-circle me-2"></i> {exito}</> : null}
              </div>

              {/* La librería pone aquí, encima del video, la lista para elegir la cámara (si hay más de una) */}
              <div>
                <div className="position-relative bg-dark rounded mx-auto" style={{ width: '100%', maxWidth: 640, height: 480, overflow: 'hidden' }}>
                  <video id="videoElement" ref={video} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: videoOculto ? 'none' : 'block' }}></video>
                  <canvas id="canvasElement" ref={lienzo} className="position-absolute top-0 start-0" style={{ width: '100%', height: '100%', transform: 'scaleX(-1)' }}></canvas>
                </div>
              </div>
              {/* Guía del escaneo DEBAJO del video (nada encima de la cara): la dibuja la librería */}
              <div id="scan-guia" ref={cajaGuia} className="mx-auto mt-3" style={{ maxWidth: 640 }}></div>
              <div className="mt-2 text-muted fw-bold" id="camera-status" style={{ display: estadoCamara ? 'block' : 'none' }}>
                {estadoCamara && estadoCamara.tipo === 'cargando' ? <><i className="fas fa-spinner fa-spin me-2"></i> {estadoCamara.texto}</>
                  : estadoCamara && estadoCamara.tipo === 'error' ? <><i className="fas fa-exclamation-triangle text-danger"></i> {estadoCamara.texto}</>
                    : estadoCamara ? estadoCamara.texto : null}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={cerrarFacial}>Cerrar</button>
              <button type="button" className="btn btn-primary" onClick={iniciarCamara}><i className="fas fa-video me-2"></i>Iniciar Cámara</button>
              <button type="button" className="btn btn-gym text-white fw-bold" id="btn-capture" disabled={!camaraActiva || escaneando} onClick={iniciarEscaneoGuiado}><i className="fas fa-crosshairs me-2"></i>Iniciar Escaneo Guiado</button>
            </Modal.Footer>
          </>
        ) : null}
      </Modal>
    </Pagina>
  );
}
