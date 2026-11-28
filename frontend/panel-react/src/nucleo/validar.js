// Reglas de los campos: las MISMAS que el servidor (backend/src/utils/validar.js), que vuelve a validar siempre.
export const REGLAS = {
  dni: { filtro: /\D/g, max: 8, ok: (v) => /^\d{8}$/.test(v) && !/^(\d)\1{7}$/.test(v), msg: 'El DNI debe tener 8 dígitos y ser real.' },
  celular: { filtro: /\D/g, max: 9, ok: (v) => /^9\d{8}$/.test(v), msg: 'El celular debe tener 9 dígitos y empezar con 9.' },
  correo: { max: 150, ok: (v) => /^(?!\.)(?!.*\.\.)(?!.*\.@)(?!.*@\.)[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v), msg: 'Correo no válido (ejemplo: nombre@gmail.com).' },
  nombre: { filtro: /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]/g, max: 150, ok: (v) => v.trim().length >= 3 && /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(v), msg: 'Escribe el nombre completo (solo letras).' },
  // Nombre de una cosa (producto, membresía, clase, rutina, sede, espacio): 3 caracteres y 2 letras como mínimo
  nombreCosa: { max: 150, ok: (v) => v.trim().length >= 3 && (v.match(/\p{L}/gu) || []).length >= 2, msg: 'Debe tener al menos 3 caracteres y 2 letras (no solo números).' },
  parteNombre: { filtro: /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]/g, max: 75, ok: (v) => v.trim().length >= 2 && /[aeiouáéíóúü]/i.test(v) && !/(\p{L})\1\1/iu.test(v.replace(/[\s'.\-]/g, '')), msg: 'Como figura en el DNI (mínimo 2 letras).' },
  // Placas del Perú (moto 1234-AB, auto ABC-123, antiguas AB-1234) y licencia = letra + DNI (servidor: placa y licencia)
  placaMoto: { filtro: /[^A-Za-z0-9-]/g, max: 8, ok: (v) => { const p = v.toUpperCase().replace(/-/g, ''); return /^[A-Z]{2}\d{4}$/.test(p) || (/^\d{4}[A-Z0-9]{2}$/.test(p) && /[A-Z]/.test(p.slice(4))); }, msg: 'Placa de moto: 4 números y 2 letras o números (ej. 1234-AB).' },
  placaAuto: { filtro: /[^A-Za-z0-9-]/g, max: 8, ok: (v) => { const p = v.toUpperCase().replace(/-/g, ''); return /^[A-Z]{2}\d{4}$/.test(p) || /^[A-Z][A-Z0-9]{2}\d{3}$/.test(p); }, msg: 'Placa de auto: 3 letras o números y 3 números (ej. ABC-123).' },
  licencia: { filtro: /[^A-Za-z0-9]/g, max: 9, ok: (v) => /^[A-Z]\d{8}$/i.test(v), msg: 'Una letra seguida del DNI (ej. Q12345678).' }
};

// Caracteres permitidos al escribir (data-solo del panel antiguo)
export const SOLO = {
  digitos: (v) => v.replace(/\D/g, ''),
  documento: (v) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
  telefono: (v) => v.replace(/[^\d+\s-]/g, ''),
  // La coma cuenta como punto decimal ("10,50"): antes se borraba y quedaba 1050
  decimal: (v) => { const [e, ...d] = v.replace(/,/g, '.').replace(/[^\d.]/g, '').split('.'); return d.length ? `${e}.${d.join('').slice(0, 2)}` : e; }
};

// Mensaje de error de un valor según su regla ('' si está bien). Vacío y no obligatorio = bien.
export function errorDe(regla, valor, obligatorio) {
  const r = REGLAS[regla];
  const v = String(valor || '').trim();
  if (!v) return obligatorio ? 'Este campo es obligatorio.' : '';
  return r && !r.ok(v) ? r.msg : '';
}

// Número escrito en un campo: solo los decimales y el signo que el campo permite (12.345 -> 12.34, sin redondear)
export function limpiarNumero(texto, { decimales = 0, negativos = false } = {}) {
  // La coma cuenta como punto decimal ("10,50" no se convierte en 1050)
  let v = String(texto).replace(decimales ? /,/g : /(?!)/g, '.').replace(negativos ? /[^\d.-]/g : /[^\d.]/g, '');
  if (negativos) v = (v.startsWith('-') ? '-' : '') + v.replace(/-/g, '');
  const [entero, ...resto] = v.split('.');
  if (!decimales) return entero;
  return resto.length ? `${entero}.${resto.join('').slice(0, decimales)}` : entero;
}
