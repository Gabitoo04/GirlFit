// =============================================
// Nombre del gimnasio para los textos que ve la gente (correos, PDF, notificaciones, web, app)
// =============================================
// Sale de Configuración → Datos del gimnasio (nombre comercial y ciudad), para instalar el sistema en otro gimnasio
// sin tocar el código. Se lee en cada uso: si lo cambian, lo nuevo sale al instante.
const empresa = () => require('../services/configWebService').leerEmpresa();

const marca = () => empresa().nombre_comercial;
const ciudad = () => empresa().ciudad;
// Gimnasio solo para mujeres (GIRL FIT) o mixto: cambia los textos que lo afirman (web, términos, PDF)
const soloMujeres = () => empresa().publico !== 'mixto';
// Para nombres de archivo: "GIRL FIT" -> "GIRLFIT", "Gym Ñandú" -> "GymNandu"
const marcaArchivo = () => marca().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '') || 'Gimnasio';
// Lo que sale en el estado de cuenta de la tarjeta (Mercado Pago: hasta 22 letras o números, en mayúsculas)
const marcaTarjeta = () => marcaArchivo().toUpperCase().slice(0, 22);

// Trato según el público: solo mujeres -> el texto en femenino; mixto -> la otra forma (neutra o "socio/cliente")
const trato = (femenino, mixto) => (soloMujeres() ? femenino : mixto);

// ---------- Adaptar un texto escrito en femenino a un gimnasio mixto ----------
// Los textos del sistema están escritos para GIRL FIT (solo mujeres). En un gimnasio mixto, adaptar() cambia las
// frases en femenino por su forma general (cliente, socio, en condiciones...). Se aplica en los puntos por donde pasa
// todo: textos legales, correos, notificaciones de la app, mensajes de error y PDF. En un gimnasio solo de mujeres
// devuelve el texto tal cual. Orden: de lo más largo a lo más corto (las frases antes que las palabras sueltas).
const CAMBIOS = [
  ['¡Bienvenida de vuelta!', '¡Qué bueno verte de vuelta!'],
  ['Clienta no encontrada', 'Cliente no encontrado'], ['clienta no encontrada', 'cliente no encontrado'],
  ['¡Bienvenida a ', '¡Te damos la bienvenida a '],
  ['Bienvenida a ', 'Te damos la bienvenida a '],
  ['¡Bienvenida!', '¡Te damos la bienvenida!'],
  ['Bienvenida ', 'Te damos la bienvenida, '],
  ['todas las socias', 'todos los socios'], ['todas las clientas', 'todos los clientes'],
  ['las demás socias', 'los demás socios'], ['las demás clientas', 'los demás clientes'],
  ['nuestras socias', 'nuestros socios'], ['nuestras clientas', 'nuestros clientes'],
  ['Nuestras socias', 'Nuestros socios'], ['Nuestras clientas', 'Nuestros clientes'],
  ['a la clienta', 'al cliente'], ['de la clienta', 'del cliente'], ['a la socia', 'al socio'], ['de la socia', 'del socio'],
  ['las clientas', 'los clientes'], ['Las clientas', 'Los clientes'], ['las socias', 'los socios'], ['Las socias', 'Los socios'],
  ['la clienta', 'el cliente'], ['La clienta', 'El cliente'], ['la socia', 'el socio'], ['La socia', 'El socio'],
  ['una clienta', 'un cliente'], ['Una clienta', 'Un cliente'], ['una socia', 'un socio'], ['Una socia', 'Un socio'],
  ['esta clienta', 'este cliente'], ['Esta clienta', 'Este cliente'], ['otra clienta', 'otro cliente'], ['Otra clienta', 'Otro cliente'],
  ['una menor de edad', 'un menor de edad'], ['una menor', 'un menor'], ['la menor', 'el menor'], ['La menor', 'El menor'],
  ['clientas', 'clientes'], ['Clientas', 'Clientes'], ['clienta', 'cliente'], ['Clienta', 'Cliente'],
  ['socias', 'socios'], ['Socias', 'Socios'], ['socia', 'socio'], ['Socia', 'Socio'],
  ['las entrenadoras', 'el equipo de entrenamiento'], ['Las entrenadoras', 'El equipo de entrenamiento'],
  ['la ve ella', 'la ve esa persona'], ['reconocerla y atenderla', 'reconocerle y atenderle'],
  ['apta para', 'en condiciones para'], ['inscrita', 'inscrito'], ['Inscrita', 'Inscrito'],
  ['invitadas', 'invitados'], ['invitada', 'invitado'], ['Invitada', 'Invitado'],
  ['de invitada', 'de invitado'], ['usuarias', 'personas usuarias']
];
// Solo palabras completas: "socia" no toca "asociado" ni "sociales"
const PATRONES = CAMBIOS.map(([de, a]) => {
  const letra = /\p{L}/u;
  const cuerpo = de.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // El borde de palabra solo se revisa donde la frase empieza o termina con una letra
  return [new RegExp(`${letra.test(de[0]) ? '(?<!\\p{L})' : ''}${cuerpo}${letra.test(de[de.length - 1]) ? '(?!\\p{L})' : ''}`, 'gu'), a];
});
function adaptar(texto) {
  if (texto == null || typeof texto !== 'string' || soloMujeres()) return texto;
  return PATRONES.reduce((t, [re, a]) => t.replace(re, a), texto);
}
// Lo mismo para listas y objetos (secciones de los términos, párrafos de un PDF)
function adaptarTodo(valor) {
  if (soloMujeres()) return valor;
  if (typeof valor === 'string') return adaptar(valor);
  if (Array.isArray(valor)) return valor.map(adaptarTodo);
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, adaptarTodo(v)]));
  return valor;
}

module.exports = { marca, ciudad, soloMujeres, marcaArchivo, marcaTarjeta, trato, adaptar, adaptarTodo, CAMBIOS };
