// Menú del panel (grupos, íconos y textos) y registro de los módulos en React (cada uno se carga solo al abrirlo).
// Si se agrega un módulo, también va en backend/src/config/pantallasPanel.js (una prueba lo revisa).
import { createElement, lazy } from 'react';

// Grupos según el trabajo de cada quien (prototipo de Claude Design): Recepción (lo del mostrador), Ventas (cobros y
// tienda), Clientas (lo que se arma para ellas), Página Web y Administración. Mismos módulos y permisos de siempre.
export const GRUPOS = [
  [null, null, [['dashboard', 'fa-tachometer-alt', 'Dashboard']]],
  ['Recepción', 'fa-concierge-bell', [
    ['inscripcion', 'fa-file-signature', 'Inscripción'], ['clientes', 'fa-user-friends', 'Clientes'],
    ['asistencia_live', 'fa-camera', 'Asistencia Facial'], ['asistencias', 'fa-clipboard-check', 'Asistencias']]],
  ['Ventas', 'fa-cash-register', [
    ['pagos', 'fa-money-bill-wave', 'Pagos'], ['historial_ventas', 'fa-receipt', 'Historial Ventas'], ['productos', 'fa-box', 'Productos'],
    ['tienda_online', 'fa-globe-americas', 'Tienda online'],
    ['delivery', 'fa-truck', 'Delivery'], ['caja', 'fa-cash-register', 'Cierre de Caja']]],
  ['Clientas', 'fa-users', [
    ['membresias', 'fa-id-card', 'Membresías'], ['clases', 'fa-calendar-alt', 'Clases'], ['rutinas', 'fa-dumbbell', 'Rutinas'],
    ['comunidad', 'fa-heart', 'Comunidad']]],
  ['Página Web', 'fa-globe', [
    ['carrusel', 'fa-photo-film', 'Carrusel del inicio'],
    ['gestion_tienda', 'fa-store', 'Gestión de Tienda'], ['sedes', 'fa-map-marker-alt', 'Sedes'],
    ['entrenadoras', 'fa-user-tie', 'Equipo de entrenamiento'], ['espacios', 'fa-images', 'Espacios']]],
  ['Administración', 'fa-user-shield', [
    ['reportes', 'fa-chart-line', 'Reportes'], ['auditoria', 'fa-shield-alt', 'Auditoría'], ['reclamaciones', 'fa-book', 'Libro de Reclamaciones'],
    ['usuarios', 'fa-users', 'Usuarios'], ['perfiles', 'fa-id-badge', 'Perfiles'], ['configuracion', 'fa-cog', 'Configuración']]]
];

// pantalla -> { icono, texto, grupo }
export const MODULOS = Object.fromEntries(GRUPOS.flatMap(([grupo, , todos]) =>
  todos.map(([ruta, icono, texto]) => [ruta, { icono, texto, grupo }])));

// Módulos que se ven juntos, como en el prototipo: una sola entrada en el menú y pestañas arriba para pasar de uno a
// otro. Por dentro siguen siendo pantallas aparte: cada pestaña conserva su permiso (perfil_opciones), su ruta y su
// nombre (Ctrl+K los sigue encontrando). [pantalla, texto de la pestaña]
// sinPestanas: el módulo ya trae su propio selector (Asistencias: Cámara | Manual), solo se juntan en el menú.
export const SECCIONES = [
  { texto: 'Asistencias', icono: 'fa-clipboard-check', sinPestanas: true, pestanas: [['asistencia_live', 'Cámara'], ['asistencias', 'Manual']] },
  { texto: 'Ventas', icono: 'fa-money-bill-wave', pestanas: [['pagos', 'Cobros'], ['historial_ventas', 'Historial de ventas']] },
  { texto: 'Página web', icono: 'fa-globe', pestanas: [['carrusel', 'Carrusel'], ['espacios', 'Espacios'], ['sedes', 'Sedes'],
    ['entrenadoras', 'Equipo'], ['gestion_tienda', 'Inicio y contacto']] },
  { texto: 'Personal y permisos', icono: 'fa-user-shield', pestanas: [['usuarios', 'Personal'], ['perfiles', 'Perfiles']] },
  { texto: 'Auditoría y reclamos', icono: 'fa-shield-alt', pestanas: [['auditoria', 'Auditoría'], ['reclamaciones', 'Libro de Reclamaciones']] }
];
export const seccionDe = (pantalla) => SECCIONES.find(s => s.pestanas.some(([p]) => p === pantalla)) || null;

