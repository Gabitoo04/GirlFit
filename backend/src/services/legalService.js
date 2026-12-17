// =============================================
// GIRL FIT - Textos legales (Términos y condiciones, Privacidad y Declaración de salud)
// =============================================
// Única fuente de los textos: los muestra la página web (/api/publico/legal) y los usan los PDF que
// recibe cada clienta al inscribirse. Al cambiar algo importante, subir VERSION: cada clienta guarda la
// versión que aceptó (clientes.terminos_version).
// Base legal: Código de Protección y Defensa del Consumidor (Ley 29571), Ley de Protección de Datos
// Personales (Ley 29733) y su reglamento (D.S. 016-2024-JUS), Código Civil (art. 1328) y Libro de
// Reclamaciones (D.S. 011-2011-PCM). Orientativo: revisar con un abogado antes de operar.

const { marca, soloMujeres } = require('../utils/marca');
const VERSION = 'v4-2026-11'; // v4: foto de perfil y eliminar la cuenta desde la app (30 días para arrepentirse)
const ACTUALIZADO = '20/11/2026';

// Razón social, RUC, dirección y contacto: se editan en Configuración -> Datos del Gimnasio
const empresa = () => require('./configWebService').leerEmpresa();

// Reglas del negocio que aparecen en los términos (ajustables)
const REGLAS = {
  dias_maximos_congelamiento: parseInt(process.env.CONGELAMIENTO_MAX_DIAS, 10) || 30, // el mismo límite que congelamientoService
  dias_desistimiento: 7 // devolución total si no usó la membresía
};

