// =============================================
// GIRL FIT - Módulo de Inscripción Rápida
// =============================================
// Pasado a React desde frontend/panel/js/inscripcion.js. Mismas rutas de la API, mismos cuerpos y mensajes.
//   - Adulto / Menor de edad: el menor lo inscribe su padre, madre o tutor (sus datos van obligatorios).
//     Si la fecha de nacimiento es de un menor, el formulario cambia solo a "Menor de edad".
//   - Consulta del DNI: el nombre (y la fecha, si llega) quedan bloqueados; cambiar el DNI los libera.
//   - Biometría voluntaria (Ley 29733): sin la autorización no se captura rostro ni huella.
//   - Términos: código de 6 dígitos enviado al correo (se dicta en recepción) u hoja impresa firmada.
//   - Registro facial guiado con la MISMA librería del panel antiguo (frontend/panel/js/escaneoFacial.js), en
//     pantalla dividida. Al salir del módulo se apaga la cámara.
//   - Tiempo real: área "planes" (el catálogo de membresías y sus precios).
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { api } from '../nucleo/api';
import { Swal, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { cargarEscaneo } from '../nucleo/escaneoFacial';
import { registrarHuella, mensajeErrorHuella } from '../nucleo/huella';
import { SOLO } from '../nucleo/validar';
import { edadDesde, unirNombre } from '../nucleo/util';
import { rangoFecha } from '../nucleo/fechas';
import './Inscripcion.css';
import { PartesPago, partesIniciales, errorPartes, partesParaEnviar, CampoOperacion, errorOperacion, necesitaOperacion } from '../componentes/PagoEnPartes.jsx';

const MAYORIA_EDAD = 18;
const correoValido = (c) => /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(c);

// Planes que trae la vista antigua antes de cargar el catálogo
const PLANES_INICIALES = [
  { valor: 'Mensual', precio: '80.00', texto: 'Mensual (S/. 80.00)' },
  { valor: 'Trimestral', precio: '200.00', texto: 'Trimestral (S/. 200.00)' },
  { valor: 'Semestral', precio: '350.00', texto: 'Semestral (S/. 350.00)' },
  { valor: 'Anual', precio: '600.00', texto: 'Anual (S/. 600.00)' }
];

const VACIO = {
  tipo: 'adulto', documento: '', nombres: '', apellidos: '', telefono: '', correo: '', direccion: '', fecha_nacimiento: '',
  reniecNombre: false, reniecFecha: false, marcaReniec: '',
  ap_nombres: '', ap_apellidos: '', apoderado_documento: '', apoderado_parentesco: '', apoderado_correo: '', apoderado_telefono: '', aviso_ingreso_apoderado: false,
  membresia_tipo: '', monto_pago: '', metodo_pago: '', operacion: '', partes: partesIniciales(),
  consentimiento: false, medio: 'codigo', correo_terminos: '', codigo_terminos: '', acepta_terminos: false
};



// Barra de 3 pasos (prototipo de Claude Design), fija arriba del formulario: cada paso se marca al estar completo y
// al tocarlo baja a su sección. El formulario sigue siendo uno solo (recepción llena los campos en el orden que quiere).
function PasosInscripcion({ f, menor }) {
  const datos = /^\d{8}$/.test(f.documento) && f.nombres.trim() && f.apellidos.trim() && f.fecha_nacimiento
    && (menor ? f.ap_nombres.trim() && f.apoderado_documento && correoValido(f.apoderado_correo) && f.apoderado_telefono : correoValido(f.correo) && f.telefono);
  const pago = f.membresia_tipo && f.metodo_pago && (!necesitaOperacion(f.metodo_pago) || String(f.operacion || '').trim().length >= 4);
  const terminos = f.medio === 'hoja' ? f.acepta_terminos : String(f.codigo_terminos || '').length === 6;
  const pasos = [['titulo-datos', 'Datos', !!datos], ['titulo-membresia', 'Membresía y pago', !!pago], ['bloque-terminos', 'Términos y biometría', !!terminos]];
  const actual = pasos.findIndex(p => !p[2]);
  const ir = (id) => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <nav className="insc-pasos" aria-label="Pasos de la inscripción">
      {pasos.map(([id, texto, listo], i) => (
        <button key={id} type="button" className={`insc-paso${listo ? ' listo' : ''}${i === actual ? ' actual' : ''}`} onClick={() => ir(id)} aria-current={i === actual ? 'step' : undefined}>
          <span className="insc-paso-num">{listo ? <i className="fas fa-check"></i> : i + 1}</span>
          <span>{texto}</span>
        </button>
      ))}
    </nav>
  );
}

