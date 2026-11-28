// =============================================
// GIRL FIT - Validación de datos de personas (clientas, usuarios, apoderados)
// =============================================
// Cada función limpia el valor (espacios de más) y lo devuelve listo para guardar, o lanza AppError
// con un mensaje claro. Vacío opcional -> null (no choca con los índices UNIQUE).
// Las mismas reglas están en el navegador (frontend/panel-react/src/nucleo/validar.js) para avisar al escribir.
const { AppError } = require('./errores');

// NFKC: la tilde que un iPhone o una Mac escribe aparte ("e" + "´") se une a su letra, y los números de ancho completo
// ("１２３") pasan a normales. Se quitan los caracteres invisibles que trae un texto copiado de WhatsApp o de un PDF.
// El espacio invisible (\u200B) separa palabras: pasa a ser un espacio normal.
const INVISIBLES = /[\u200C\u200D\u2060\uFEFF\u00AD]/g;
const texto = (v) => (v === undefined || v === null ? '' : String(v)).normalize('NFKC').replace(/\u200B/g, ' ').replace(INVISIBLES, '').trim().replace(/\s+/g, ' ');

const NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]*$/;
const CORREO = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/; // solo letras, números y . _ % + - antes de la @
// Un nombre real tiene alguna vocal y no repite la misma letra 3 veces seguidas ("Bcd", "Aaa", "Ggg" no pasan)
const pareceNombre = (n) => /[aeiouáéíóúü]/i.test(n) && !/(\p{L})\1\1/iu.test(n.replace(/[\s'.\-]/g, ''));

function nombrePersona(v, { campo = 'El nombre', obligatorio = true } = {}) {
  const n = texto(v);
  if (!n) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  if (n.length < 3 || n.length > 150) throw new AppError(`${campo} debe tener entre 3 y 150 caracteres.`);
  if (!NOMBRE.test(n)) throw new AppError(`${campo} solo puede tener letras, espacios, apóstrofo o guion.`);
  if (!pareceNombre(n)) throw new AppError(`${campo} no parece real: escríbelo como figura en el DNI.`);
  return n;
}

// Nombre de una cosa (producto, membresía, clase, rutina, sede, espacio): mínimo 3 caracteres y al menos 2 letras,
// así "1", "x" o "123" no se guardan; números y signos sí pueden ir ("Proteína B12", "Agua 1 L", "Box 2").
function nombreCosa(v, { campo = 'El nombre', obligatorio = true, max = 150 } = {}) {
  const n = texto(v);
  if (!n) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  if (n.length < 3) throw new AppError(`${campo} debe tener al menos 3 caracteres.`);
  if (n.length > max) throw new AppError(`${campo} no puede pasar de ${max} caracteres.`);
  if ((n.match(/\p{L}/gu) || []).length < 2) throw new AppError(`${campo} debe tener al menos 2 letras (no solo números o signos).`);
  return n;
}

function dni(v, { campo = 'El DNI', obligatorio = true } = {}) {
  const d = texto(v).replace(/\s/g, '');
  if (!d) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  if (!/^\d{8}$/.test(d)) throw new AppError(`${campo} debe tener exactamente 8 dígitos.`);
  if (/^(\d)\1{7}$/.test(d)) throw new AppError(`${campo} no es válido.`); // 00000000, 11111111...
  return d;
}

// Celular peruano: 9 dígitos que empiezan en 9 (acepta espacios o prefijo +51)
function celular(v, { campo = 'El celular', obligatorio = false } = {}) {
  let c = texto(v).replace(/[\s-]/g, '');
  if (!c) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  c = c.replace(/^(\+?51)(?=9\d{8}$)/, '');
  if (!/^9\d{8}$/.test(c)) throw new AppError(`${campo} debe tener 9 dígitos y empezar con 9.`);
  return c;
}

function correo(v, { campo = 'El correo', obligatorio = false } = {}) {
  const c = texto(v).toLowerCase();
  if (!c) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  // Dos puntos seguidos o un punto al inicio o junto a la @: ese correo no existe y el código nunca le llegaría
  if (c.length > 150 || !CORREO.test(c) || /\.\.|^\.|\.@|@\./.test(c)) throw new AppError(`${campo} no es válido (ejemplo: nombre@gmail.com).`);
  return c;
}

// Un texto "real" tiene al menos 2 letras y no es un solo carácter repetido: así no pasan ".", "...", "aaa" o "111"
const pareceTexto = (t) => (t.match(/\p{L}/gu) || []).length >= 2 && !/^(.)\1*$/u.test(t.replace(/\s/g, '').toLowerCase());

// real: true -> además debe parecer un texto de verdad (direcciones, motivos, reclamos...). min: largo mínimo.
function textoLibre(v, { campo = 'El texto', obligatorio = false, max = 255, real = false, min = 0 } = {}) {
  const t = texto(v);
  if (!t) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  if (t.length > max) throw new AppError(`${campo} no puede pasar de ${max} caracteres.`);
  if (min && t.length < min) throw new AppError(`${campo} es muy corto: escribe al menos ${min} caracteres.`);
  if (real && !pareceTexto(t)) throw new AppError(`${campo} no parece válido: escríbelo completo, con letras.`);
  return t;
}

// Montos en soles: hasta 2 decimales, sin notación científica ("1e3" valía S/ 1000) ni redondeos silenciosos
// (10.999 se guardaba como 11.00). Acepta número o texto ("49.90"). Devuelve el número o null si es opcional.
function monto(v, { campo = 'El monto', obligatorio = true, min = 0, permiteMin = false, max = 1000000 } = {}) {
  if (v === undefined || v === null || v === '') { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  let n;
  if (typeof v === 'number') {
    // Un número calculado (49.900000000001) se acepta si en realidad tiene 2 decimales
    if (!isFinite(v) || Math.abs(v * 100 - Math.round(v * 100)) > 1e-6) throw new AppError(`${campo} debe tener como máximo 2 decimales (ej. 49.90).`);
    n = Math.round(v * 100) / 100;
  } else {
    // En Perú muchos escriben los decimales con coma ("10,50"): se acepta igual que con punto
    const t = String(v).trim().replace(/^(\d+),(\d{1,2})$/, '$1.$2');
    if (/^-\d/.test(t)) throw new AppError(`${campo} debe ser mayor ${permiteMin ? 'o igual ' : ''}a ${min}.`);
    if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new AppError(`${campo} debe ser un número con hasta 2 decimales (ej. 49.90).`);
    n = Number(t);
  }
  if (permiteMin ? n < min : n <= min) throw new AppError(`${campo} debe ser mayor ${permiteMin ? 'o igual ' : ''}a ${min}.`);
  if (n > max) throw new AppError(`${campo} no puede pasar de ${max}. Revisa el valor.`);
  return n;
}

// Fecha 'AAAA-MM-DD' real y dentro de los límites de su tipo (utils/constantes.js -> RANGOS_FECHA).
// Devuelve el texto listo para guardar, o null si es opcional y vino vacía.
//   fecha(q.desde, { campo: 'La fecha "desde"', tipo: 'filtro' })
function fecha(v, { campo = 'La fecha', obligatorio = true, tipo = 'general' } = {}) {
  const { esFechaReal, rangoFecha } = require('./constantes');
  const t = texto(v);
  if (!t) { if (obligatorio) throw new AppError(`${campo} es obligatoria.`); return null; }
  if (!esFechaReal(t)) throw new AppError(`${campo} no es una fecha válida.`);
  const [min, max] = rangoFecha(tipo);
  const legible = (x) => x.split('-').reverse().join('/');
  if (t < min || t > max) throw new AppError(`${campo} debe estar entre el ${legible(min)} y el ${legible(max)}.`);
  return t;
}

// Números enteros (stock, días, orden): sin decimales, signos ni notación científica
function entero(v, { campo = 'El valor', obligatorio = true, min = 0, max = 1000000, porDefecto = null } = {}) {
  if (v === undefined || v === null || v === '') {
    if (porDefecto !== null) return porDefecto;
    if (obligatorio) throw new AppError(`${campo} es obligatorio.`);
    return null;
  }
  const t = String(v).trim();
  if (!/^-?\d+$/.test(t)) throw new AppError(`${campo} debe ser un número entero (sin decimales).`);
  const n = Number(t);
  if (n < min || n > max) throw new AppError(`${campo} debe estar entre ${min} y ${max}.`);
  return n;
}

// Separa un nombre completo escrito en un solo campo: en el Perú se usan dos apellidos, así que las dos últimas
// palabras son los apellidos ("María José Quispe Huamán" -> "María José" / "Quispe Huamán"); con dos palabras, una y
// una. Los apellidos compuestos llevan sus partículas ("Ventura de la Cruz", "del Águila", "San Martín").
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'santa', 'mc', 'van', 'von', 'da', 'do', 'dos']);
function dividirNombre(completo) {
  const p = String(completo || '').trim().split(/\s+/).filter(Boolean);
  if (p.length <= 1) return { nombres: p[0] || '', apellidos: '' };
  if (p.length === 2) return { nombres: p[0], apellidos: p[1] };
  let i = p.length;
  for (let apellido = 0; apellido < 2 && i > 1; apellido++) {
    i--;
    while (i > 1 && PARTICULAS.has(p[i - 1].toLowerCase())) i--;
  }
  return { nombres: p.slice(0, i).join(' '), apellidos: p.slice(i).join(' ') };
}

// Nombres y apellidos (dos campos). También acepta el nombre completo en un solo campo (formularios antiguos).
function nombresApellidos(data) {
  if (data.nombres !== undefined || data.apellidos !== undefined) {
    const nombres = parteNombre(data.nombres, 'Los nombres');
    const apellidos = parteNombre(data.apellidos, 'Los apellidos');
    return { nombres, apellidos, nombre: nombrePersona(`${nombres} ${apellidos}`) };
  }
  const nombre = nombrePersona(data.nombre);
  return { ...dividirNombre(nombre), nombre };
}
function parteNombre(v, campo) {
  const n = texto(v);
  if (!n) throw new AppError(`${campo} son obligatorios.`);
  // Desde 2 letras: hay apellidos reales cortos (Li, Wu, Ho)
  if (n.length < 2 || n.length > 75) throw new AppError(`${campo} deben tener entre 2 y 75 letras.`);
  if (!NOMBRE.test(n)) throw new AppError(`${campo} solo pueden tener letras, espacios, apóstrofo o guion.`);
  if (!pareceNombre(n)) throw new AppError(`${campo} no parecen reales: escríbelos como figuran en el DNI.`);
  return n;
}

// Datos de una clienta (alta, edición e inscripción). Devuelve solo los campos validados.
function datosClienta(data, { documentoObligatorio = true } = {}) {
  return {
    documento: dni(data.documento, { campo: 'El DNI', obligatorio: documentoObligatorio }),
    ...nombresApellidos(data),
    telefono: celular(data.telefono, { campo: 'El teléfono' }),
    correo: correo(data.correo),
    direccion: textoLibre(data.direccion, { campo: 'La dirección', max: 255 })
  };
}

// Placa de un vehículo del Perú, guardada con guion. Moto: 4 números y 2 letras o números (1234-AB, 4567-8C).
// Auto: letra + 2 letras o números + 3 números (ABC-123, A1B-234). Antiguas de los dos: 2 letras y 4 números (AB-1234).
function placa(v, vehiculo) {
  const p = String(v || '').toUpperCase().replace(/[\s-]/g, '');
  if (/^[A-Z]{2}\d{4}$/.test(p)) return `${p.slice(0, 2)}-${p.slice(2)}`;
  if (vehiculo === 'Moto') {
    if (/^\d{4}[A-Z0-9]{2}$/.test(p) && /[A-Z]/.test(p.slice(4))) return `${p.slice(0, 4)}-${p.slice(4)}`;
    throw new AppError('La placa de una moto tiene 4 números y 2 letras o números (por ejemplo, 1234-AB).');
  }
  if (/^[A-Z][A-Z0-9]{2}\d{3}$/.test(p)) return `${p.slice(0, 3)}-${p.slice(3)}`;
  throw new AppError('La placa de un auto tiene 3 letras o números y 3 números (por ejemplo, ABC-123).');
}

// N.º de licencia de conducir del Perú: una letra seguida del DNI de su dueño (Q12345678)
function licencia(v, dniDueno) {
  const l = String(v || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]\d{8}$/.test(l)) throw new AppError('El número de licencia es una letra seguida de tu DNI (por ejemplo, Q12345678).');
  if (dniDueno && l.slice(1) !== String(dniDueno)) throw new AppError('El número de licencia debe llevar tu DNI después de la letra.');
  return l;
}

// Contraseña (personal y Mi cuenta): al menos 8 caracteres, con letras y números
function contrasena(v) {
  const p = String(v || '');
  if (p.length < 8 || p.length > 72 || !/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) {
    throw new AppError('La contraseña debe tener al menos 8 caracteres, con letras y números.');
  }
  return p;
}

module.exports = { contrasena, texto, nombrePersona, nombreCosa, nombresApellidos, dividirNombre, dni, celular, correo, textoLibre, monto, entero, fecha, datosClienta, placa, licencia };
