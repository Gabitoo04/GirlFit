// =============================================
// GIRL FIT - Gestión de Clientes y registro facial
// =============================================
// Pasado a React desde frontend/panel/js/clientes.js. Mismas rutas de la API, mismos cuerpos y mensajes.
//   - Lista paginada con búsqueda en el servidor (usePaginado) y menú ⋮ por fila.
//   - Editar (el nombre validado con RENIEC queda bloqueado mientras no cambie el DNI) y eliminar (borrado lógico).
//   - Autorización biométrica (Ley 29733): sin ella no se registra rostro ni huella; revocar borra la biometría.
//   - Registro facial guiado con la MISMA librería del panel antiguo (frontend/panel/js/escaneoFacial.js):
//     máscara sobre el video, guía de 5 pasos debajo y selector de cámara. Al salir se apaga la cámara.
//   - Diseño del prototipo: membresía, vencimiento y estado en la lista, filtros por estado y ficha lateral al tocar a la clienta.
//   - Tiempo real: área "cuentas" (cualquier cambio en /api/clientes, inscripción, asistencias, pagos...).
import { useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Offcanvas from 'react-bootstrap/Offcanvas';
import Pagina from '../componentes/Pagina.jsx';
import { Campo } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Buscador, Estado, FilaVacia, FiltrosRapidos, nombrePropio, FilasCargando } from '../componentes/Ui.jsx';
import { CamposNombre } from '../componentes/Varios.jsx';
import { ControlesPagina, usePaginado } from '../componentes/Paginado.jsx';
import { api } from '../nucleo/api';
import { Swal, confirmar, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { cargarEscaneo } from '../nucleo/escaneoFacial';
import { rangoFecha } from '../nucleo/fechas';
import { registrarHuella, mensajeErrorHuella } from '../nucleo/huella';
import { SOLO } from '../nucleo/validar';
import { dividirNombre, edadDesde, unirNombre } from '../nucleo/util';
import './Clientes.css';
import HistorialClienta from './HistorialClienta.jsx';

const MAYORIA_EDAD = 18;

// Filtros por estado de la membresía (los cuenta el servidor con la misma búsqueda)
const FILTROS = [['todas', 'Todas'], ['Activa', 'Activas'], ['Por vencer', 'Por vencer'], ['Vencida', 'Vencidas'], ['Congelada', 'Congeladas'], ['Sin membresía', 'Sin membresía']];
const TIPO_ESTADO = { Activa: 'ok', 'Por vencer': 'aviso', Vencida: 'error', Congelada: 'info', 'Sin membresía': 'neutro' };
const iniciales = (n) => nombrePropio(n).split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';
// Avatar: la foto de perfil que la clienta subió en su app (la ve recepción para reconocerla) o sus iniciales
function AvatarClienta({ c, grande = false }) {
  if (c.foto_version) return <img className={`cli-avatar cli-avatar-foto${grande ? ' grande' : ''}`} src={`/api/clientes/${c.id}/foto?v=${c.foto_version}`} alt={`Foto de ${nombrePropio(c.nombre)}`} />;
  return <span className={`cli-avatar${grande ? ' grande' : ''}`}>{iniciales(c.nombre)}</span>;
}
// Pidió eliminar su cuenta desde la app: fecha en que se borran sus datos (30 días después)
const fechaBorrado = (c) => {
  if (!c.eliminacion_pedida_en) return null;
  const d = new Date(new Date(c.eliminacion_pedida_en).getTime() + 30 * 86400000);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};
// "2026-12-06" (solo fecha) se lee como día local; una fecha con hora se pasa a la hora de Perú
const fechaCorta = (f) => (f ? (/^\d{4}-\d{2}-\d{2}$/.test(String(f)) ? new Date(`${f}T12:00:00`) : new Date(f)).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
function haceCuanto(f) {
  if (!f) return 'Aún no viene';
  const d = new Date(f); const hoy = new Date();
  const dias = Math.floor((new Date(hoy.toDateString()) - new Date(d.toDateString())) / 86400000);
  const hora = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
  return dias <= 0 ? `Hoy, ${hora}` : dias === 1 ? `Ayer, ${hora}` : dias < 30 ? `Hace ${dias} días` : d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
}
// "En 3 días", "Venció hace 5 d" o la fecha
function textoVence(c) {
  if (!c.vence) return '—';
  if (c.dias_restantes < 0) return `Venció hace ${-c.dias_restantes} d`;
  if (c.dias_restantes === 0) return 'Vence hoy';
  if (c.dias_restantes <= 7) return `En ${c.dias_restantes} día${c.dias_restantes === 1 ? '' : 's'}`;
  return fechaCorta(c.vence);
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
  const [filtro, setFiltro] = useState('todas');
  const lista = usePaginado('/api/clientes', { extra: { resumen: '1', ...(filtro === 'todas' ? {} : { membresia: filtro }) } });
  const [ficha, setFicha] = useState(null); // clienta abierta en la ficha lateral (null = cerrada)
  const [detalle, setDetalle] = useState(null); // datos extra de la ficha (asistencias, socia desde)
  const recargar = lista.recargar;
  const [historial, setHistorial] = useState(null); // membresías y pagos de la clienta abierta
  const recargarFicha = () => {
    if (!ficha) return;
    api(`/api/clientes/${ficha.id}/ficha`).then(setDetalle).catch(() => {});
    api(`/api/clientes/${ficha.id}/historial`).then(setHistorial).catch(() => {});
  };
  useTiempoReal(['cuentas'], () => { recargar(); recargarFicha(); });
  const puede = (m) => sesion.opciones === null || sesion.opciones.includes(m);

  // La ficha muestra siempre la versión más reciente de la clienta (la lista se recarga en tiempo real)
  const enFicha = ficha ? (lista.filas.find(x => x.id === ficha.id) || ficha) : null;
  function abrirFicha(c) {
    setFicha(c); setDetalle(null); setHistorial(null);
    api(`/api/clientes/${c.id}/ficha`).then(setDetalle).catch(() => setDetalle({ error: true }));
    api(`/api/clientes/${c.id}/historial`).then(setHistorial).catch(() => setHistorial({ error: true }));
  }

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

  // Viene de Inscripción con ?buscar=DNI (esa clienta ya estaba inscrita): la busca en la lista y abre su ficha
  const buscada = useRef(null);
  useEffect(() => {
    const dni = new URLSearchParams(String(ruta || '').split('?')[1] || '').get('buscar');
    if (!dni || buscada.current === ruta) return;
    buscada.current = ruta;
    lista.buscar(dni);
    api(`/api/clientes?resumen=1&pagina=1&por_pagina=5&q=${encodeURIComponent(dni)}`)
      .then(d => { const c = (d.filas || []).find(x => String(x.documento) === dni); if (c) abrirFicha(c); })
      .catch(() => { /* queda la búsqueda en la lista */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta]);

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

  // Derecho de cancelación (Ley 29733): la clienta pide en recepción que borren sus datos. Se confirma escribiendo su DNI
  // (mirándolo en su documento). La fila queda como "Eliminado" con sus pagos sin nombre; los datos personales se vacían.
  async function borrarDatosAPedido(c) {
    const r = await Swal.fire({
      icon: 'warning', title: 'Borrar los datos de la clienta',
      html: `<div class="text-start small">
          <p>Hazlo solo si <b>${escaparHTML(c.nombre)}</b> lo pidió (derecho de cancelación, Ley 29733). <b>No se puede deshacer.</b></p>
          <p class="mb-1"><b>Se borra:</b> nombre, DNI, correo, celular, dirección, fecha de nacimiento, apoderado, foto, fotos de progreso,
            rostro, huella, datos del ciclo y su acceso a Mi cuenta y a la app. Sus membresías activas se cancelan.</p>
          <p class="mb-2"><b>Se conserva sin su nombre:</b> los pagos y las notas de venta (la ley obliga a guardarlos).</p>
          <label class="form-label fw-bold mb-1" for="gf_dni_borrar">Para confirmar, escribe su DNI (míralo en su documento)</label>
        </div>`,
      input: 'text', inputAttributes: { id: 'gf_dni_borrar', inputmode: 'numeric', maxlength: 12, autocomplete: 'off' },
      showCancelButton: true, confirmButtonText: 'Borrar sus datos', cancelButtonText: 'Cancelar', confirmButtonColor: '#d33', focusCancel: true,
      inputValidator: (v) => (!String(v || '').trim() ? 'Escribe el DNI de la clienta' : undefined),
      showLoaderOnConfirm: true,
      preConfirm: async (dni) => {
        try { return await api(`/api/clientes/${c.id}/borrar-datos`, { metodo: 'POST', cuerpo: { documento: String(dni).trim() } }); }
        catch (e) { Swal.showValidationMessage(e.estado ? errorDelServidor(e, e.message) : 'Error de conexión'); return false; }
      }
    });
    if (!r.isConfirmed) return;
    toast('Datos borrados', 'success');
    recargar();
  }

  async function eliminarCliente(c) {
    const ok = await confirmar({
      titulo: 'Eliminar clienta', peligro: true, boton: 'Sí, eliminar',
      html: `<b>${escaparHTML(c.nombre)}</b> dejará de verse en la lista y se cancelarán sus membresías activas. También se borran su rostro y huella.`
    });
    if (!ok) return;
    try {
      await api(`/api/clientes/${c.id}`, { metodo: 'DELETE' });
      toast('Clienta eliminada', 'success');
      recargar();
    } catch (e) {
      Swal.fire('Atención', e.estado ? errorDelServidor(e, e.message) : 'Error de conexión', 'error');
    }
  }

  // ---------- Autorización biométrica (Ley 29733) ----------
  function tieneConsentimiento(c) {
    if (c && c.consentimiento_biometrico) return true;
    Swal.fire({
      icon: 'warning', title: 'Falta el permiso',
      text: 'Antes de registrar el rostro o la huella, registra el permiso de uso de rostro/huella de la clienta.',
      showCancelButton: true, confirmButtonText: 'Registrar permiso', cancelButtonText: 'Cancelar'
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
        confirmButtonText: 'Revocar y borrar rostro/huella', confirmButtonColor: '#d33', cancelButtonText: 'Cerrar'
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
          <input type="date" id="cs_nacimiento" class="form-control form-control-sm mb-1" min="${rangoFecha('nacimiento').min}" max="${rangoFecha('nacimiento').max}" value="${escaparHTML(c.fecha_nacimiento || '')}">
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
    // Otro familiar (Tía, Abuela...): se guarda con su nombre
    const otroFamiliar = !!c.apoderado_parentesco && !['Madre', 'Padre', 'Tutor legal'].includes(c.apoderado_parentesco);
    const r = await Swal.fire({
      title: 'Apoderado de ' + escaparHTML(String(c.nombre || '').split(' ')[0]),
      html: `<div class="text-start small">
          <div class="row g-2 mb-2">
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_nombres">Nombres del padre, madre o tutor</label><input id="ap_nombres" class="form-control form-control-sm" maxlength="75" value="${v(ap.nombres)}"></div>
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_apellidos">Apellidos</label><input id="ap_apellidos" class="form-control form-control-sm" maxlength="75" value="${v(ap.apellidos)}"></div>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_doc">DNI / CE</label><input id="ap_doc" class="form-control form-control-sm" maxlength="12" data-solo="documento" value="${v(c.apoderado_documento)}"></div>
            <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_par">Parentesco</label><select id="ap_par" class="form-select form-select-sm">${['Madre', 'Padre', 'Tutor legal'].map(p => `<option${c.apoderado_parentesco === p ? ' selected' : ''}>${p}</option>`).join('')}<option value="__otro"${otroFamiliar ? ' selected' : ''}>Otro familiar (tío, abuela...)</option></select>
              <input id="ap_par_otro" class="form-control form-control-sm mt-1${otroFamiliar ? '' : ' d-none'}" maxlength="20" placeholder="¿Qué familiar es? Ej.: Tía" aria-label="¿Qué familiar es?" value="${otroFamiliar ? v(c.apoderado_parentesco) : ''}"></div>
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
      didOpen: (popup) => {
        soloEnVentana(popup);
        const par = document.getElementById('ap_par'), otro = document.getElementById('ap_par_otro');
        par.addEventListener('change', () => { otro.classList.toggle('d-none', par.value !== '__otro'); if (par.value === '__otro') otro.focus(); });
      },
      preConfirm: async () => {
        const valor = (x) => document.getElementById(x).value.trim();
        const cuerpo = {
          apoderado_nombre: unirNombre(valor('ap_nombres'), valor('ap_apellidos')),
          apoderado_documento: valor('ap_doc'),
          apoderado_parentesco: document.getElementById('ap_par').value === '__otro' ? valor('ap_par_otro') : document.getElementById('ap_par').value,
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
  // Clic en el nombre: su rutina por días, con acceso a Rutinas si el perfil puede entrar
  async function verRutina(c) {
    const nombre = escaparHTML(nombrePropio(c.nombre));
    Swal.fire({ title: `Rutina de ${nombre}`, html: '<p class="text-muted my-3">Cargando…</p>', showConfirmButton: false, showCloseButton: true });
    let r;
    try { r = await api(`/api/clientes/${c.id}/rutina`); } catch (e) { return Swal.fire('Error', 'No se pudo cargar la rutina.', 'error'); }
    if (!r) return Swal.fire({ title: `Rutina de ${nombre}`, text: 'Ya no tiene una rutina asignada.', icon: 'info' });
    const e = escaparHTML;
    const cuerpo = r.dias && r.dias.length
      ? r.dias.map(d => `<div class="rutina-dia"><div class="rutina-dia-nombre">${e(d.dia)}</div>` +
          d.musculos.map(m => `<div class="rutina-musculo"><b>${e(m.nombre)}:</b> ${e(m.ejercicios.join(', '))}</div>`).join('') + '</div>').join('')
      : `<p style="white-space:pre-line">${e(r.texto || 'Sin ejercicios cargados.')}</p>`;
    const puedeRutinas = sesion.opciones === null || sesion.opciones.includes('rutinas');
    const res = await Swal.fire({
      title: `Rutina de ${nombre}`,
      html: `<div class="rutina-ficha"><div class="rutina-ficha-nombre"><i class="fas fa-dumbbell me-2"></i>${e(r.nombre)}</div>` +
        `<div class="small text-muted mb-2">${e(r.dias_semana || '')}${r.desde ? ` · desde el ${e(r.desde)}` : ''}</div>` +
        (r.observaciones ? `<div class="small mb-2"><b>Indicaciones:</b> ${e(r.observaciones)}</div>` : '') + cuerpo + '</div>',
      width: 560, showCloseButton: true,
      showConfirmButton: puedeRutinas, confirmButtonText: '<i class="fas fa-dumbbell me-1"></i> Ir a Rutinas', confirmButtonColor: '#f192b9', cancelButtonColor: '#6c757d',
      showCancelButton: true, cancelButtonText: 'Cerrar'
    });
    if (res.isConfirmed) ir('/rutinas');
  }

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

  // ---------- Huella (lector del equipo: Windows Hello u otro compatible) ----------
  async function agregarHuellaCliente(c) {
    if (!tieneConsentimiento(c)) return;
    Swal.fire({ title: 'Registrar huella', text: `Pide a ${c.nombre} que apoye el dedo en el lector.`, icon: 'info', showConfirmButton: false, allowOutsideClick: false });
    try {
      await registrarHuella(`/api/clientes/${c.id}/huellas`);
      Swal.fire('Huella registrada', 'Ya puede marcar su asistencia con la huella.', 'success');
      recargar();
    } catch (e) {
      Swal.fire('No se registró la huella', e.estado ? errorDelServidor(e, 'No se pudo registrar la huella') : mensajeErrorHuella(e), 'warning');
    }
  }

  async function limpiarPatronesRapido(id) {
    const res = await Swal.fire({
      title: 'Borrar datos biométricos', text: '¿Qué deseas borrar de esta clienta?', icon: 'question',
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
    if (cajaGuia.current) cargarEscaneo().then(lib => cajaGuia.current && lib.crearGuia(cajaGuia.current)).catch(() => {}); // vuelve al estado inicial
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
  // Biometría y permiso de una clienta (ficha y menú)
  function estadoBio(c) {
    const edad = edadDesde(c.fecha_nacimiento);
    const menor = edad !== null && edad < MAYORIA_EDAD;
    const rostro = c.patrones_count > 0 ? 'ok' : c.patrones_antiguos > 0 ? 'aviso' : '';
    const permiso = menor && !c.apoderado_correo ? <Estado tipo="error">Menor: falta apoderado</Estado>
      : c.consentimiento_biometrico ? <Estado tipo="ok">Permiso vigente{menor ? ' · menor' : ''}</Estado>
        : (c.patrones_count || c.huella_count) ? <span title="Tiene rostro o huella pero no permiso: el escáner no la reconoce"><Estado tipo="error">Falta permiso</Estado></span>
          : <Estado tipo="aviso">Falta permiso</Estado>;
    return { menor, rostro, huella: c.huella_count > 0, permiso };
  }

  const menuDe = (c, menor) => [
    { texto: 'Editar datos', icono: 'fa-edit', onClick: () => editarCliente(c) },
    { texto: 'Registrar rostro', icono: 'fa-camera', onClick: () => abrirRegistroFacial(c) },
    { texto: 'Registrar huella', icono: 'fa-fingerprint', onClick: () => agregarHuellaCliente(c) },
    { texto: 'Permiso de uso de rostro/huella', icono: 'fa-user-shield', onClick: () => gestionarConsentimiento(c) },
    { texto: 'Apoderado (padre, madre o tutor)', icono: 'fa-child', oculto: !menor, onClick: () => gestionarApoderado(c) },
    { texto: 'Verificar correo', icono: 'fa-envelope', oculto: !c.correo || !!c.correo_verificado, onClick: () => verificarCorreoCliente(c) },
    { texto: 'Borrar datos biométricos', icono: 'fa-eraser', onClick: () => limpiarPatronesRapido(c.id) },
    { separador: true },
    { texto: 'Borrar sus datos (lo pidió)', icono: 'fa-user-slash', peligro: true, onClick: () => borrarDatosAPedido(c) },
    { texto: 'Eliminar clienta', icono: 'fa-trash', peligro: true, onClick: () => eliminarCliente(c) }
  ];

  function fila(c) {
    const { menor } = estadoBio(c);
    const abrir = () => abrirFicha(c);
    return (
      <tr key={c.id} className="cli-fila" onClick={abrir} tabIndex={0} title={`Ver la ficha de ${nombrePropio(c.nombre)}`}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) abrir(); }}>
        <td>
          <div className="cli-persona">
            <AvatarClienta c={c} />
            <div className="cli-persona-texto">
              <span className="cli-nombre">{nombrePropio(c.nombre)}{c.rutina_actual ? <i className="fas fa-dumbbell cli-rutina" title={`Rutina: ${c.rutina_actual}`}></i> : null}{menor ? <span className="cli-menor">Menor</span> : null}</span>
              {fechaBorrado(c) ? <span className="cli-ultima text-danger fw-bold" title="Si vuelve a ingresar a su app antes de esa fecha, recupera su cuenta"><i className="fas fa-user-slash me-1"></i>Pidió eliminar su cuenta · se borra el {fechaBorrado(c)}</span>
                : <span className="cli-ultima">Última visita: {haceCuanto(c.ultima_visita)}</span>}
            </div>
          </div>
        </td>
        <td className="cli-num">{c.documento || '-'}</td>
        <td className="d-none d-md-table-cell">{c.membresia || <span className="text-muted">—</span>}</td>
        <td className={`d-none d-sm-table-cell cli-vence${c.estado_membresia === 'Vencida' ? ' vencida' : c.estado_membresia === 'Por vencer' ? ' pronto' : ''}`}>{textoVence(c)}</td>
        <td><Estado tipo={TIPO_ESTADO[c.estado_membresia] || 'neutro'}>{c.estado_membresia}</Estado></td>
        <td className="text-nowrap text-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <AccionesFila menu={menuDe(c, menor)} />
          <button type="button" className="cli-flecha" onClick={abrir} aria-label={`Ver la ficha de ${nombrePropio(c.nombre)}`}><i className="fas fa-chevron-right"></i></button>
        </td>
      </tr>
    );
  }

  // ---------- Ficha lateral ----------
  function renderFicha() {
    const c = enFicha;
    const bio = estadoBio(c);
    const d = detalle;
    const dias = c.dias_restantes;
    const grande = c.estado_membresia === 'Sin membresía' ? null : c.estado_membresia === 'Congelada' ? { n: <i className="fas fa-snowflake"></i>, t: 'congelada hoy' }
      : dias < 0 ? { n: -dias, t: `día${dias === -1 ? '' : 's'} desde que venció` } : { n: dias, t: `día${dias === 1 ? '' : 's'} restante${dias === 1 ? '' : 's'}` };
    const telefono = String(c.telefono || '').replace(/\D/g, '');
    const puedeCongelar = puede('membresias') && d && d.membresia_id && ['Activa', 'Por vencer'].includes(c.estado_membresia);
    return (
      <>
        <Offcanvas.Header closeButton className="cli-ficha-cabecera">
          <AvatarClienta c={c} grande />
          <div className="flex-grow-1 min-w-0">
            <Offcanvas.Title as="h5" className="cli-ficha-nombre">{nombrePropio(c.nombre)}</Offcanvas.Title>
            <div className="small text-muted">DNI {c.documento || 'S/D'}{c.telefono ? ` · ${c.telefono}` : ''}</div>
          </div>
        </Offcanvas.Header>
        <Offcanvas.Body className="cli-ficha" id="ficha-clienta">
          <section className="cli-membresia">
            <div className="d-flex justify-content-between align-items-center gap-2">
              <b>{c.membresia || 'Sin membresía'}</b>
              <Estado tipo={TIPO_ESTADO[c.estado_membresia] || 'neutro'}>{c.estado_membresia}</Estado>
            </div>
            {grande ? <div className="cli-dias"><span>{grande.n}</span>{grande.t}</div> : <p className="small text-muted my-2">No tiene una membresía registrada.</p>}
            {c.vence ? <span className="small text-muted">{dias < 0 ? 'Venció' : 'Vence'} el {fechaCorta(c.vence)}</span> : null}
          </section>

          <div className="cli-acciones">
            {puede('pagos') ? <button type="button" className="btn btn-gym fw-bold" onClick={() => ir(`/pagos?renovar=${c.id}`)}><i className="fas fa-sync-alt me-2"></i>{c.estado_membresia === 'Sin membresía' ? 'Vender membresía' : 'Renovar'}</button> : null}
            {puedeCongelar ? <button type="button" className="btn btn-outline-dark fw-bold" onClick={() => ir(`/membresias?congelar=${d.membresia_id}`)}><i className="fas fa-snowflake me-2"></i>Congelar</button> : null}
            {telefono.length >= 9 ? <a className="btn btn-outline-dark fw-bold" href={`https://wa.me/51${telefono.slice(-9)}`} target="_blank" rel="noopener noreferrer"><i className="fab fa-whatsapp me-2"></i>WhatsApp</a> : null}
          </div>

          <section>
            <h6 className="cli-ficha-titulo">Últimas asistencias</h6>
            {!d ? <p className="small text-muted">Cargando…</p> : d.error ? <p className="small text-danger">No se pudieron cargar.</p>
              : !d.asistencias.length ? <p className="small text-muted">Todavía no registra asistencias.</p> : (
                <ul className="cli-asistencias">
                  {d.asistencias.map(a => {
                    const f = new Date(a);
                    return <li key={a}><span>{f.toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: 'short' })}</span><span>{f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}</span></li>;
                  })}
                </ul>
              )}
          </section>

          <HistorialClienta key={c.id} datos={historial} />

          <section>
            <h6 className="cli-ficha-titulo">Rostro y huella</h6>
            <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
              <span className={`bio-icono ${bio.rostro}`} title={bio.rostro === 'ok' ? 'Rostro registrado' : bio.rostro === 'aviso' ? 'Hay que volver a escanear el rostro' : 'Sin rostro registrado'}><i className="fas fa-camera"></i></span>
              <span className={`bio-icono ${bio.huella ? 'ok' : ''}`} title={bio.huella ? 'Huella registrada' : 'Sin huella registrada'}><i className="fas fa-fingerprint"></i></span>
              {bio.permiso}
            </div>
            <div className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => abrirRegistroFacial(c)}><i className="fas fa-camera me-1"></i>Rostro</button>
              <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => agregarHuellaCliente(c)}><i className="fas fa-fingerprint me-1"></i>Huella</button>
              <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => gestionarConsentimiento(c)}><i className="fas fa-user-shield me-1"></i>Permiso</button>
            </div>
          </section>

          <section className="cli-datos">
            <h6 className="cli-ficha-titulo">Datos</h6>
            <div><i className="fas fa-envelope"></i>{c.correo || 'Sin correo'}{c.correo ? (c.correo_verificado ? <i className="fas fa-check-circle text-success ms-1" title="Correo verificado"></i>
              : <button type="button" className="btn btn-link btn-sm p-0 ms-2" onClick={() => verificarCorreoCliente(c)}>Verificar</button>) : null}</div>
            <div><i className="fas fa-map-marker-alt"></i>{c.direccion || 'Sin dirección'}</div>
            {bio.menor ? <div><i className="fas fa-child"></i>Apoderado: {c.apoderado_nombre || 'falta registrarlo'} <button type="button" className="btn btn-link btn-sm p-0 ms-2" onClick={() => gestionarApoderado(c)}>{c.apoderado_nombre ? 'Ver' : 'Registrar'}</button></div> : null}
            {c.rutina_actual ? <div><i className="fas fa-dumbbell"></i>Rutina: <button type="button" className="btn btn-link btn-sm p-0 ms-1" onClick={() => verRutina(c)}>{c.rutina_actual}</button></div> : null}
            <div><i className="fas fa-calendar"></i>Socia desde {d && d.socia_desde ? fechaCorta(d.socia_desde) : '—'}</div>
            <button type="button" className="btn btn-sm btn-outline-dark mt-2" onClick={() => editarCliente(c)}><i className="fas fa-edit me-1"></i>Editar datos</button>
          </section>
        </Offcanvas.Body>
      </>
    );
  }

  const conteo = (lista.datos && lista.datos.conteo) || null;
  const total = conteo ? Object.values(conteo).reduce((a, b) => a + b, 0) : null;
  const opcionesFiltro = FILTROS
    .filter(([id]) => id !== 'Sin membresía' || !conteo || conteo['Sin membresía'] > 0 || filtro === id)
    .map(([id, texto]) => ({ id, texto, n: conteo ? (id === 'todas' ? total : conteo[id]) : undefined, tipo: id === 'Por vencer' ? 'aviso' : '' }));

  const fijo = nombreFijo(editando);

  return (
    <Pagina titulo="Gestión de Clientes" icono="fa-users" sesion={sesion} ir={ir}
      ayuda="Toca a una clienta para ver su membresía, sus asistencias, su historial de pagos y su rostro o huella."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => ir('/inscripcion')}><i className="fas fa-user-plus me-2"></i>Inscribir clienta</button>}>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="cli-buscador"><Buscador id="buscador-clientes" placeholder="Buscar por nombre, DNI o celular" valor={lista.q} alCambiar={lista.buscar} /></div>
        <FiltrosRapidos opciones={opcionesFiltro} valor={filtro} alCambiar={setFiltro} />
      </div>
      <div className="table-container cli-tabla">
        <table className="table table-hover align-middle mb-0">
          <thead>
            <tr>
              <th>Clienta</th>
              <th>DNI</th>
              <th className="d-none d-md-table-cell">Membresía</th>
              <th className="d-none d-sm-table-cell">Vence</th>
              <th>Estado</th>
              <th className="text-end"><span className="visually-hidden">Acciones</span></th>
            </tr>
          </thead>
          <tbody id="tabla-clientes">
            {lista.error && !lista.datos ? <tr><td colSpan={6} className="text-center text-danger">Error cargando los datos</td></tr>
              : lista.cargando ? <FilasCargando columnas={6} />
                : !lista.filas.length ? (
                  <FilaVacia columnas={6} icono={lista.q.trim() || filtro !== 'todas' ? 'fa-search' : 'fa-users'}
                    texto={lista.q.trim() ? `No encontramos a nadie con "${lista.q.trim()}"` : filtro !== 'todas' ? 'No hay clientas con ese estado' : 'Aún no hay clientas'}
                    detalle={lista.q.trim() ? 'Prueba con otro nombre, DNI o celular.' : filtro !== 'todas' ? 'Prueba con otro filtro.' : 'Cuando inscribas a una clienta aparecerá aquí.'}
                    accion={filtro !== 'todas' ? { texto: 'Ver todas', icono: 'fa-users', onClick: () => setFiltro('todas') } : { texto: 'Inscribir clienta', icono: 'fa-user-plus', onClick: () => ir('/inscripcion') }} />
                ) : lista.filas.map(fila)}
          </tbody>
        </table>
        <div id="paginacion-clientes" className="px-3 pb-2"><ControlesPagina lista={lista} /></div>
      </div>

      {/* Ficha de la clienta */}
      <Offcanvas show={!!ficha} onHide={() => setFicha(null)} placement="end" className="cli-offcanvas" aria-labelledby="ficha-clienta">
        {enFicha ? renderFicha() : null}
      </Offcanvas>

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
              <BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} texto="Guardar Cambios" />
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
              <button type="button" className="btn btn-gym fw-bold" id="btn-capture" disabled={!camaraActiva || escaneando} onClick={iniciarEscaneoGuiado}><i className="fas fa-crosshairs me-2"></i>Iniciar Escaneo Guiado</button>
            </Modal.Footer>
          </>
        ) : null}
      </Modal>
    </Pagina>
  );
}
