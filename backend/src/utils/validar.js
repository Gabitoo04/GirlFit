// =============================================
// GIRL FIT - Validación de datos de personas (clientas, usuarios, apoderados)
// =============================================
// Cada función limpia el valor (espacios de más) y lo devuelve listo para guardar, o lanza AppError
// con un mensaje claro. Vacío opcional -> null (no choca con los índices UNIQUE).
// Las mismas reglas están en el navegador (frontend/js/common.js, Validar) para avisar al escribir.
const { AppError } = require('./errores');

const texto = (v) => (v === undefined || v === null ? '' : String(v)).trim().replace(/\s+/g, ' ');

const NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]*$/;
const CORREO = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

function nombrePersona(v, { campo = 'El nombre', obligatorio = true } = {}) {
  const n = texto(v);
  if (!n) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  if (n.length < 3 || n.length > 150) throw new AppError(`${campo} debe tener entre 3 y 150 caracteres.`);
  if (!NOMBRE.test(n)) throw new AppError(`${campo} solo puede tener letras, espacios, apóstrofo o guion.`);
  return n;
}

function dni(v, { campo = 'El DNI', obligatorio = true } = {}) {
  const d = texto(v).replace(/\s/g, '');
  if (!d) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  if (!/^\d{8}$/.test(d)) throw new AppError(`${campo} debe tener exactamente 8 dígitos.`);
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
  if (c.length > 150 || !CORREO.test(c)) throw new AppError(`${campo} no es válido (ejemplo: nombre@gmail.com).`);
  return c;
}

function textoLibre(v, { campo = 'El texto', obligatorio = false, max = 255 } = {}) {
  const t = texto(v);
  if (!t) { if (obligatorio) throw new AppError(`${campo} es obligatorio.`); return null; }
  if (t.length > max) throw new AppError(`${campo} no puede pasar de ${max} caracteres.`);
  return t;
}

// Datos de una clienta (alta, edición e inscripción). Devuelve solo los campos validados.
function datosClienta(data, { documentoObligatorio = true } = {}) {
  return {
    documento: dni(data.documento, { campo: 'El DNI', obligatorio: documentoObligatorio }),
    nombre: nombrePersona(data.nombre),
    telefono: celular(data.telefono, { campo: 'El teléfono' }),
    correo: correo(data.correo),
    direccion: textoLibre(data.direccion, { campo: 'La dirección', max: 255 })
  };
}

module.exports = { texto, nombrePersona, dni, celular, correo, textoLibre, datosClienta };