// Módulo que se descarga aparte. Si ya se descargó (precargarModulos), se dibuja directo: con React.lazy,
// React 19 espera como mínimo 300 ms antes de mostrar un módulo recién cargado, y eso se notaba al cambiar.
function cargable(importar) {
  let Listo = null;
  let pedido = null;
  const cargar = () => (pedido = pedido || importar().then(m => { Listo = m.default; return m; }));
  const Perezoso = lazy(cargar);
  const Modulo = (props) => createElement(Listo || Perezoso, props);
  Modulo.precargar = () => cargar().catch(() => { pedido = null; }); // sin red: se reintenta al abrirlo
  return Modulo;
}

// Módulos del panel
export const REACT = {
  sedes: cargable(() => import('../modulos/Sedes.jsx')),
  asistencia_live: cargable(() => import('../modulos/AsistenciaFacial.jsx')),
  usuarios: cargable(() => import('../modulos/Usuarios.jsx')),
  perfiles: cargable(() => import('../modulos/Perfiles.jsx')),
  configuracion: cargable(() => import('../modulos/Configuracion.jsx')),
  dashboard: cargable(() => import('../modulos/Dashboard.jsx')),
  clases: cargable(() => import('../modulos/Clases.jsx')),
  reclamaciones: cargable(() => import('../modulos/Reclamaciones.jsx')),
  caja: cargable(() => import('../modulos/Caja.jsx')),
  entrenadoras: cargable(() => import('../modulos/Entrenadoras.jsx')),
  espacios: cargable(() => import('../modulos/Espacios.jsx')),
  carrusel: cargable(() => import('../modulos/Carrusel.jsx')),
  auditoria: cargable(() => import('../modulos/Auditoria.jsx')),
  historial_ventas: cargable(() => import('../modulos/HistorialVentas.jsx')),
  delivery: cargable(() => import('../modulos/Delivery.jsx')),
  tienda_online: cargable(() => import('../modulos/TiendaOnline.jsx')),
  comunidad: cargable(() => import('../modulos/Comunidad.jsx')),
  reportes: cargable(() => import('../modulos/Reportes.jsx')),
  gestion_tienda: cargable(() => import('../modulos/GestionTienda.jsx')),
  productos: cargable(() => import('../modulos/Productos.jsx')),
  asistencias: cargable(() => import('../modulos/Asistencias.jsx')),
  rutinas: cargable(() => import('../modulos/Rutinas.jsx')),
  membresias: cargable(() => import('../modulos/Membresias.jsx')),
  pagos: cargable(() => import('../modulos/Pagos.jsx')),
  clientes: cargable(() => import('../modulos/Clientes.jsx')),
  inscripcion: cargable(() => import('../modulos/Inscripcion.jsx'))
};

// Tras abrir el panel se descargan todos los módulos en segundo plano (quedan en la caché del navegador), así
// cambiar de módulo es inmediato también la primera vez.
export function precargarModulos() {
  const todos = Object.values(REACT);
  const siguiente = () => { const m = todos.shift(); if (m) m.precargar().finally(siguiente); };
  siguiente();
  siguiente(); // de a dos, para no competir con los datos del módulo abierto
}


// "/clientes", "clientes.html", "/views/clientes?x=1" o una URL completa -> "clientes" (o null si no es un módulo)
export function pantallaDe(ruta) {
  try {
    const u = new URL(ruta, window.location.origin);
    if (u.origin !== window.location.origin) return null;
    const p = u.pathname.toLowerCase().replace(/\/+$/, '').split('/').pop().replace(/\.html$/, '');
    return MODULOS[p] ? p : null;
  } catch (e) { return null; }
}
