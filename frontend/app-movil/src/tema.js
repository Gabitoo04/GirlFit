// Colores y medidas de GIRL FIT (paleta del logo y de la página web), para usarlos en todas las pantallas.
// Rediseño de Claude Design (noviembre 2026): tarjetas sin borde, radios grandes y la letra Nunito.
export const colores = {
  fondo: '#FDF0F5',
  tarjeta: '#FFFFFF',
  borde: '#F1E3EA',
  separador: '#F7EDF1',
  rosa: '#AD5577',
  rosaOscuro: '#8A2F57',
  rosaProfundo: '#650C35',
  rosaLogo: '#FF9EC4',
  rosaSuave: '#F7E1EA',
  amarillo: '#FFD52E',
  crema: '#E8E2D3',
  texto: '#2E2E2E',
  gris: '#6C757D',
  inactivo: '#C9B3BD',
  verde: '#1E7A46',
  verdeSuave: '#E9F7EF',
  ambar: '#9A6B00',
  ambarSuave: '#FFF4D6',
  rojo: '#A12A2A',
  rojoSuave: '#FDECEC',
  skeleton: '#F7E1EA',
  skeletonBrillo: '#FCF1F5'
};

export const radio = 22; // tarjetas

// ---------- Paletas (Mi perfil) ----------
// Cada clienta elige cómo se ve SU app. Solo cambian los tonos de la marca (botones, fondos, bordes); los colores
// con significado (verde = al día, ámbar = por vencer, rojo = vencida) y el texto se quedan igual, para que todo se
// siga leyendo bien. "rosa" es la de siempre (la del logo).
export const PALETAS = {
  rosa: { nombre: 'Rosa GIRL FIT', fondo: '#FDF0F5', borde: '#F1E3EA', separador: '#F7EDF1', rosa: '#AD5577', rosaOscuro: '#8A2F57', rosaProfundo: '#650C35', rosaLogo: '#FF9EC4', rosaSuave: '#F7E1EA', skeleton: '#F7E1EA', skeletonBrillo: '#FCF1F5' },
  lila: { nombre: 'Lila', fondo: '#F5F1FC', borde: '#E7E0F4', separador: '#EFEAF8', rosa: '#7B5BB6', rosaOscuro: '#5E3F9A', rosaProfundo: '#3E2470', rosaLogo: '#C3A8F0', rosaSuave: '#E9E1F7', skeleton: '#E9E1F7', skeletonBrillo: '#F4F0FB' },
  coral: { nombre: 'Coral', fondo: '#FFF3EF', borde: '#F6E2DA', separador: '#FAEBE5', rosa: '#C95B45', rosaOscuro: '#A4402D', rosaProfundo: '#6E2618', rosaLogo: '#FFA48F', rosaSuave: '#FBE2DA', skeleton: '#FBE2DA', skeletonBrillo: '#FDF1EC' },
  menta: { nombre: 'Menta', fondo: '#EFF8F4', borde: '#DCEEE5', separador: '#E7F3ED', rosa: '#2F8C6A', rosaOscuro: '#226E52', rosaProfundo: '#144834', rosaLogo: '#8FD9BB', rosaSuave: '#DAF0E6', skeleton: '#DAF0E6', skeletonBrillo: '#EDF7F2' },
  cielo: { nombre: 'Cielo', fondo: '#EFF5FC', borde: '#DCE7F4', separador: '#E7EFF8', rosa: '#3D72B8', rosaOscuro: '#2B5893', rosaProfundo: '#183764', rosaLogo: '#9CC3F2', rosaSuave: '#DDE9F8', skeleton: '#DDE9F8', skeletonBrillo: '#EEF4FB' },
  durazno: { nombre: 'Durazno', fondo: '#FFF6EE', borde: '#F5E6D6', separador: '#FAEEE2', rosa: '#C27434', rosaOscuro: '#9C5A22', rosaProfundo: '#663611', rosaLogo: '#FFC28F', rosaSuave: '#FAE8D6', skeleton: '#FAE8D6', skeletonBrillo: '#FDF3EA' }
};
export const ORDEN_PALETAS = ['rosa', 'lila', 'coral', 'menta', 'cielo', 'durazno'];

// Cada pantalla arma sus estilos con los colores del momento y se anota aquí para rearmarlos si cambia la paleta
// (App.js vuelve a dibujar todo después). Así no hace falta cerrar la app.
const rearmadores = [];
export function alCambiarPaleta(rearmar) { rearmadores.push(rearmar); }

let paletaActual = 'rosa';
export const paletaElegida = () => paletaActual;
export function aplicarPaleta(id) {
  const p = PALETAS[id] ? id : 'rosa';
  const { nombre, ...tonos } = PALETAS[p];
  Object.assign(colores, tonos);
  paletaActual = p;
  rearmadores.forEach(r => r());
  return p;
}

// Nunito en cada peso (expo-font la carga al abrir la app; ver App.js). Android no elige el peso de una fuente
// propia con fontWeight: cada peso es una familia distinta. El componente Text de componentes.js hace el cambio.
export const FUENTES = {
  400: 'Nunito_400Regular',
  500: 'Nunito_600SemiBold',
  600: 'Nunito_600SemiBold',
  700: 'Nunito_700Bold',
  800: 'Nunito_800ExtraBold',
  900: 'Nunito_900Black'
};
export const fuente = (peso) => FUENTES[String(peso || '400').replace('bold', '700').replace('normal', '400')] || FUENTES[400];