export default function Inscripcion({ sesion, ir }) {
  const [f, setF] = useState(VACIO);
  const poner = (campo) => (valor) => setF(x => ({ ...x, [campo]: valor }));
  const [planes, setPlanes] = useState(PLANES_INICIALES);
  const [buscandoDni, setBuscandoDni] = useState(false);
  const documentoActual = useRef('');

  // Términos
  const [envioTerminos, setEnvioTerminos] = useState(null); // { correo, vence } del último envío
  const [enviando, setEnviando] = useState(false); // el botón queda bloqueado un minuto tras enviar
  const temporizadorEnvio = useRef(null);
  const campoCodigo = useRef(null);
  const textoConsentimiento = useRef(null);

  // Biometría capturada (se envía al guardar)
  const descriptores = useRef([]);
  const huella = useRef(false);

  // Registro facial en pantalla dividida
  const [dividida, setDividida] = useState(false);
  const [botonEscaneo, setBotonEscaneo] = useState({ deshabilitado: false, texto: 'Iniciar Escaneo' });
  const video = useRef(null);
  const lienzo = useRef(null);
  const cajaGuia = useRef(null);
  const flujo = useRef(null);
  const control = useRef(null);

  // Al salir del módulo: se cancela el escaneo, se apaga la cámara y se limpian los temporizadores
  useEffect(() => () => {
    if (control.current) control.current.cancelado = true;
    if (flujo.current) flujo.current.getTracks().forEach(t => t.stop());
    clearTimeout(temporizadorEnvio.current);
  }, []);

  // ====== CARGAR PLANES DINÁMICAMENTE ======
  const cargarPlanes = useCallback(async () => {
    try {
      const lista = await api('/api/catalogo');
      const nuevos = lista.filter(p => p.estado === 'Activo').map(plan => {
        const precio = parseFloat(plan.precio_vigente ?? plan.precio).toFixed(2);
        // El nombre es el identificador que espera el servidor
        return { valor: plan.nombre, precio, texto: `${plan.nombre} (S/. ${precio}${plan.en_oferta ? ' — oferta' : ''})` };
      });
      setPlanes(nuevos);
      // Si cambió el precio del plan elegido (u otra persona lo desactivó), se actualiza el monto
      setF(x => {
        if (!x.membresia_tipo) return x;
        const p = nuevos.find(n => n.valor === x.membresia_tipo);
        return p ? { ...x, monto_pago: p.precio } : { ...x, membresia_tipo: '', monto_pago: '' };
      });
    } catch (e) { console.error('Error cargando catálogo de planes:', e); }
  }, []);
  useEffect(() => { cargarPlanes(); }, [cargarPlanes]);
  useTiempoReal(['planes'], cargarPlanes);

  // ====== PRECIOS AUTOMÁTICOS ======
  const elegirPlan = (valor) => {
    const p = planes.find(x => x.valor === valor);
    setF(x => ({ ...x, membresia_tipo: valor, monto_pago: p ? p.precio : '' }));
  };

  // ====== ADULTO / MENOR ======
  const edad = edadDesde(f.fecha_nacimiento);
  const esMenorPorEdad = edad !== null && edad >= 0 && edad < MAYORIA_EDAD;
  const esInscripcionMenor = f.tipo === 'menor';
  const conApoderado = esInscripcionMenor || esMenorPorEdad;
  const apoderadoNombre = unirNombre(f.ap_nombres, f.ap_apellidos);
  const nombre = unirNombre(f.nombres, f.apellidos);

  // Fecha de un menor con "Adulto" elegido: se pasa solo a la inscripción de menor
  useEffect(() => {
    if (esMenorPorEdad && f.tipo === 'adulto') {
      setF(x => ({ ...x, tipo: 'menor' }));
      toast(`Tiene ${edad} años: se cambió a inscripción de menor`, 'info');
    }
  }, [esMenorPorEdad, f.tipo, edad]);

  const edadTexto = edad === null ? '' : (edad < 0 ? 'Fecha inválida' : `${edad} años${edad < MAYORIA_EDAD ? ' · menor de edad' : ''}`);

  // ====== CONSULTA DNI ======
  // El nombre (y la fecha de nacimiento, si el servicio la trae) vienen de RENIEC y quedan bloqueados: el servidor
  // también usa los datos oficiales al guardar. Si se cambia el DNI, se liberan para escribirlos de nuevo.
  const liberar = (x) => ({
    ...x,
    ...(x.reniecNombre ? { nombres: '', apellidos: '', reniecNombre: false } : {}),
    ...(x.reniecFecha ? { fecha_nacimiento: '', reniecFecha: false } : {}),
    marcaReniec: ''
  });

  async function buscarDni(dni) {
    setBuscandoDni(true);
    try {
      const data = await api('/api/consultas/dni/' + dni);
      if (documentoActual.current.trim() !== dni) return; // cambiaron el DNI mientras tanto
      if (data.nombre_completo) {
        setF(x => ({
          ...x,
          nombres: data.nombres || '', apellidos: [data.apellido_paterno, data.apellido_materno].filter(Boolean).join(' '), reniecNombre: true,
          ...(data.fecha_nacimiento ? { fecha_nacimiento: data.fecha_nacimiento, reniecFecha: true } : {}),
          marcaReniec: data.fecha_nacimiento ? 'Validado con RENIEC (nombre y fecha de nacimiento)' : 'Validado con RENIEC · escribe la fecha de nacimiento'
        }));
      } else {
        setF(liberar);
        Swal.fire('Atención', data.error || 'No se pudo consultar el DNI. Ingresa el nombre manualmente.', 'info');
      }
    } catch (e) {
      if (documentoActual.current.trim() !== dni) return;
      setF(liberar);
      if (e.estado) Swal.fire('Atención', (e.datos && e.datos.error) || 'No se pudo consultar el DNI. Ingresa el nombre manualmente.', 'info');
      else Swal.fire('Error de red', 'No se pudo conectar para validar el DNI. Ingresa el nombre manualmente.', 'error');
    } finally {
      setBuscandoDni(false);
    }
  }

  function cambiarDocumento(v) {
    documentoActual.current = v;
    setF(x => liberar({ ...x, documento: v })); // datos de otro DNI
    const val = v.trim();
    if (val.length === 8 && /^\d+$/.test(val)) buscarDni(val);
  }

  // ====== CONSENTIMIENTO BIOMÉTRICO (Ley 29733) ======
  function cambiarConsentimiento(acepta) {
    setF(x => ({ ...x, consentimiento: acepta }));
    // Si retira la autorización, se descarta lo capturado
    if (!acepta && (descriptores.current.length || huella.current)) {
      descriptores.current = []; huella.current = false;
      cerrarRegistroFacialSplit();
      Swal.fire('Biometría descartada', 'Sin autorización no se guardan el rostro ni la huella.', 'info');
    }
  }

  async function mostrarTextoConsentimiento() {
    try {
      if (!textoConsentimiento.current) textoConsentimiento.current = await api('/api/clientes/consentimiento/texto');
      const t = textoConsentimiento.current;
      Swal.fire({
        title: 'Autorización de datos biométricos',
        html: `<div class="text-start small">${t.texto.map(p => `<p>${escaparHTML(p)}</p>`).join('')}<p class="text-muted">${escaparHTML(t.texto_menor)}</p><p class="text-muted mb-0">Versión ${escaparHTML(t.version)}</p></div>`,
        confirmButtonText: 'Entendido'
      });
    } catch (e) {
      textoConsentimiento.current = null;
      Swal.fire('Error', (e.datos && e.datos.error) || e.message || 'No se pudo cargar el texto', 'error');
    }
  }

  // ====== TÉRMINOS ======
  // Correos a los que se puede enviar el código: el de la clienta y, si es menor, el de su apoderado
  const propio = f.correo.trim().toLowerCase();
  const correoApoderado = f.apoderado_correo.trim().toLowerCase();
  const correosTerminos = [];
  if (conApoderado && correoValido(correoApoderado)) correosTerminos.push([correoApoderado, `Apoderado: ${correoApoderado}`]);
  if (correoValido(propio) && propio !== correoApoderado) correosTerminos.push([propio, `${conApoderado ? 'Menor' : 'Clienta'}: ${propio}`]);
  const correoTerminos = correosTerminos.some(([v]) => v === f.correo_terminos) ? f.correo_terminos : (correosTerminos[0] ? correosTerminos[0][0] : '');

  function imprimirTerminos() {
    window.open('/api/inscripcion/terminos/pdf?modo=firma&nombre=' + encodeURIComponent(nombre), '_blank');
  }

  async function cartelTerminos() {
    const r = await api('/api/inscripcion/terminos/enlace').catch(() => null);
    if (r && r.local) {
      const s = await Swal.fire({
        icon: 'warning', title: 'El QR solo funcionará en esta PC',
        html: `Apunta a <code>${escaparHTML(r.url)}</code>, que los celulares no pueden abrir. Pide al técnico configurar <b>WEB_URL_PUBLICA</b> en el .env con la dirección pública de la página web.`,
        showCancelButton: true, confirmButtonText: 'Abrir igual', cancelButtonText: 'Cancelar'
      });
      if (!s.isConfirmed) return;
    }
    window.open('/api/inscripcion/terminos/cartel', '_blank');
  }

  async function enviarTerminos() {
    const correo = correoTerminos;
    if (!correo) return Swal.fire('Falta el correo', 'Escribe el correo de la clienta o, si es menor, el de su apoderado. Si no tiene correo, usa la hoja impresa.', 'warning');
    // Si va al apoderado, el correo lo saluda a él
    const alApoderado = conApoderado && correo === correoApoderado;
    setEnviando(true);
    try {
      const d = await api('/api/inscripcion/terminos/codigo', { metodo: 'POST', cuerpo: { correo, nombre: (alApoderado ? apoderadoNombre : nombre).trim() } });
      setEnvioTerminos({ correo: d.correo, vence: d.vence_minutos });
      if (campoCodigo.current) campoCodigo.current.focus();
      clearTimeout(temporizadorEnvio.current);
      temporizadorEnvio.current = setTimeout(() => setEnviando(false), 60000); // un código por minuto
    } catch (e) {
      setEnviando(false);
      if (e.estado) Swal.fire('No se pudo enviar', (e.datos && e.datos.error) || 'Intenta de nuevo', 'warning');
      else Swal.fire('Error', 'No se pudo enviar el correo', 'error');
    }
    return undefined;
  }

  // ====== VALIDACIONES (el servidor vuelve a validar) ======
  // Contrato: términos aceptados, fecha de nacimiento y, si es menor, su apoderado (aunque no autorice biometría)
  function validarContratoLocal() {
    if (edad === null || edad < 0) return 'Indica la fecha de nacimiento (para saber si es menor de edad).';
    if (esInscripcionMenor && edad >= MAYORIA_EDAD) return `Tiene ${edad} años: elige "Adulto" arriba (la inscripción de menor es para menores de 18).`;
    if (edad < MAYORIA_EDAD) {
      if (apoderadoNombre.length < 5) return `Tiene ${edad} años: indica el nombre completo de su padre, madre o tutor.`;
      if (!/^[A-Za-z0-9]{8,12}$/.test(f.apoderado_documento.trim())) return 'Indica el DNI o CE del apoderado.';
      if (!f.apoderado_parentesco) return 'Indica el parentesco del apoderado.';
      if (!/^\S+@\S+\.\S+$/.test(f.apoderado_correo.trim())) return 'Indica el correo del apoderado: con él entra a Mi cuenta y recibe los avisos.';
      if (!/^(\+?51)?9\d{8}$/.test(f.apoderado_telefono.replace(/[\s-]/g, ''))) return 'Indica el celular del apoderado (9 dígitos, empieza con 9).';
    }
    if (f.medio === 'hoja') {
      if (!f.acepta_terminos) return 'Marca que la clienta (o su apoderado) firmó la hoja de términos.';
    } else {
      if (!correoTerminos) return 'Envía los términos y el código al correo de la clienta o de su apoderado (o usa la hoja impresa).';
      if (!/^\d{6}$/.test(f.codigo_terminos.trim())) return 'Escribe el código de 6 dígitos que le llegó con los términos.';
    }
    return null;
  }

  function validarConsentimientoLocal() {
    if (!f.consentimiento) return 'Marca la autorización de datos biométricos antes de capturar.';
    if (edad === null || edad < 0) return 'Indica una fecha de nacimiento válida (se necesita para saber si es menor de edad).';
    if (edad < MAYORIA_EDAD) {
      if (apoderadoNombre.length < 5) return 'Indica el nombre completo del padre, madre o tutor.';
      if (!/^[A-Za-z0-9]{8,12}$/.test(f.apoderado_documento.trim())) return 'Indica el DNI o CE del apoderado.';
      if (!f.apoderado_parentesco) return 'Indica el parentesco del apoderado.';
    }
    return null;
  }

  // ====== BIOMETRÍA FACIAL (motor del servidor, ver frontend/panel/js/escaneoFacial.js) ======
  async function abrirRegistroFacialSplit() {
    const problema = validarConsentimientoLocal();
    if (problema) return Swal.fire('Falta la autorización', problema, 'warning');
    setDividida(true);
    setBotonEscaneo({ deshabilitado: true, texto: 'Preparando cámara...' });
    let lib;
    try {
      lib = await cargarEscaneo();
    } catch (e) {
      Swal.fire('Error de cámara', e.message, 'error');
      cerrarRegistroFacialSplit();
      return undefined;
    }
    const guia = lib.crearGuia(cajaGuia.current);
    guia.texto('Preparando cámara...', 0);
    guia.texto('Encendiendo cámara...');

    try {
      if (!flujo.current) flujo.current = await lib.abrirCamara(video.current);
    } catch (e) {
      console.error('Error de cámara:', e);
      Swal.fire('Error de cámara', lib.mensajeErrorCamara(e), 'error');
      cerrarRegistroFacialSplit();
      return undefined;
    }

    try {
      guia.texto('Conectando con el motor facial...');
      await lib.verificarMotor();
    } catch (e) {
      console.error('Motor facial:', e);
      Swal.fire('Motor facial no disponible', e.message, 'error');
      cerrarRegistroFacialSplit();
      return undefined;
    }

    setBotonEscaneo({ deshabilitado: false, texto: descriptores.current.length > 0 ? 'Repetir Escaneo' : 'Iniciar Escaneo' });
    guia.texto('Listo. Pulse "Iniciar Escaneo"');
    return undefined;
  }

  // Solo usa refs y setters: se puede llamar desde un temporizador aunque se haya salido del módulo
  function cerrarRegistroFacialSplit() {
    if (control.current) control.current.cancelado = true;
    setDividida(false);
    if (flujo.current) {
      flujo.current.getTracks().forEach(t => t.stop());
      flujo.current = null;
    }
    if (video.current) video.current.srcObject = null;
    setBotonEscaneo({ deshabilitado: false, texto: descriptores.current.length > 0 ? 'Repetir Escaneo' : 'Iniciar Escaneo' });
  }

  async function iniciarEscaneoGuiadoSplit() {
    const videoEl = video.current;
    if (control.current && !control.current.cancelado) return; // ya hay un escaneo en curso
    if (!flujo.current || !videoEl || !videoEl.videoWidth) {
      Swal.fire('Error', 'La cámara aún no está lista', 'error');
      return;
    }
    const lib = await cargarEscaneo();
    const guia = lib.crearGuia(cajaGuia.current);
    setBotonEscaneo({ deshabilitado: true, texto: 'Escaneando rostro...' });
    descriptores.current = [];

    const ctrl = control.current = { cancelado: false };
    try {
      const capturados = await lib.escaneoGuiado({ videoEl, canvasEl: lienzo.current, control: ctrl, guia });
      if (!capturados) return; // cancelado al cerrar el panel
      descriptores.current = capturados;
      guia.texto('¡Rostro registrado!', 100);
      setBotonEscaneo({ deshabilitado: true, texto: 'Completado' });
      Swal.fire('Éxito', `Se capturaron ${capturados.length} ángulos del rostro.`, 'success');
      setTimeout(cerrarRegistroFacialSplit, 1500);
    } catch (e) {
      console.error('Error en el escaneo:', e);
      descriptores.current = [];
      Swal.fire('Error en el escaneo', e.message, 'error');
      setBotonEscaneo({ deshabilitado: false, texto: 'Iniciar Escaneo' });
    } finally {
      ctrl.cancelado = true;
    }
  }

  // ====== HUELLA (lector del equipo: Windows Hello u otro compatible) ======
  // Se lee antes de guardar: el servidor la deja en la sesión y la asocia a la clienta del mismo DNI al inscribir
  async function iniciarRegistroHuella() {
    const problema = validarConsentimientoLocal();
    if (problema) return Swal.fire('Falta la autorización', problema, 'warning');
    if (!f.documento.trim()) return Swal.fire('Falta el DNI', 'Escribe primero el DNI de la clienta.', 'warning');
    Swal.fire({ title: 'Registrar huella', text: 'Pide a la clienta que apoye el dedo en el lector.', icon: 'info', showConfirmButton: false, allowOutsideClick: false });
    try {
      await registrarHuella('/api/inscripcion/huella', { documento: f.documento.trim(), nombre });
      huella.current = true;
      Swal.fire('Huella registrada', 'Se asociará a la clienta al guardar la inscripción.', 'success');
    } catch (e) {
      huella.current = false;
      Swal.fire('No se registró la huella', mensajeErrorHuella(e), 'warning');
    }
    return undefined;
  }

  // ====== PROCESAMIENTO FINAL DE INSCRIPCIÓN ======
  async function procesarInscripcion(ev) {
    ev.preventDefault();
    const codigo = f.medio === 'codigo';
    const datosRegistro = {
      documento: f.documento.trim(),
      nombre,
      nombres: f.nombres.trim(),
      apellidos: f.apellidos.trim(),
      telefono: f.telefono.trim(),
      correo: f.correo.trim(),
      direccion: f.direccion.trim(),
      membresia_tipo: f.membresia_tipo,
      monto_pago: f.monto_pago,
      metodo_pago: f.metodo_pago,
      ...(f.metodo_pago === 'Mixto' ? { partes: partesParaEnviar(f.partes) } : {}),
      ...(necesitaOperacion(f.metodo_pago) ? { operacion: f.operacion } : {}),
      patrones_faciales: descriptores.current, // array de vectores
      fecha_nacimiento: f.fecha_nacimiento,
      acepta: f.consentimiento,
      acepta_terminos: !codigo && f.acepta_terminos,
      codigo_terminos: codigo ? f.codigo_terminos.trim() : '',
      correo_terminos: codigo ? correoTerminos : '',
      apoderado_nombre: apoderadoNombre,
      apoderado_documento: f.apoderado_documento.trim(),
      apoderado_parentesco: f.apoderado_parentesco,
      apoderado_correo: f.apoderado_correo.trim(),
      apoderado_telefono: f.apoderado_telefono.trim(),
      aviso_ingreso_apoderado: f.aviso_ingreso_apoderado
    };

    if (!datosRegistro.documento || !datosRegistro.nombre || !datosRegistro.membresia_tipo || !datosRegistro.metodo_pago) {
      Swal.fire('Datos incompletos', 'Llena DNI, Nombre, Tipo de Membresía y Método de Pago', 'warning');
      return;
    }
    const problemaOperacion = errorOperacion(f.metodo_pago, f.operacion);
    if (problemaOperacion) { Swal.fire('Falta el número de operación', problemaOperacion, 'warning'); return; }
    if (f.metodo_pago === 'Mixto') {
      const problemaPartes = errorPartes(f.monto_pago, f.partes);
      if (problemaPartes) { Swal.fire('Revisa el pago en partes', problemaPartes, 'warning'); return; }
    }

    const problemaContrato = validarContratoLocal();
    if (problemaContrato) { Swal.fire('Falta información', problemaContrato, 'warning'); return; }

    if (descriptores.current.length === 0 && !huella.current) {
      // La biometría es voluntaria (Ley 29733): se puede inscribir sin ella
      const sinBio = await Swal.fire({
        icon: 'question', title: 'Inscribir sin biometría',
        text: 'No se registró rostro ni huella. Su asistencia se marcará manualmente en "Asistencias". ¿Continuar?',
        showCancelButton: true, confirmButtonText: 'Sí, continuar', cancelButtonText: 'Volver'
      });
      if (!sinBio.isConfirmed) return;
    } else {
      const problema = validarConsentimientoLocal();
      if (problema) { Swal.fire('Falta la autorización', problema, 'warning'); return; }
    }

    Swal.fire({ title: 'Procesando...', text: 'Inscribiendo cliente y generando pagos...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });

    try {
      const result = await api('/api/inscripcion', { metodo: 'POST', cuerpo: datosRegistro });
      if (result.success) {
        Swal.fire({ icon: 'success', title: '¡Inscripción Exitosa!', text: 'Cliente, membresía y pagos generados con éxito.' })
          .then(() => ir('/clientes'));
      } else {
        Swal.fire('Error', result.error || 'No se pudo completar la inscripción', 'error');
      }
    } catch (e) {
      console.error(e);
      if (e.estado) Swal.fire('Error', (e.datos && e.datos.error) || 'No se pudo completar la inscripción', 'error');
      else Swal.fire('Error', 'Fallo de conexión con el servidor', 'error');
    }
  }

  const opcional = esInscripcionMenor ? <span className="text-muted small opcional-menor"> (opcional)</span> : null;

  // Lo que falta para poder guardar (solo se muestra; las validaciones de verdad son las de arriba y las del servidor)
  const faltas = [];
  if (!f.documento.trim()) faltas.push('DNI');
  if (!nombre) faltas.push('nombre');
  if (edad === null || edad < 0) faltas.push('fecha de nacimiento');
  if (!f.membresia_tipo) faltas.push('membresía');
  if (!f.metodo_pago) faltas.push('método de pago');
  if (conApoderado && (apoderadoNombre.length < 5 || !f.apoderado_documento.trim() || !f.apoderado_parentesco || !f.apoderado_correo.trim() || !f.apoderado_telefono.trim())) faltas.push('datos del apoderado');
  if (f.medio === 'hoja') {
    if (!f.acepta_terminos) faltas.push('marcar que firmó la hoja de términos');
  } else if (!envioTerminos) faltas.push('enviar los términos al correo');
  else if (!/^\d{6}$/.test(f.codigo_terminos.trim())) faltas.push('código de 6 dígitos de los términos');

  return (
    <Pagina titulo="Inscripción Rápida" icono="fa-user-plus" ayuda="Registra a una clienta nueva: sus datos, la membresía, el pago y los términos." sesion={sesion} ir={ir}>
      <div className="row w-100 m-0">
        <div className={dividida ? 'col-md-7' : 'col-md-8 mx-auto'} id="zona-formulario">
          <div className="card shadow-sm border-0">
            <div className="card-header bg-white border-0 pt-4 pb-0">
              <h4 className="card-title fw-bold m-0">Formulario de Inscripción</h4>
            </div>
            <div className="card-body">
              <form id="formInscripcion" onSubmit={procesarInscripcion}>
                <PasosInscripcion f={f} menor={esInscripcionMenor} />

                {/* Tipo de inscripción: un menor no necesita celular ni correo propios (los pone su apoderado) */}
                <div className="btn-group w-100 mb-1" role="group" aria-label="Tipo de inscripción">
                  <input type="radio" className="btn-check" name="tipo_inscripcion" id="tipo_adulto" value="adulto" checked={f.tipo === 'adulto'} onChange={() => poner('tipo')('adulto')} />
                  <label className="btn btn-outline-dark fw-bold" htmlFor="tipo_adulto"><i className="fas fa-user me-2"></i>Adulto (18 años o más)</label>
                  <input type="radio" className="btn-check" name="tipo_inscripcion" id="tipo_menor" value="menor" checked={f.tipo === 'menor'} onChange={() => poner('tipo')('menor')} />
                  <label className="btn btn-outline-dark fw-bold" htmlFor="tipo_menor"><i className="fas fa-child me-2"></i>Menor de edad</label>
                </div>
                <p className="small text-muted mb-3" id="tipo-ayuda">
                  {esInscripcionMenor
                    ? <><i className="fas fa-info-circle me-1"></i>El celular y el correo del menor son opcionales. Los del <b>apoderado</b> son obligatorios: a su correo llegan la bienvenida, el acceso a Mi cuenta y los avisos de ingreso.</>
                    : <><i className="fas fa-info-circle me-1"></i>Para mayores de 18 años. Si la fecha de nacimiento es de un menor, el formulario cambia solo a &quot;Menor de edad&quot;.</>}
                </p>

                {/* Datos Personales */}
                <h5 className="fw-bold mt-2 mb-3 text-secondary" id="titulo-datos">{esInscripcionMenor ? 'Datos del menor' : 'Datos Personales'}</h5>
                <div className="row mb-4">
                  <Campo etiqueta="Documento" valor={f.documento} alCambiar={cambiarDocumento} validar="dni" obligatorio id="documento" clase="col-md-4 mb-3" />
                  {/* Nombres y apellidos en dos campos (como <CamposNombre>), aquí en tres columnas con el DNI */}
                  <Campo etiqueta="Nombres" valor={f.nombres} alCambiar={poner('nombres')} validar="parteNombre" obligatorio readOnly={f.reniecNombre} id="nombres"
                    placeholder={buscandoDni ? 'Buscando datos en RENIEC...' : ''} autoComplete="off" clase="col-md-4 mb-3" />
                  <Campo etiqueta="Apellidos" valor={f.apellidos} alCambiar={poner('apellidos')} validar="parteNombre" obligatorio readOnly={f.reniecNombre} id="apellidos"
                    autoComplete="off" clase="col-md-4 mb-3" />
                  <div className="col-12 mb-2 mt-n2">
                    <small className="text-success fw-semibold" id="nombre_reniec">{f.marcaReniec ? <><i className="fas fa-lock me-1"></i>{f.marcaReniec}</> : null}</small>
                  </div>
                  <Campo etiqueta={<>Teléfono{opcional}</>} tipo="tel" valor={f.telefono} alCambiar={poner('telefono')} validar="celular" obligatorio={!esInscripcionMenor} placeholder="9XXXXXXXX" id="telefono" clase="col-md-4 mb-3" />
                  <Campo etiqueta={<>Correo{opcional}</>} tipo="email" valor={f.correo} alCambiar={poner('correo')} validar="correo" obligatorio={!esInscripcionMenor} id="correo" clase="col-md-8 mb-3" />
                  <Campo etiqueta={<>Dirección{opcional}</>} valor={f.direccion} alCambiar={poner('direccion')} obligatorio={!esInscripcionMenor} id="direccion" clase="col-md-8 mb-3" />
                  <Campo etiqueta="Fecha de nacimiento" tipo="date" {...rangoFecha('nacimiento')} valor={f.fecha_nacimiento} alCambiar={poner('fecha_nacimiento')} obligatorio readOnly={f.reniecFecha} id="fecha_nacimiento"
                    ayuda={edadTexto} clase="col-md-4 mb-3" />
                </div>

                {/* Menores: su padre, madre o tutor firma la inscripción (y, si quiere, autoriza la biometría) */}
                <div id="bloque-apoderado" className={`mb-3${conApoderado ? '' : ' d-none'}`}>
                  <div className="alert alert-warning py-2 small mb-2" id="aviso-menor">
                    {edad === null || edad < 0
                      ? <><i className="fas fa-child"></i> Inscripción de menor: su <b>padre, madre o tutor legal</b> debe estar presente. Indica la fecha de nacimiento del menor.</>
                      : <><i className="fas fa-child"></i> Menor de edad ({edad} años): su <b>padre, madre o tutor legal</b> debe estar presente. Acepta los términos y, si lo desea, autoriza el rostro/huella.</>}
                  </div>
                  <div className="row g-3">
                    <Campo etiqueta="Nombres del apoderado" valor={f.ap_nombres} alCambiar={poner('ap_nombres')} validar="parteNombre" id="apoderado_nombres" clase="col-md-4 mb-0" />
                    <Campo etiqueta="Apellidos del apoderado" valor={f.ap_apellidos} alCambiar={poner('ap_apellidos')} validar="parteNombre" id="apoderado_apellidos" clase="col-md-4 mb-0" />
                    <Campo etiqueta="DNI / CE del apoderado" valor={f.apoderado_documento} alCambiar={poner('apoderado_documento')} solo="documento" maxLength={12} id="apoderado_documento" clase="col-md-4 mb-0" />
                    <div className="col-md-4">
                      <label className="form-label" htmlFor="apoderado_parentesco">Parentesco</label>
                      <select className="form-select" id="apoderado_parentesco" value={f.apoderado_parentesco} onChange={(e) => poner('apoderado_parentesco')(e.target.value)}>
                        <option value="">Seleccione...</option><option>Madre</option><option>Padre</option><option>Tutor legal</option>
                      </select>
                    </div>
                    <Campo etiqueta="Correo del apoderado" tipo="email" valor={f.apoderado_correo} alCambiar={poner('apoderado_correo')} obligatorio={esInscripcionMenor}
                      maxLength={150} placeholder="Con él entra a Mi cuenta" id="apoderado_correo" clase="col-md-4 mb-0" />
                    <Campo etiqueta="Celular del apoderado" valor={f.apoderado_telefono} alCambiar={poner('apoderado_telefono')} solo="telefono" obligatorio={esInscripcionMenor}
                      maxLength={15} inputMode="tel" id="apoderado_telefono" clase="col-md-4 mb-0" />
                    <div className="col-12 mt-3"><div className="form-check small">
                      <input className="form-check-input" type="checkbox" id="aviso_ingreso_apoderado" checked={f.aviso_ingreso_apoderado} onChange={(e) => poner('aviso_ingreso_apoderado')(e.target.checked)} />
                      <label className="form-check-label" htmlFor="aviso_ingreso_apoderado">El apoderado <b>autoriza</b> recibir un correo cada vez que el menor ingrese, con la hora y una foto de la cámara de ingreso (recortada a su rostro; GIRL FIT no la guarda).</label>
                    </div></div>
                  </div>
                </div>

                <hr />

                {/* Membresía */}
                <h5 className="fw-bold mt-4 mb-3 text-secondary" id="titulo-membresia">Membresía</h5>
                <div className="row mb-4">
                  <Selector etiqueta="Tipo de Membresía" valor={f.membresia_tipo} alCambiar={elegirPlan} required id="membresia_tipo" clase="col-md-6 mb-3"
                    opciones={[{ valor: '', texto: 'Selecciona una membresía...' }, ...planes]} />
                </div>

                <hr />

                {/* Pago */}
                <h5 className="fw-bold mt-4 mb-3 text-secondary">Pago</h5>
                <div className="row mb-4">
                  <div className="col-md-6 mb-3">
                    <CampoNumero etiqueta="Monto a Pagar" valor={f.monto_pago} alCambiar={poner('monto_pago')} decimales={2} min={0} obligatorio readOnly id="monto_pago"
                      style={{ backgroundColor: '#e9ecef', cursor: 'not-allowed' }} clase="" />
                    <small className="text-muted d-block mt-1">Se llena solo al elegir la membresía</small>
                  </div>
                  <Selector etiqueta="Método de Pago" valor={f.metodo_pago} alCambiar={poner('metodo_pago')} required id="metodo_pago" clase="col-md-6 mb-3"
                    opciones={[{ valor: '', texto: 'Seleccione...' }, { valor: 'Efectivo', texto: 'Efectivo' }, { valor: 'Yape', texto: 'Yape' }, { valor: 'Plin', texto: 'Plin' }, { valor: 'Tarjeta', texto: 'Tarjeta (POS)' }, { valor: 'Mixto', texto: 'En partes (2 o más métodos)' }]} />
                </div>
                {f.metodo_pago === 'Mixto' ? <PartesPago idBase="insc_parte" total={Number(f.monto_pago || 0)} partes={f.partes} alCambiar={poner('partes')} /> : null}
                <CampoOperacion id="insc_operacion" metodo={f.metodo_pago} valor={f.operacion} alCambiar={poner('operacion')} clase="col-md-6 mb-3" />

                {/* Biometría Opcional */}
                <div className="mt-4">
                  <h5 className="fw-bold mb-3 border-bottom pb-2">Biometría (Opcional)</h5>
                  {/* Consentimiento (Ley 29733): sin él no se captura rostro ni huella */}
                  <div className="border rounded p-3 mb-3 bg-light">
                    <div className="form-check">
                      <input className="form-check-input" type="checkbox" id="consentimiento_biometrico" checked={f.consentimiento} onChange={(e) => cambiarConsentimiento(e.target.checked)} />
                      <label className="form-check-label" htmlFor="consentimiento_biometrico">
                        <b>Autoriza el tratamiento de sus datos biométricos</b> (rostro / huella) solo para registrar su asistencia.{' '}
                        <a href="#" id="ver-texto-consentimiento" onClick={(e) => { e.preventDefault(); mostrarTextoConsentimiento(); }}>Leer el texto completo</a>
                      </label>
                    </div>
                    <small className="text-muted d-block mt-2">Es voluntario: sin autorización igual puede inscribirse y su asistencia se registra manualmente en &quot;Asistencias&quot;.</small>
                  </div>
                  <div className="row">
                    <div className="col-md-6 mb-3">
                      <button type="button" className="btn btn-outline-primary w-100 fw-bold p-3 btn-biometria" disabled={!f.consentimiento} onClick={abrirRegistroFacialSplit}>
                        <i className="fas fa-camera fa-2x mb-2 d-block"></i> Registrar Rostro
                        <small className="d-block fw-normal mt-1">Con la cámara, unos 20 segundos</small>
                      </button>
                    </div>
                    <div className="col-md-6 mb-3">
                      <button type="button" className="btn btn-outline-success w-100 fw-bold p-3 btn-biometria" disabled={!f.consentimiento} onClick={iniciarRegistroHuella}>
                        <i className="fas fa-fingerprint fa-2x mb-2 d-block"></i> Registrar Huella
                        <small className="d-block fw-normal mt-1">Apoyando el dedo en el lector</small>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Términos y condiciones (obligatorio: es el contrato del servicio) */}
                <div className="border rounded p-3 mt-4 bg-light" id="bloque-terminos">
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
                    <b>Términos y condiciones <span className="text-danger">*</span></b>
                    <div className="d-flex flex-wrap gap-2">
                      <button type="button" className="btn btn-sm btn-outline-secondary" id="btn-imprimir-terminos" onClick={imprimirTerminos}><i className="fas fa-print me-1"></i>Imprimir para firmar</button>
                      <button type="button" className="btn btn-sm btn-outline-secondary" id="btn-cartel-terminos" onClick={cartelTerminos}><i className="fas fa-qrcode me-1"></i>Cartel con QR</button>
                    </div>
                  </div>
                  <p className="small text-muted mb-2">La clienta (o su apoderado) debe <b>leerlos antes de aceptarlos</b>. Elige cómo:</p>

                  <div className="form-check">
                    <input className="form-check-input" type="radio" name="medio_terminos" id="medio_codigo" value="codigo" checked={f.medio === 'codigo'} onChange={() => poner('medio')('codigo')} />
                    <label className="form-check-label" htmlFor="medio_codigo"><b>Código al correo</b> (recomendado): le llegan los términos y un código de 6 dígitos; los lee en su celular y te dicta el código.</label>
                  </div>
                  <div id="zona-codigo" className={`ms-4 my-2${f.medio === 'codigo' ? '' : ' d-none'}`}>
                    <div className="input-group input-group-sm mb-2">
                      <span className="input-group-text">Enviar a</span>
                      <select className="form-select" id="correo_terminos" value={correoTerminos} onChange={(e) => poner('correo_terminos')(e.target.value)} aria-label="Correo al que se envían los términos">
                        {correosTerminos.length
                          ? correosTerminos.map(([v, t]) => <option key={v} value={v}>{t}</option>)
                          : <option value="">Primero escribe el correo</option>}
                      </select>
                      <button type="button" className="btn btn-gym" id="btn-enviar-terminos" disabled={enviando} onClick={enviarTerminos}><i className="fas fa-paper-plane me-1"></i>Enviar términos y código</button>
                    </div>
                    <div className="d-flex flex-wrap align-items-center gap-2">
                      <input className="form-control form-control-sm" id="codigo_terminos" ref={campoCodigo} maxLength={6} inputMode="numeric" placeholder="Código de 6 dígitos" style={{ maxWidth: 190 }}
                        value={f.codigo_terminos} onChange={(e) => poner('codigo_terminos')(SOLO.digitos(e.target.value))} />
                      <small id="estado-terminos" className="text-muted">
                        {envioTerminos ? <><i className="fas fa-check-circle text-success me-1"></i>Enviado a <b>{envioTerminos.correo}</b>. Vence en {envioTerminos.vence} min.</> : null}
                      </small>
                    </div>
                  </div>

                  <div className="form-check">
                    <input className="form-check-input" type="radio" name="medio_terminos" id="medio_hoja" value="hoja" checked={f.medio === 'hoja'} onChange={() => poner('medio')('hoja')} />
                    <label className="form-check-label" htmlFor="medio_hoja"><b>Hoja impresa firmada</b>: para quien no tiene correo. Imprímela, que la firme y guárdala.</label>
                  </div>
                  <div id="zona-hoja" className={`ms-4 my-2${f.medio === 'hoja' ? '' : ' d-none'}`}>
                    <div className="form-check">
                      <input className="form-check-input" type="checkbox" id="acepta_terminos" checked={f.acepta_terminos} onChange={(e) => poner('acepta_terminos')(e.target.checked)} />
                      <label className="form-check-label" htmlFor="acepta_terminos">La clienta (o su apoderado) <b>firmó la hoja</b> de términos y declara estar apta para hacer ejercicio.</label>
                    </div>
                  </div>
                  <small className="text-muted d-block mt-1">Al terminar se le envía una copia por correo junto con su declaración de salud. <a href="/paginaweb/pages/terminos.html" target="_blank" rel="noopener noreferrer">Ver términos en la web</a></small>
                </div>

                <div className="text-end mt-4">
                  <button type="submit" className="btn btn-gym btn-lg fw-bold px-5"><i className="fas fa-check-circle me-2"></i>Procesar Inscripción Completa</button>
                  {faltas.length ? <div className="small text-danger mt-2" id="falta-inscripcion">Falta: {faltas.join(', ')}</div> : null}
                </div>
              </form>
            </div>
          </div>
        </div>

        {/* Zona Pantalla Dividida (Facial): siempre montada (oculta) para que la cámara tenga dónde dibujar */}
        <div className={`col-md-5${dividida ? '' : ' d-none'}`} id="zona-biometria">
          {/* Fija a la vista al bajar: el botón "Registrar Rostro" está al final del formulario y la cámara quedaba arriba, fuera de la pantalla */}
          <div className="card shadow-sm border-0" style={{ position: 'sticky', top: '1rem' }}>
            <div className="card-header bg-dark text-white fw-bold d-flex justify-content-between align-items-center">
              <span><i className="fas fa-camera"></i> Registro Facial</span>
              <button type="button" className="btn btn-sm btn-danger" onClick={cerrarRegistroFacialSplit} aria-label="Cerrar registro facial"><i className="fas fa-times"></i></button>
            </div>
            {/* La librería pone aquí, encima del video, la lista para elegir la cámara (si hay más de una) */}
            <div className="card-body p-0 d-flex flex-column">
              <div style={{ position: 'relative', background: '#000', aspectRatio: '4/3', overflow: 'hidden' }}>
                <video id="videoElement" ref={video} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}></video>
                <canvas id="canvasElement" ref={lienzo} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', transform: 'scaleX(-1)', pointerEvents: 'none', zIndex: 2 }}></canvas>
              </div>
              {/* Guía del escaneo DEBAJO del video (nada encima de la cara): la dibuja la librería */}
              <div id="scan-guia" ref={cajaGuia} className="p-3"></div>
            </div>
            <div className="card-footer d-flex justify-content-center">
              <button type="button" className="btn btn-gym fw-bold w-100" id="btn-iniciar-escaneo" disabled={botonEscaneo.deshabilitado} onClick={iniciarEscaneoGuiadoSplit}>{botonEscaneo.texto}</button>
            </div>
          </div>
        </div>
      </div>
    </Pagina>
  );
}
