// Pantallas (módulos) del panel del personal: son las del menú de frontend/panel-react/src/nucleo/modulos.js (GRUPOS).
// El servidor las usa para la URL fija y para revisar el permiso antes de entregar el panel.
// Una prueba (test/pantallasPanel.test.js) avisa si esta lista y el menú dejan de coincidir.
module.exports = Object.freeze([
  'dashboard',
  'inscripcion', 'clientes', 'membresias', 'asistencia_live', 'asistencias', 'rutinas', 'clases', 'comunidad',
  'pagos', 'productos', 'historial_ventas', 'tienda_online', 'delivery', 'caja',
  'carrusel', 'gestion_tienda', 'sedes', 'entrenadoras', 'espacios',
  'reportes', 'auditoria', 'reclamaciones',
  'usuarios', 'perfiles', 'configuracion'
]);