const terminos = (EMPRESA = empresa()) => [
  { titulo: '1. Quiénes somos', texto: [
    `El servicio lo presta ${EMPRESA.razon_social}, RUC ${EMPRESA.ruc}, con domicilio en ${EMPRESA.direccion} (en adelante, "${marca()}"). Contacto: ${EMPRESA.correo} / ${EMPRESA.telefono}.`
  ] },
  // Gimnasio mixto (Datos del gimnasio → Público): la cláusula 2 cambia sin mover la numeración
  soloMujeres() ? { titulo: '2. Espacio exclusivo para mujeres', texto: [
    marca() + ' es un gimnasio exclusivo para mujeres por razones objetivas de privacidad, seguridad y comodidad de sus usuarias. Por ello no se permite el ingreso de acompañantes a la zona de entrenamiento.'
  ] } : { titulo: '2. Acceso a la zona de entrenamiento', texto: [
    'Por la privacidad, seguridad y comodidad de quienes entrenan, solo ingresan a la zona de entrenamiento las personas con membresía vigente o pase del día. No se permite el ingreso de acompañantes.'
  ] },
  { titulo: '3. Membresías, precios y pagos', texto: [
    'Los precios se muestran en soles (S/) e incluyen el IGV. Se paga en recepción (efectivo, tarjeta o Yape) o en la página web con tarjeta, Yape o Mercado Pago.',
    'Cada membresía dura el número de días indicado en ella, contado desde la fecha de inicio. No se renueva ni se cobra automáticamente: al vencer, la clienta decide si renueva.',
    'La membresía es personal e intransferible. El acceso se valida con el DNI y, si la clienta lo autoriza, con su rostro o huella.'
  ] },
  { titulo: '4. Congelamiento', texto: [
    `La clienta puede congelar su membresía vigente hasta ${REGLAS.dias_maximos_congelamiento} días cada vez, solicitándolo en recepción con el motivo. Los días congelados se suman a la fecha de vencimiento.`
  ] },
  { titulo: '5. Cancelación y devoluciones', texto: [
    `Si la clienta no ha usado su membresía, puede cancelarla dentro de los ${REGLAS.dias_desistimiento} días siguientes a la compra y recibir la devolución total por el mismo medio de pago.`,
    'Si por una lesión o enfermedad acreditada con certificado médico no puede entrenar, la membresía se congela por el tiempo indicado o se devuelve la parte no usada.',
    'Si ' + marca() + ' cierra la sede o deja de prestar el servicio, devuelve la parte no usada de la membresía.',
    'Las solicitudes se presentan en recepción o al correo de contacto y se responden en un plazo máximo de 15 días hábiles.'
  ] },
  { titulo: '6. Horarios y tarifas', texto: [
    'Los cambios de horario o de tarifas se avisan con al menos 7 días de anticipación en la sede y en la página web. Un cambio de tarifa no afecta a las membresías ya pagadas.'
  ] },
  { titulo: '7. Salud y seguridad', texto: [
    'Antes de inscribirse, la clienta declara que se encuentra apta para hacer ejercicio físico y se compromete a informar cualquier condición de salud (embarazo, lesiones, enfermedades cardiacas, etc.). Se recomienda contar con una evaluación médica.',
    'La clienta asume los riesgos propios de la actividad física: sobreesfuerzo, no seguir las indicaciones de las entrenadoras o no informar una condición de salud.',
    marca() + ' responde por los daños que se deban a su culpa: equipos o instalaciones en mal estado, o indicaciones inadecuadas de su personal. Ninguna cláusula de estos términos limita esa responsabilidad.'
  ] },
  { titulo: '8. Normas de convivencia', texto: [
    'Usar toalla personal y limpiar las máquinas después de usarlas, devolver los equipos (pesas, colchonetas, bandas) a su lugar y respetar a las demás socias y al personal. Ante faltas graves o reiteradas, ' + marca() + ' puede suspender el acceso, devolviendo la parte no usada de la membresía.'
  ] },
  { titulo: '9. Casilleros y objetos personales', texto: [
    'Los casilleros son de uso temporal, solo durante el entrenamiento. ' + marca() + ' mantiene medidas razonables de seguridad y recomienda no dejar objetos de valor. Responde por la pérdida o el daño de objetos cuando se deba a una falla de su parte (por ejemplo, un casillero dañado o sin la vigilancia ofrecida).'
  ] },
  { titulo: '10. Menores de edad', texto: [
    'Las menores de 18 años se inscriben con la autorización de su padre, madre o tutor legal, quien acepta estos términos en su nombre y queda registrado en el sistema.'
  ] },
  { titulo: '11. Datos personales', texto: [
    'El tratamiento de los datos de la clienta se rige por la Política de privacidad publicada en la página web. Los datos biométricos (rostro y huella) solo se usan con su autorización expresa, que puede revocar en cualquier momento.',
    'Foto de perfil: es opcional. Si la clienta sube una en la app o en "Mi cuenta", la ve ella y el personal de ' + marca() + ' (recepción) en el sistema del gimnasio, para reconocerla y atenderla. No se publica ni se comparte con terceros, y puede cambiarla o quitarla cuando quiera.',
    'Eliminar la cuenta: la clienta puede pedirlo desde la app o "Mi cuenta". La cuenta queda desactivada 30 días; si vuelve a ingresar con su DNI y contraseña antes de ese plazo, la recupera tal como estaba. Pasados los 30 días se borran sus datos personales, fotos y datos biométricos, y su membresía vigente se cancela sin devolución. Si después vuelve a inscribirse, se crea una cuenta nueva sin el historial anterior.'
  ] },
  { titulo: '12. Reclamos', texto: [
    'Contamos con un Libro de Reclamaciones físico en la sede y uno virtual en la página web. Respondemos en un plazo máximo de 15 días hábiles. La clienta también puede acudir al INDECOPI.'
  ] }
];

