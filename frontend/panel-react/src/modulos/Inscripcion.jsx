// =============================================
// GIRL FIT - Módulo de Inscripción Rápida
// =============================================
// Pasado a React desde frontend/panel/js/inscripcion.js. Mismas rutas de la API, mismos cuerpos y mensajes.
//   - Adulto / Menor de edad: el menor lo inscribe su padre, madre o tutor (sus datos van obligatorios).
//     Si la fecha de nacimiento es de un menor, el formulario cambia solo a "Menor de edad".
//   - Consulta del DNI con el botón "Consultar RENIEC" (no sola, para no gastar la cuota): el nombre (y la fecha, si
//     llega) quedan bloqueados; cambiar el DNI los libera. Si el DNI ya es de una clienta, avisa y ofrece su ficha.
//   - Biometría voluntaria (Ley 29733): sin la autorización no se captura rostro ni huella.
//   - Términos: código de 6 dígitos enviado al correo (se dicta en recepción) u hoja impresa firmada.
//   - 4 pasos como el prototipo (datos, membresía y pago, términos, biometría) con un resumen al costado.
//   - Registro facial guiado con la MISMA librería del panel antiguo (frontend/panel/js/escaneoFacial.js), en
//     pantalla dividida. Al salir del módulo se apaga la cámara.
//   - Tiempo real: área "planes" (el catálogo de membresías y sus precios).
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo } from '../componentes/Campos.jsx';
import { api } from '../nucleo/api';
import { Swal, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { cargarEscaneo } from '../nucleo/escaneoFacial';
import { registrarHuella, mensajeErrorHuella } from '../nucleo/huella';
import { SOLO, errorDe } from '../nucleo/validar';
import { edadDesde, unirNombre } from '../nucleo/util';
import { rangoFecha } from '../nucleo/fechas';
import './Inscripcion.css';
import { PartesPago, partesIniciales, errorPartes, partesParaEnviar, CampoOperacion, errorOperacion, necesitaOperacion } from '../componentes/PagoEnPartes.jsx';

import { marca } from '../nucleo/marca';
const MAYORIA_EDAD = 18;
const correoValido = (c) => /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(c);

// Planes que trae la vista antigua antes de cargar el catálogo
const PLANES_INICIALES = [
  { valor: 'Mensual', precio: '80.00', texto: 'Mensual (S/. 80.00)' },
  { valor: 'Trimestral', precio: '200.00', texto: 'Trimestral (S/. 200.00)' },
  { valor: 'Semestral', precio: '350.00', texto: 'Semestral (S/. 350.00)' },
  { valor: 'Anual', precio: '600.00', texto: 'Anual (S/. 600.00)' }
];

// Parentesco del apoderado: los de siempre u otro familiar escrito (Tía, Abuela...), que se guarda con ese nombre
const PARENTESCOS = ['Madre', 'Padre', 'Tutor legal'];
const OTRO_FAMILIAR = '__otro';
const esOtroFamiliar = (f) => f.ap_otro || (!!f.apoderado_parentesco && !PARENTESCOS.includes(f.apoderado_parentesco));
const VACIO = {
  tipo: 'adulto', documento: '', nombres: '', apellidos: '', telefono: '', correo: '', direccion: '', fecha_nacimiento: '',
  reniecNombre: false, reniecFecha: false, marcaReniec: '',
  ap_nombres: '', ap_apellidos: '', apoderado_documento: '', apoderado_parentesco: '', ap_otro: false, apoderado_correo: '', apoderado_telefono: '', aviso_ingreso_apoderado: false,
  membresia_tipo: '', monto_pago: '', metodo_pago: '', operacion: '', partes: partesIniciales(), codigo_amiga: '',
  consentimiento: false, medio: 'codigo', correo_terminos: '', codigo_terminos: '', acepta_terminos: false
};



// Pasos de la inscripción (prototipo de Claude Design): se avanza con "Continuar" cuando el paso está completo y se
// puede volver a uno anterior tocándolo. Todos los pasos quedan montados (ocultos) para no perder lo escrito ni la cámara.
const PASOS = ['Datos', 'Membresía y pago', 'Términos', 'Biometría'];
const METODOS = [['Efectivo', 'fa-money-bill-wave', 'Efectivo'], ['Yape', 'fa-mobile-alt', 'Yape'], ['Plin', 'fa-mobile-alt', 'Plin'],
  ['Tarjeta', 'fa-credit-card', 'Tarjeta (POS)'], ['Mixto', 'fa-layer-group', 'En partes']];

// "Trae a tu amiga": si la nueva clienta trae el código de una socia, las dos ganan días gratis al pagar
function CodigoAmiga({ valor, alCambiar }) {
  const [quien, setQuien] = useState(null); // null | { nombre, dias_amiga } | { error }
  useEffect(() => {
    const c = valor.trim();
    if (c.length < 4) { setQuien(null); return undefined; }
    let vigente = true;
    const espera = setTimeout(() => {
      api(`/api/comunidad/amiga/${encodeURIComponent(c)}`)
        .then(d => { if (vigente) setQuien(d.activo === false ? { error: '"Trae a tu amiga" está pausado: no dará días.' } : d); })
        .catch(e => { if (vigente) setQuien({ error: e.message || 'Ese código no existe.' }); });
    }, 350);
    return () => { vigente = false; clearTimeout(espera); };
  }, [valor]);
  return (
    <div className="row mt-3">
      <div className="col-md-6">
        <label className="form-label" htmlFor="insc_codigo_amiga">¿La invitó una amiga? <span className="text-muted fw-normal">(código, opcional)</span></label>
        <input id="insc_codigo_amiga" className="form-control text-uppercase" maxLength={12} autoComplete="off" placeholder="Ej.: ANA7K2Q" value={valor} onChange={e => alCambiar(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        {quien && quien.error ? <small className="text-danger d-block mt-1" id="insc_amiga_aviso">{quien.error}</small>
          : quien ? <small className="text-success fw-bold d-block mt-1" id="insc_amiga_aviso"><i className="fas fa-heart me-1"></i>La invitó {quien.nombre}: al pagar, las dos ganan días gratis (ella +{quien.dias_amiga}).</small> : null}
      </div>
    </div>
  );
}

export default function Inscripcion({ sesion, ir }) {
  const [f, setF] = useState(VACIO);
  const poner = (campo) => (valor) => setF(x => ({ ...x, [campo]: valor }));
  const [planes, setPlanes] = useState(PLANES_INICIALES);
  const [buscandoDni, setBuscandoDni] = useState(false);
  const [paso, setPaso] = useState(1);
  const [falta, setFalta] = useState(''); // lo que falta para pasar al siguiente paso (abajo, en rojo)
  const [lista, setLista] = useState(null); // inscripción guardada (pantalla final)
  const [procesando, setProcesando] = useState(false);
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
        return { valor: plan.nombre, precio, texto: `${plan.nombre} (S/. ${precio}${plan.en_oferta ? ' — oferta' : ''})`, dias: plan.duracion_dias, oferta: !!plan.en_oferta };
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

  // ====== PASE DE INVITADA: descuento al inscribirse (vino con su pase y está dentro de sus 48 horas) ======
  const [ofertaPase, setOfertaPase] = useState(null);
  useEffect(() => {
    const dni = String(f.documento || '').trim();
    if (!/^\d{8}$/.test(dni)) { setOfertaPase(null); return undefined; }
    let vigente = true;
    api(`/api/comunidad/pases/oferta/${dni}`).then(r => { if (vigente) setOfertaPase(r.oferta); }).catch(() => { if (vigente) setOfertaPase(null); });
    return () => { vigente = false; };
  }, [f.documento]);
  // Lo que se cobra: el precio de la membresía menos el descuento de invitada (nunca menos de S/ 1)
  const montoCobrar = f.monto_pago === '' ? '' : (ofertaPase ? Math.max(1, Math.round((Number(f.monto_pago) - ofertaPase.descuento) * 100) / 100).toFixed(2) : f.monto_pago);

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
      if (data.ex_clienta) {
        // Ya fue clienta (dada de baja): se completan sus datos guardados, sin gastar la consulta a RENIEC
        setF(x => ({
          ...x,
          nombres: data.nombres || '', apellidos: data.apellidos || '', reniecNombre: !!data.nombre_verificado,
          fecha_nacimiento: data.fecha_nacimiento || x.fecha_nacimiento, reniecFecha: false,
          telefono: data.telefono || x.telefono, correo: data.correo || x.correo, direccion: data.direccion || x.direccion,
          marcaReniec: `Ya fue clienta${data.membresia ? ` (última membresía: ${data.membresia}${data.vence ? `, venció el ${data.vence.split('-').reverse().join('/')}` : ''})` : ''}: se completaron sus datos guardados. Revísalos y continúa.`
        }));
        return;
      }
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
      if (e.estado === 409 && e.datos && e.datos.ya_inscrita) {
        // Ya está inscrita: resumen de sus datos (sin gastar la consulta) y lo que se puede hacer con ella
        const d = e.datos;
        const fila = (k, v) => `<tr><th class="text-muted fw-normal text-start pe-3">${k}</th><td class="text-start fw-bold">${escaparHTML(v || '—')}</td></tr>`;
        const vence = d.vence ? d.vence.split('-').reverse().join('/') : '';
        const r = await Swal.fire({
          icon: 'info', title: 'Esta clienta ya está inscrita',
          html: `<table class="table table-sm mb-2">${fila('Nombre', d.nombre)}${fila('DNI', d.documento)}${fila('Celular', d.telefono)}${fila('Correo', d.correo)}
            ${fila('Membresía', d.membresia ? `${d.membresia} · ${d.estado_membresia === 'Activa' ? 'vence' : 'venció'} el ${vence}` : 'Sin membresía')}${d.estado !== 'Activo' ? fila('Estado', d.estado) : ''}</table>
            <small class="text-muted">No hace falta llenar el formulario: renueva su membresía o abre su ficha.</small>`,
          showCancelButton: true, showDenyButton: true, confirmButtonText: 'Renovar membresía', denyButtonText: 'Ver su ficha', cancelButtonText: 'Cerrar',
          denyButtonColor: '#6B6762'
        });
        if (r.isConfirmed) ir(`/pagos?renovar=${d.cliente_id}`);
        else if (r.isDenied) ir(`/clientes?buscar=${dni}`);
        return;
      }
      if (e.estado) Swal.fire('Atención', (e.datos && e.datos.error) || 'No se pudo consultar el DNI. Ingresa el nombre manualmente.', 'info');
      else Swal.fire('Error de red', 'No se pudo conectar para validar el DNI. Ingresa el nombre manualmente.', 'error');
    } finally {
      setBuscandoDni(false);
    }
  }

  function cambiarDocumento(v) {
    documentoActual.current = v;
    setF(x => liberar({ ...x, documento: v })); // datos de otro DNI
  }
  const dniListo = /^\d{8}$/.test(f.documento.trim());
  const consultarReniec = () => { if (dniListo && !buscandoDni) buscarDni(f.documento.trim()); };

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
      monto_pago: montoCobrar,
      metodo_pago: f.metodo_pago,
      ...(f.metodo_pago === 'Mixto' ? { partes: partesParaEnviar(f.partes) } : {}),
      ...(necesitaOperacion(f.metodo_pago) ? { operacion: f.operacion } : {}),
      ...(f.codigo_amiga.trim() ? { codigo_amiga: f.codigo_amiga.trim() } : {}),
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
      const problemaPartes = errorPartes(montoCobrar, f.partes);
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

    setProcesando(true);
    try {
      const result = await api('/api/inscripcion', { metodo: 'POST', cuerpo: datosRegistro });
      if (result.success) {
        cerrarRegistroFacialSplit();
        setLista({ nombre, membresia: f.membresia_tipo, monto: montoCobrar, metodo: f.metodo_pago === 'Mixto' ? 'en partes' : f.metodo_pago,
          correo: conApoderado ? f.apoderado_correo.trim() : f.correo.trim(), biometria: descriptores.current.length > 0 || huella.current });
      } else {
        Swal.fire('Error', result.error || 'No se pudo completar la inscripción', 'error');
      }
    } catch (e) {
      console.error(e);
      if (e.estado) Swal.fire('Error', (e.datos && e.datos.error) || 'No se pudo completar la inscripción', 'error');
      else Swal.fire('Error', 'Fallo de conexión con el servidor', 'error');
    }
    setProcesando(false);
  }

  // Empieza otra inscripción desde cero (pantalla final)
  function nuevaInscripcion() {
    descriptores.current = []; huella.current = false;
    documentoActual.current = '';
    setF(VACIO); setEnvioTerminos(null); setPaso(1); setFalta(''); setLista(null);
  }

  // ====== PASOS ======
  // Lo que falta en cada paso ('' si está completo). El servidor vuelve a validar todo al guardar.
  function faltaEnPaso(n) {
    if (n === 1) {
      if (errorDe('dni', f.documento, true)) return 'Falta el DNI (8 dígitos y real).';
      if (buscandoDni) return 'Espera a que termine la consulta del DNI.';
      if (errorDe('parteNombre', f.nombres, true)) return 'Revisa los nombres (como figuran en el DNI).';
      if (errorDe('parteNombre', f.apellidos, true)) return 'Revisa los apellidos (como figuran en el DNI).';
      if (edad === null || edad < 0) return 'Falta la fecha de nacimiento.';
      if (esInscripcionMenor && edad >= MAYORIA_EDAD) return `Tiene ${edad} años: elige "Adulto" arriba.`;
      if (errorDe('celular', f.telefono, !esInscripcionMenor)) return esInscripcionMenor ? 'Revisa el celular del menor o déjalo vacío.' : 'Falta el celular (9 dígitos, empieza con 9).';
      if (errorDe('correo', f.correo, !esInscripcionMenor)) return esInscripcionMenor ? 'Revisa el correo del menor o déjalo vacío.' : 'Falta un correo válido.';
      if (!esInscripcionMenor && !f.direccion.trim()) return 'Falta la dirección.';
      if (edad < MAYORIA_EDAD) {
        if (apoderadoNombre.length < 5) return 'Falta el nombre completo del padre, madre o tutor.';
        if (!/^[A-Za-z0-9]{8,12}$/.test(f.apoderado_documento.trim())) return 'Falta el DNI o CE del apoderado.';
        if (!f.apoderado_parentesco) return 'Falta el parentesco del apoderado.';
        if (!/^\S+@\S+\.\S+$/.test(f.apoderado_correo.trim())) return 'Falta el correo del apoderado: con él entra a Mi cuenta y recibe los avisos.';
        if (!/^(\+?51)?9\d{8}$/.test(f.apoderado_telefono.replace(/[\s-]/g, ''))) return 'Falta el celular del apoderado (9 dígitos, empieza con 9).';
      }
      return '';
    }
    if (n === 2) {
      if (!f.membresia_tipo) return 'Elige una membresía.';
      if (!f.metodo_pago) return 'Elige el método de pago.';
      const op = errorOperacion(f.metodo_pago, f.operacion);
      if (op) return op;
      return f.metodo_pago === 'Mixto' ? (errorPartes(montoCobrar, f.partes) || '') : '';
    }
    if (n === 3) {
      if (f.medio === 'hoja') return f.acepta_terminos ? '' : 'Marca que firmó la hoja de términos.';
      if (!correoTerminos) return 'Escribe un correo en el paso 1 o usa la hoja impresa.';
      if (!envioTerminos) return 'Envía los términos y el código al correo.';
      if (!/^\d{6}$/.test(f.codigo_terminos.trim())) return 'Escribe el código de 6 dígitos que le llegó.';
    }
    return '';
  }
  function continuar(ev) {
    ev.preventDefault();
    if (paso === 4) { setFalta(''); procesarInscripcion(ev); return; }
    const problema = faltaEnPaso(paso);
    setFalta(problema);
    if (problema) return;
    setPaso(paso + 1);
    const zona = document.querySelector('.panel-modulo');
    if (zona) zona.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const irAPaso = (n) => { if (n < paso) { setPaso(n); setFalta(''); } };

  const opcional = esInscripcionMenor ? <span className="text-muted small opcional-menor"> (opcional)</span> : null;
  const planElegido = planes.find(p => p.valor === f.membresia_tipo);
  const metodoTexto = (METODOS.find(m => m[0] === f.metodo_pago) || [])[2];
  const oculto = (n) => (paso === n ? '' : ' d-none');

  if (lista) {
    return (
      <Pagina titulo="Inscripción Rápida" icono="fa-user-plus" sesion={sesion} ir={ir}>
        <div className="insc-lista" id="inscripcion-lista">
          <div className="insc-lista-check"><i className="fas fa-check"></i></div>
          <h3>¡Inscripción lista!</h3>
          <p>
            <b>{lista.nombre}</b> quedó inscrita con la membresía <b>{lista.membresia}</b> (S/ {Number(lista.monto || 0).toFixed(2)}, {lista.metodo}).
            {lista.correo ? <> La bienvenida y los términos llegan a <b>{lista.correo}</b>.</> : null}
            {lista.biometria ? null : <> Sin biometría: su asistencia se marca a mano en Asistencias.</>}
          </p>
          <div className="d-flex flex-wrap justify-content-center gap-2 mt-2">
            <button type="button" className="btn btn-outline-dark fw-bold" id="btn-inscribir-otra" onClick={nuevaInscripcion}>Inscribir otra</button>
            <button type="button" className="btn btn-gym fw-bold" onClick={() => ir('/clientes')}>Ver en Clientes</button>
          </div>
        </div>
      </Pagina>
    );
  }

  return (
    <Pagina titulo="Inscripción Rápida" icono="fa-user-plus" ayuda="Registra a una clienta nueva en 4 pasos: sus datos, la membresía y el pago, los términos y la biometría." sesion={sesion} ir={ir}>
      <div className="insc-zona">
        <div className="insc-principal">
          {/* Pasos */}
          <nav className="insc-pasos" aria-label="Pasos de la inscripción">
            {PASOS.map((texto, i) => {
              const n = i + 1;
              const estado = n < paso ? ' listo' : n === paso ? ' actual' : '';
              return (
                <button key={texto} type="button" className={`insc-paso${estado}`} onClick={() => irAPaso(n)} disabled={n > paso}
                  aria-current={n === paso ? 'step' : undefined} data-paso={n}>
                  <span className="insc-paso-barra"></span>
                  <span className="insc-paso-texto"><span className="insc-paso-num">{n < paso ? <i className="fas fa-check"></i> : n}</span>{texto}</span>
                </button>
              );
            })}
          </nav>

          <form id="formInscripcion" className="insc-tarjeta" onSubmit={continuar} noValidate>
            {/* ===== Paso 1: datos ===== */}
            <div className={`insc-paso-cuerpo${oculto(1)}`} id="paso-datos">
              <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
                <h5 className="insc-titulo flex-grow-1 mb-0" id="titulo-datos">{esInscripcionMenor ? 'Datos del menor' : 'Datos de la clienta'}</h5>
                {/* Un menor no necesita celular ni correo propios (los pone su apoderado) */}
                <div className="insc-segmento" role="group" aria-label="Tipo de inscripción">
                  <input type="radio" className="btn-check" name="tipo_inscripcion" id="tipo_adulto" value="adulto" checked={f.tipo === 'adulto'} onChange={() => poner('tipo')('adulto')} />
                  <label htmlFor="tipo_adulto">Adulto</label>
                  <input type="radio" className="btn-check" name="tipo_inscripcion" id="tipo_menor" value="menor" checked={f.tipo === 'menor'} onChange={() => poner('tipo')('menor')} />
                  <label htmlFor="tipo_menor">Menor de edad</label>
                </div>
              </div>
              <p className="small text-muted mb-3" id="tipo-ayuda">
                {esInscripcionMenor
                  ? <>El celular y el correo del menor son opcionales. Los del <b>apoderado</b> son obligatorios: a su correo llegan la bienvenida, el acceso a Mi cuenta y los avisos de ingreso.</>
                  : <>Para mayores de 18 años. Si la fecha de nacimiento es de un menor, cambia solo a &quot;Menor de edad&quot;.</>}
              </p>
              <div className="row">
                <div className="col-md-7 mb-3">
                  <div className="d-flex align-items-start gap-2">
                    <Campo etiqueta="DNI" valor={f.documento} alCambiar={cambiarDocumento} validar="dni" obligatorio id="documento" placeholder="8 dígitos" clase="flex-grow-1" autoFocus
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); consultarReniec(); } }} />
                    <button type="button" className="btn btn-outline-secondary ins-reniec" id="btn-reniec" onClick={consultarReniec}
                      disabled={!dniListo || buscandoDni || f.reniecNombre} title="Trae el nombre oficial del DNI (gasta una consulta del mes si es un DNI nuevo)">
                      {buscandoDni ? <><span className="spinner-border spinner-border-sm me-1"></span>Buscando</> : f.reniecNombre ? <><i className="fas fa-check me-1"></i>Validado</> : <><i className="fas fa-search me-1"></i>Consultar RENIEC</>}
                    </button>
                  </div>
                </div>
                <Campo etiqueta="Fecha de nacimiento" tipo="date" {...rangoFecha('nacimiento')} valor={f.fecha_nacimiento} alCambiar={poner('fecha_nacimiento')} obligatorio readOnly={f.reniecFecha} id="fecha_nacimiento"
                  ayuda={edadTexto} clase="col-md-5 mb-3" />
                <Campo etiqueta="Nombres" valor={f.nombres} alCambiar={poner('nombres')} validar="parteNombre" obligatorio readOnly={f.reniecNombre} id="nombres"
                  placeholder={buscandoDni ? 'Buscando en RENIEC...' : ''} autoComplete="off" clase="col-md-6 mb-3" />
                <Campo etiqueta="Apellidos" valor={f.apellidos} alCambiar={poner('apellidos')} validar="parteNombre" obligatorio readOnly={f.reniecNombre} id="apellidos"
                  autoComplete="off" clase="col-md-6 mb-3" />
                <div className="col-12 mb-2 mt-n2">
                  <small className="text-success fw-bold" id="nombre_reniec">{f.marcaReniec ? <><i className="fas fa-lock me-1"></i>{f.marcaReniec}</> : null}</small>
                </div>
                <Campo etiqueta={<>Celular{opcional}</>} tipo="tel" valor={f.telefono} alCambiar={poner('telefono')} validar="celular" obligatorio={!esInscripcionMenor} placeholder="9XXXXXXXX" id="telefono" clase="col-md-6 mb-3" />
                <Campo etiqueta={<>Correo{opcional}</>} tipo="email" valor={f.correo} alCambiar={poner('correo')} validar="correo" obligatorio={!esInscripcionMenor} placeholder="nombre@correo.com" id="correo" clase="col-md-6 mb-3" />
                <Campo etiqueta={<>Dirección{opcional}</>} valor={f.direccion} alCambiar={poner('direccion')} obligatorio={!esInscripcionMenor} id="direccion" clase="col-12 mb-3" />
              </div>

              {/* Menores: su padre, madre o tutor firma la inscripción (y, si quiere, autoriza la biometría) */}
              <div id="bloque-apoderado" className={`insc-apoderado${conApoderado ? '' : ' d-none'}`}>
                <div className="insc-apoderado-titulo" id="aviso-menor">
                  <i className="fas fa-users me-2"></i>
                  {edad === null || edad < 0
                    ? <>Su <b>padre, madre o tutor</b> debe estar presente. Indica la fecha de nacimiento del menor.</>
                    : <>Menor de edad ({edad} años): su <b>padre, madre o tutor</b> debe estar presente.</>}
                </div>
                <div className="row g-3">
                  <Campo etiqueta="Nombres del apoderado" valor={f.ap_nombres} alCambiar={poner('ap_nombres')} validar="parteNombre" id="apoderado_nombres" clase="col-md-4 mb-0" />
                  <Campo etiqueta="Apellidos del apoderado" valor={f.ap_apellidos} alCambiar={poner('ap_apellidos')} validar="parteNombre" id="apoderado_apellidos" clase="col-md-4 mb-0" />
                  <Campo etiqueta="DNI / CE del apoderado" valor={f.apoderado_documento} alCambiar={poner('apoderado_documento')} solo="documento" maxLength={12} id="apoderado_documento" clase="col-md-4 mb-0" />
                  <div className="col-md-4">
                    <label className="form-label" htmlFor="apoderado_parentesco">Parentesco</label>
                    <select className="form-select" id="apoderado_parentesco" value={esOtroFamiliar(f) ? OTRO_FAMILIAR : f.apoderado_parentesco}
                      onChange={(e) => { const v = e.target.value; setF(x => ({ ...x, ap_otro: v === OTRO_FAMILIAR, apoderado_parentesco: v === OTRO_FAMILIAR ? '' : v })); }}>
                      <option value="">Seleccione...</option>{PARENTESCOS.map(p => <option key={p}>{p}</option>)}<option value={OTRO_FAMILIAR}>Otro familiar (tío, abuela...)</option>
                    </select>
                    {esOtroFamiliar(f) ? <input className="form-control mt-2" id="apoderado_parentesco_otro" aria-label="¿Qué familiar es?" placeholder="¿Qué familiar es? Ej.: Tía, Abuela" maxLength={20}
                      value={f.apoderado_parentesco} onChange={(e) => poner('apoderado_parentesco')(e.target.value.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]/g, ''))} /> : null}
                  </div>
                  <Campo etiqueta="Correo del apoderado" tipo="email" valor={f.apoderado_correo} alCambiar={poner('apoderado_correo')} obligatorio={esInscripcionMenor}
                    maxLength={150} placeholder="Con él entra a Mi cuenta" id="apoderado_correo" clase="col-md-4 mb-0" />
                  <Campo etiqueta="Celular del apoderado" valor={f.apoderado_telefono} alCambiar={poner('apoderado_telefono')} solo="telefono" obligatorio={esInscripcionMenor}
                    maxLength={15} inputMode="tel" id="apoderado_telefono" clase="col-md-4 mb-0" />
                  <div className="col-12"><div className="form-check small">
                    <input className="form-check-input" type="checkbox" id="aviso_ingreso_apoderado" checked={f.aviso_ingreso_apoderado} onChange={(e) => poner('aviso_ingreso_apoderado')(e.target.checked)} />
                    <label className="form-check-label" htmlFor="aviso_ingreso_apoderado">El apoderado <b>autoriza</b> recibir un correo cada vez que el menor ingrese, con la hora y una foto de la cámara de ingreso (recortada a su rostro; {marca()} no la guarda).</label>
                  </div></div>
                </div>
              </div>
            </div>

            {/* ===== Paso 2: membresía y pago ===== */}
            <div className={`insc-paso-cuerpo${oculto(2)}`} id="paso-pago">
              <h5 className="insc-titulo" id="titulo-membresia">Membresía y pago</h5>
              {ofertaPase ? <div className="alert alert-success py-2 small"><i className="fas fa-ticket-alt me-1"></i>Vino con su <b>pase de invitada</b>: tiene <b>S/ {ofertaPase.descuento.toFixed(2)} de descuento</b> (vale hasta el {ofertaPase.hasta.slice(8, 10)}/{ofertaPase.hasta.slice(5, 7)} a las {ofertaPase.hasta.slice(11, 16)}). Ya está restado del total.</div> : null}
              <div className="insc-opciones insc-planes" role="radiogroup" aria-label="Membresía" id="membresia_tipo">
                {planes.map(p => (
                  <button key={p.valor} type="button" role="radio" aria-checked={f.membresia_tipo === p.valor} data-plan={p.valor}
                    className={`insc-opcion${f.membresia_tipo === p.valor ? ' elegida' : ''}`} onClick={() => elegirPlan(p.valor)}>
                    <span className="fw-bold">{p.valor}</span>
                    <span className="insc-plan-precio">S/ {p.precio}</span>
                    <span className="small text-muted">{p.dias ? `${p.dias} días` : ''}{p.oferta ? <span className="insc-oferta">Oferta</span> : null}</span>
                  </button>
                ))}
              </div>
              <div className="mt-3">
                <span className="form-label d-block">Método de pago</span>
                <div className="d-flex flex-wrap gap-2" role="radiogroup" aria-label="Método de pago" id="metodo_pago">
                  {METODOS.map(([valor, icono, texto]) => (
                    <button key={valor} type="button" role="radio" aria-checked={f.metodo_pago === valor} data-metodo={valor}
                      className={`insc-metodo${f.metodo_pago === valor ? ' elegido' : ''}`} onClick={() => poner('metodo_pago')(valor)}>
                      <i className={`fas ${icono}`}></i>{texto}
                    </button>
                  ))}
                </div>
              </div>
              {f.metodo_pago === 'Mixto' ? <div className="mt-3"><PartesPago idBase="insc_parte" total={Number(montoCobrar || 0)} partes={f.partes} alCambiar={poner('partes')} /></div> : null}
              <div className="row mt-3"><CampoOperacion id="insc_operacion" metodo={f.metodo_pago} valor={f.operacion} alCambiar={poner('operacion')} clase="col-md-6 mb-0" /></div>
              <CodigoAmiga valor={f.codigo_amiga} alCambiar={poner('codigo_amiga')} />
            </div>

            {/* ===== Paso 3: términos (obligatorio: es el contrato del servicio) ===== */}
            <div className={`insc-paso-cuerpo${oculto(3)}`} id="bloque-terminos">
              <h5 className="insc-titulo mb-1">Términos y condiciones</h5>
              <p className="small text-muted mb-3">La clienta (o su apoderado) debe <b>leerlos antes de aceptarlos</b>. Elige cómo:</p>
              <div className="insc-opciones insc-medios" role="radiogroup" aria-label="Cómo acepta los términos">
                {[['codigo', 'fa-paper-plane', 'Código al correo', 'Le llegan los términos y un código de 6 dígitos; los lee en su celular y te dicta el código.'],
                  ['hoja', 'fa-file-signature', 'Hoja impresa firmada', 'Para quien no tiene correo. Imprímela, que la firme y guárdala.']].map(([valor, icono, titulo, detalle]) => (
                  <button key={valor} type="button" role="radio" aria-checked={f.medio === valor} id={`medio_${valor}`}
                    className={`insc-opcion insc-medio${f.medio === valor ? ' elegida' : ''}`} onClick={() => poner('medio')(valor)}>
                    <i className={`fas ${icono}`}></i>
                    <span><span className="fw-bold d-block">{titulo}</span><span className="small text-muted">{detalle}</span></span>
                  </button>
                ))}
              </div>
              <div id="zona-codigo" className={`mt-3${f.medio === 'codigo' ? '' : ' d-none'}`}>
                <div className="row g-2 align-items-end">
                  <div className="col-md-6">
                    <label className="form-label" htmlFor="correo_terminos">Enviar a</label>
                    <select className="form-select" id="correo_terminos" value={correoTerminos} onChange={(e) => poner('correo_terminos')(e.target.value)}>
                      {correosTerminos.length
                        ? correosTerminos.map(([v, t]) => <option key={v} value={v}>{t}</option>)
                        : <option value="">Primero escribe el correo (paso 1)</option>}
                    </select>
                  </div>
                  <div className="col-md-6">
                    <button type="button" className="btn btn-gym fw-bold w-100" id="btn-enviar-terminos" disabled={enviando} onClick={enviarTerminos}><i className="fas fa-paper-plane me-2"></i>{envioTerminos ? 'Volver a enviar' : 'Enviar términos y código'}</button>
                  </div>
                  <div className="col-md-6">
                    <label className="form-label" htmlFor="codigo_terminos">Código que te dicta</label>
                    <input className="form-control insc-codigo" id="codigo_terminos" ref={campoCodigo} maxLength={6} inputMode="numeric" placeholder="000000"
                      value={f.codigo_terminos} onChange={(e) => poner('codigo_terminos')(SOLO.digitos(e.target.value))} />
                  </div>
                  <div className="col-md-6">
                    <small id="estado-terminos" className="text-success fw-bold">
                      {envioTerminos ? <><i className="fas fa-check-circle me-1"></i>Enviado a {envioTerminos.correo}. Vence en {envioTerminos.vence} min.</> : null}
                    </small>
                  </div>
                </div>
              </div>
              <div id="zona-hoja" className={`mt-3${f.medio === 'hoja' ? '' : ' d-none'}`}>
                <div className="d-flex flex-wrap gap-2 mb-3">
                  <button type="button" className="btn btn-sm btn-outline-dark" id="btn-imprimir-terminos" onClick={imprimirTerminos}><i className="fas fa-print me-1"></i>Imprimir para firmar</button>
                  <button type="button" className="btn btn-sm btn-outline-dark" id="btn-cartel-terminos" onClick={cartelTerminos}><i className="fas fa-qrcode me-1"></i>Cartel con QR</button>
                </div>
                <div className="form-check">
                  <input className="form-check-input" type="checkbox" id="acepta_terminos" checked={f.acepta_terminos} onChange={(e) => poner('acepta_terminos')(e.target.checked)} />
                  <label className="form-check-label" htmlFor="acepta_terminos">La clienta (o su apoderado) <b>firmó la hoja</b> de términos y declara estar apta para hacer ejercicio.</label>
                </div>
              </div>
              <small className="text-muted d-block mt-3">Al terminar se le envía una copia por correo junto con su declaración de salud. <a href="/paginaweb/pages/terminos.html" target="_blank" rel="noopener noreferrer">Ver términos en la web</a></small>
            </div>

            {/* ===== Paso 4: biometría (voluntaria, Ley 29733) ===== */}
            <div className={`insc-paso-cuerpo${oculto(4)}`} id="paso-biometria">
              <h5 className="insc-titulo mb-1">Biometría <span className="small text-muted fw-bold">(opcional)</span></h5>
              <p className="small text-muted mb-3">Sin autorización igual se inscribe y su asistencia se marca a mano en Asistencias.</p>
              <div className="insc-consentimiento">
                <div className="form-check mb-0">
                  <input className="form-check-input" type="checkbox" id="consentimiento_biometrico" checked={f.consentimiento} onChange={(e) => cambiarConsentimiento(e.target.checked)} />
                  <label className="form-check-label" htmlFor="consentimiento_biometrico">
                    <b>Autoriza el tratamiento de sus datos biométricos</b> (rostro / huella) solo para registrar su asistencia. Ley 29733.{' '}
                    <a href="#" id="ver-texto-consentimiento" onClick={(e) => { e.preventDefault(); mostrarTextoConsentimiento(); }}>Leer el texto completo</a>
                  </label>
                </div>
              </div>
              <div className="insc-bio">
                {/* Cámara: siempre montada para que la librería tenga dónde dibujar */}
                <div className={`insc-camara${dividida ? '' : ' d-none'}`} id="zona-biometria">
                  <div className="card border-0">
                    <div className="insc-video">
                      <video id="videoElement" ref={video} autoPlay muted playsInline></video>
                      <canvas id="canvasElement" ref={lienzo}></canvas>
                      <button type="button" className="insc-cerrar-camara" onClick={cerrarRegistroFacialSplit} aria-label="Cerrar registro facial"><i className="fas fa-times"></i></button>
                    </div>
                    {/* Guía del escaneo DEBAJO del video (nada encima de la cara): la dibuja la librería */}
                    <div id="scan-guia" ref={cajaGuia} className="pt-2"></div>
                    <button type="button" className="btn btn-gym fw-bold w-100 mt-2" id="btn-iniciar-escaneo" disabled={botonEscaneo.deshabilitado} onClick={iniciarEscaneoGuiadoSplit}>{botonEscaneo.texto}</button>
                  </div>
                </div>
                <div className="insc-bio-botones">
                  <button type="button" className="insc-bio-boton btn-biometria" disabled={!f.consentimiento} onClick={abrirRegistroFacialSplit}>
                    <i className="fas fa-camera"></i><span><b>Registrar rostro</b><small>Con la cámara, unos 20 segundos</small></span>
                  </button>
                  <button type="button" className="insc-bio-boton btn-biometria" disabled={!f.consentimiento} onClick={iniciarRegistroHuella}>
                    <i className="fas fa-fingerprint"></i><span><b>Registrar huella</b><small>Apoyando el dedo en el lector</small></span>
                  </button>
                </div>
              </div>
            </div>

            {/* Pie: atrás, lo que falta y continuar */}
            <div className="insc-pie">
              {paso > 1 ? <button type="button" className="btn btn-link insc-atras" onClick={() => { setPaso(paso - 1); setFalta(''); }}><i className="fas fa-arrow-left me-2"></i>Atrás</button> : null}
              <span className="insc-falta" id="falta-inscripcion" role="alert">{falta}</span>
              <button type="submit" className="btn btn-gym fw-bold insc-siguiente" id="btn-continuar" disabled={procesando}>
                {procesando ? <><span className="spinner-border spinner-border-sm me-2"></span>Procesando…</> : paso < 4 ? <>Continuar<i className="fas fa-arrow-right ms-2"></i></> : <><i className="fas fa-check-circle me-2"></i>Procesar inscripción</>}
              </button>
            </div>
          </form>
        </div>

        {/* Resumen (fijo al costado) */}
        <aside className="insc-resumen" aria-label="Resumen de la inscripción">
          <span className="insc-resumen-etiqueta">Resumen</span>
          <div>
            <div className="insc-resumen-nombre">{nombre || 'Clienta nueva'}</div>
            <div className="small text-muted">{f.documento ? `DNI ${f.documento}` : 'Sin DNI todavía'}{edad !== null && edad >= 0 ? ` · ${edad} años` : ''}</div>
            {conApoderado ? <span className="insc-chip mt-2"><i className="fas fa-child me-1"></i>Menor · apoderado {apoderadoNombre || 'por completar'}</span> : null}
          </div>
          <dl className="insc-resumen-lista">
            <div><dt>Membresía</dt><dd>{f.membresia_tipo || '—'}</dd></div>
            <div><dt>Duración</dt><dd>{planElegido && planElegido.dias ? `${planElegido.dias} días` : '—'}</dd></div>
            <div><dt>Método</dt><dd>{metodoTexto || '—'}</dd></div>
            <div><dt>Términos</dt><dd>{faltaEnPaso(3) ? 'Pendiente' : f.medio === 'hoja' ? 'Hoja firmada' : 'Código al correo'}</dd></div>
          </dl>
          <div className="insc-resumen-total"><span>Total</span><b id="monto_pago">S/ {Number(montoCobrar || 0).toFixed(2)}</b></div>
          {ofertaPase ? <div className="small text-success fw-bold" id="insc_oferta_pase"><i className="fas fa-ticket-alt me-1"></i>Descuento de invitada: −S/ {ofertaPase.descuento.toFixed(2)}</div> : null}
        </aside>
      </div>
    </Pagina>
  );
}
