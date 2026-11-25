-- Módulo "Tienda online" (pedido del docente): una parte del panel solo para la página web y la app, con sus pedidos
-- por recoger, los de delivery y todos los pedidos online del período. Lo ven los perfiles que ya veían Historial de
-- ventas (10) o Delivery (24).
INSERT INTO opciones (id, nombre, ruta, icono, estado) VALUES (25, 'Tienda online', 'tienda_online', 'fas fa-globe-americas', 'Activo');
INSERT INTO perfil_opciones (perfil_id, opcion_id)
  SELECT DISTINCT perfil_id, 25 FROM perfil_opciones WHERE opcion_id IN (10, 24);