const privacidad = (EMPRESA = empresa()) => [
  { titulo: '1. Responsable', texto: [
    `${EMPRESA.razon_social} (RUC ${EMPRESA.ruc}), ${EMPRESA.direccion}. Para cualquier consulta sobre tus datos: ${EMPRESA.correo}.`
  ] },
  { titulo: '2. Qué datos tratamos', texto: [
    'Identificación y contacto: nombre, DNI, fecha de nacimiento, celular, correo y dirección.',
    'Servicio: membresías, pagos, asistencias y rutinas.',
    'Datos biométricos (rostro y huella), solo si los autorizas expresamente. Se guardan como números (patrones), no como fotografías.',
    'Si eres menor de edad: los datos de tu padre, madre o tutor que autoriza la inscripción (nombre, documento, parentesco, correo y celular).',
    'Fotos que subes en la app (opcionales): tu foto de perfil, que ves tú y el personal de ' + marca() + ' para reconocerte, y tus fotos de progreso, que solo ves tú. Se guardan sin la ubicación ni otros datos del celular.',
    'Preferencias de la app, como la paleta de colores que elijas.'
  ] },
  { titulo: '3. Para qué los usamos', texto: [
    'Gestionar tu membresía, registrar tus pagos y asistencias, enviarte comprobantes y avisos de vencimiento, y atender tus solicitudes y reclamos.',
    'Solo te enviaremos promociones si lo aceptas por separado; puedes dejar de recibirlas cuando quieras.',
    'Menores de edad: su padre, madre o tutor puede ver en "Mi cuenta" la membresía, rutina, asistencias y pagos del menor. Si lo autoriza por separado, recibe un correo cada vez que el menor ingresa, con la hora y una foto tomada por la cámara de ingreso, recortada a su rostro. Esa foto no se guarda en el sistema: solo se envía en ese correo. La autorización puede retirarse en cualquier momento en recepción.'
  ] },
  { titulo: '4. Con quién los compartimos', texto: [
    'Con Mercado Pago, únicamente para procesar los pagos en línea (' + marca() + ' no guarda los datos de tu tarjeta), y con las autoridades cuando la ley lo exija. No vendemos tus datos.'
  ] },
  { titulo: '5. Cuánto tiempo los guardamos', texto: [
    'Mientras seas socia y luego el tiempo que exigen las normas contables y tributarias. Los datos biométricos se eliminan apenas revocas tu autorización o dejas de ser socia.',
    'Si eliminas tu cuenta desde la app o "Mi cuenta", queda desactivada 30 días (puedes recuperarla ingresando de nuevo). Luego borramos tus datos personales, tus fotos y tus datos biométricos. Solo conservamos, sin tu nombre, los pagos y comprobantes que la ley obliga a guardar.',
    'Si consultamos tu DNI en RENIEC para inscribirte y no llegas a ser socia, los nombres que nos dio RENIEC se borran a los 30 días (también si es el DNI de una menor de edad).'
  ] },
  { titulo: '6. Tus derechos (ARCO)', texto: [
    `Puedes pedir acceso, rectificación, cancelación u oposición sobre tus datos en recepción o escribiendo a ${EMPRESA.correo}. Respondemos en los plazos de ley. Si no estás conforme, puedes acudir a la Autoridad Nacional de Protección de Datos Personales.`
  ] },
  { titulo: '7. Seguridad', texto: [
    'Aplicamos medidas técnicas y organizativas para proteger tus datos: acceso con contraseña y permisos por cargo, conexiones cifradas y registro de actividad del personal.'
  ] }
];

// Declaración de salud y riesgos (PDF que firma la clienta al inscribirse)
// Función: lleva el nombre del gimnasio configurado en el momento de usarlo
const responsabilidad = () => [
  'declaro que me encuentro apta para realizar actividad física, rutinas de fuerza y ejercicio cardiovascular, y que he informado a ' + marca() + ' cualquier condición de salud que pueda agravarse con el esfuerzo físico (o que cuento con la autorización de mi médico).',
  'Entiendo y asumo los riesgos propios del ejercicio: lesiones por sobreesfuerzo, por no seguir las indicaciones de las entrenadoras o por condiciones de salud que no haya informado.',
  marca() + ' mantiene sus equipos e instalaciones en buen estado y responde por los daños que se deban a su culpa, conforme a ley. Nada en esta declaración limita esa responsabilidad.',
  'Me comprometo a seguir las indicaciones de las entrenadoras, usar los equipos con precaución y avisar al personal si sufro alguna molestia durante el entrenamiento.'
];

function publico() {
  const e = empresa();
  return { version: VERSION, actualizado: ACTUALIZADO, empresa: e, terminos: terminosAdaptados(e), privacidad: privacidadAdaptada(e) };
}
// Gimnasio mixto (Datos del gimnasio → Público): los textos escritos en femenino pasan a su forma general
const { adaptarTodo } = require('../utils/marca');
const terminosAdaptados = (e) => adaptarTodo(terminos(e));
const privacidadAdaptada = (e) => adaptarTodo(privacidad(e));

module.exports = { VERSION, ACTUALIZADO, REGLAS, get RESPONSABILIDAD() { return adaptarTodo(responsabilidad()); }, empresa, terminos: terminosAdaptados, privacidad: privacidadAdaptada, publico };
