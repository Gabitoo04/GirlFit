// Utilidades que usaban varios módulos del panel antiguo (frontend/panel/js/common.js), con el mismo resultado.

// Fecha local como "AAAA-MM-DD" (la de hoy si no se pasa ninguna)
export const hoyTexto = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Edad cumplida a partir de "AAAA-MM-DD" (null si la fecha no es válida)
export function edadDesde(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return null;
  const [a, m, d] = fecha.split('-').map(Number);
  const h = new Date();
  return h.getFullYear() - a - ((h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) ? 1 : 0);
}

// Nombre completo -> { nombres, apellidos } (las dos últimas palabras son apellidos, con sus partículas)
const PARTICULAS_APELLIDO = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'santa', 'mc', 'van', 'von', 'da', 'do', 'dos']);
export function dividirNombre(completo) {
  const p = String(completo || '').trim().split(/\s+/).filter(Boolean);
  if (p.length <= 1) return { nombres: p[0] || '', apellidos: '' };
  if (p.length === 2) return { nombres: p[0], apellidos: p[1] };
  let i = p.length;
  for (let apellido = 0; apellido < 2 && i > 1; apellido++) {
    i--;
    while (i > 1 && PARTICULAS_APELLIDO.has(p[i - 1].toLowerCase())) i--;
  }
  return { nombres: p.slice(0, i).join(' '), apellidos: p.slice(i).join(' ') };
}
export const unirNombre = (nombres, apellidos) => [String(nombres || '').trim(), String(apellidos || '').trim()].filter(Boolean).join(' ');

// Achica una foto en el navegador antes de subirla y la devuelve como data URL.
//   lado: medida máxima del lado mayor · maxMB: peso máximo del archivo original
//   tipos: formatos aceptados · transparencia: PNG/WEBP conservan el fondo transparente
export function reducirFoto(archivo, { lado = 1200, maxMB = 15, calidad = 0.82, tipos = /^image\//, transparencia = false } = {}) {
  return new Promise((ok, falla) => {
    if (!tipos.test(archivo.type)) return falla(new Error(`"${archivo.name}" no es una imagen válida.`));
    if (archivo.size > maxMB * 1024 * 1024) return falla(new Error(`"${archivo.name}" es muy pesada (máx. ${maxMB} MB).`));
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      if (!(transparencia && /^image\/(png|webp)$/.test(archivo.type))) return ok(c.toDataURL('image/jpeg', calidad));
      const webp = c.toDataURL('image/webp', 0.9);
      return ok(webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png'));
    };
    img.onerror = () => falla(new Error(`No se pudo abrir "${archivo.name}" (si es una foto HEIC del iPhone, compártela como JPG).`));
    img.src = URL.createObjectURL(archivo);
  });
}

// Cargo del personal según su género (pedido del usuario: hay entrenadores y un recepcionista hombres). Los perfiles se
// llaman como siempre ("Entrenadora"); solo cambia cómo se muestra.
const MASCULINO = { Entrenadora: 'Entrenador', Administradora: 'Administrador', Cajera: 'Cajero' };
export const cargo = (perfil, genero) => (genero === 'Masculino' && MASCULINO[perfil]) || perfil || '';
