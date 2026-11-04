// Menú del panel (grupos, íconos y textos) y registro de los módulos en React (cada uno se carga solo al abrirlo).
// Si se agrega un módulo, también va en backend/src/config/pantallasPanel.js (una prueba lo revisa).
import { lazy } from 'react';

export const GRUPOS = [
  [null, null, [['dashboard', 'fa-tachometer-alt', 'Dashboard']]],
  ['Clientas', 'fa-users', [
    ['inscripcion', 'fa-file-signature', 'Inscripción'], ['clientes', 'fa-user-friends', 'Clientes'],
    ['membresias', 'fa-id-card', 'Membresías'], ['asistencia_live', 'fa-camera', 'Asistencia Facial'],
    ['asistencias', 'fa-clipboard-check', 'Asistencias'], ['rutinas', 'fa-dumbbell', 'Rutinas'],
    ['clases', 'fa-calendar-alt', 'Clases']]],
  ['Ventas y Caja', 'fa-cash-register', [
    ['pagos', 'fa-money-bill-wave', 'Pagos'], ['productos', 'fa-box', 'Productos'],
    ['historial_ventas', 'fa-receipt', 'Historial Ventas'], ['delivery', 'fa-truck', 'Delivery'], ['caja', 'fa-cash-register', 'Cierre de Caja']]],
  ['Página Web', 'fa-globe', [
    ['carrusel', 'fa-photo-film', 'Carrusel del inicio'],
    ['gestion_tienda', 'fa-store', 'Gestión de Tienda'], ['sedes', 'fa-map-marker-alt', 'Sedes'],
    ['entrenadoras', 'fa-user-tie', 'Entrenadoras'], ['espacios', 'fa-images', 'Espacios']]],
  ['Control', 'fa-chart-pie', [['reportes', 'fa-chart-line', 'Reportes'], ['auditoria', 'fa-shield-alt', 'Auditoría'], ['reclamaciones', 'fa-book', 'Libro de Reclamaciones']]],
  ['Sistema', 'fa-cogs', [['usuarios', 'fa-users', 'Usuarios'], ['perfiles', 'fa-id-badge', 'Perfiles'], ['configuracion', 'fa-cog', 'Configuración']]]
];

// pantalla -> { icono, texto, grupo }
export const MODULOS = Object.fromEntries(GRUPOS.flatMap(([grupo, , todos]) =>
  todos.map(([ruta, icono, texto]) => [ruta, { icono, texto, grupo }])));

// Módulos del panel (se cargan solo al abrirlos)
export const REACT = {
  sedes: lazy(() => import('../modulos/Sedes.jsx')),
  asistencia_live: lazy(() => import('../modulos/AsistenciaFacial.jsx')),
  usuarios: lazy(() => import('../modulos/Usuarios.jsx')),
  perfiles: lazy(() => import('../modulos/Perfiles.jsx')),
  configuracion: lazy(() => import('../modulos/Configuracion.jsx')),
  dashboard: lazy(() => import('../modulos/Dashboard.jsx')),
  clases: lazy(() => import('../modulos/Clases.jsx')),
  reclamaciones: lazy(() => import('../modulos/Reclamaciones.jsx')),
  caja: lazy(() => import('../modulos/Caja.jsx')),
  entrenadoras: lazy(() => import('../modulos/Entrenadoras.jsx')),
  espacios: lazy(() => import('../modulos/Espacios.jsx')),
  carrusel: lazy(() => import('../modulos/Carrusel.jsx')),
  auditoria: lazy(() => import('../modulos/Auditoria.jsx')),
  historial_ventas: lazy(() => import('../modulos/HistorialVentas.jsx')),
  delivery: lazy(() => import('../modulos/Delivery.jsx')),
  reportes: lazy(() => import('../modulos/Reportes.jsx')),
  gestion_tienda: lazy(() => import('../modulos/GestionTienda.jsx')),
  productos: lazy(() => import('../modulos/Productos.jsx')),
  asistencias: lazy(() => import('../modulos/Asistencias.jsx')),
  rutinas: lazy(() => import('../modulos/Rutinas.jsx')),
  membresias: lazy(() => import('../modulos/Membresias.jsx')),
  pagos: lazy(() => import('../modulos/Pagos.jsx')),
  clientes: lazy(() => import('../modulos/Clientes.jsx')),
  inscripcion: lazy(() => import('../modulos/Inscripcion.jsx'))
};


// "/clientes", "clientes.html", "/views/clientes?x=1" o una URL completa -> "clientes" (o null si no es un módulo)
export function pantallaDe(ruta) {
  try {
    const u = new URL(ruta, window.location.origin);
    if (u.origin !== window.location.origin) return null;
    const p = u.pathname.toLowerCase().replace(/\/+$/, '').split('/').pop().replace(/\.html$/, '');
    return MODULOS[p] ? p : null;
  } catch (e) { return null; }
}
