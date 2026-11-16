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
