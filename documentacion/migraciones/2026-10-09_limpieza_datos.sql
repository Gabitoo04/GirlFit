-- =============================================
-- GIRL FIT - Limpieza de datos de prueba (09/10/2026, pedida por el usuario)
-- =============================================
-- Se conserva: productos (con imágenes), el usuario roquegabriel922@gmail.com, la configuración
-- (perfiles, opciones, permisos, planes) y todo lo registrado el 08/10 y 09/10 (con sus clientas).
-- Se borra todo lo anterior, los demás usuarios, las rutinas y los códigos de recuperación.
-- Respaldo previo: backups/girlfit_db_antes_limpieza_datos_20261009.sql
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;
SET @corte = '2026-10-08';

START TRANSACTION;

DELETE FROM ventas WHERE fecha_venta < @corte;                 -- el detalle se borra en cascada
DELETE FROM pagos WHERE fecha_pago < @corte;
DELETE FROM avisos_vencimiento;
DELETE FROM congelamientos WHERE membresia_id NOT IN (SELECT membresia_id FROM pagos WHERE membresia_id IS NOT NULL);
DELETE FROM asistencias WHERE fecha_hora < @corte;
DELETE FROM clientes_membresias WHERE id NOT IN (SELECT membresia_id FROM pagos WHERE membresia_id IS NOT NULL);
DELETE FROM clientes WHERE id NOT IN (
  SELECT cliente_id FROM pagos UNION SELECT cliente_id FROM asistencias
  UNION SELECT cliente_id FROM ventas UNION SELECT cliente_id FROM clientes_membresias
);                                                              -- patrones faciales y huellas en cascada
DELETE FROM bitacora WHERE fecha < @corte;
DELETE FROM codigos_recuperacion;
DELETE FROM usuarios WHERE correo <> 'roquegabriel922@gmail.com';
DELETE FROM rutinas;

COMMIT;

SELECT 'clientes' tabla, COUNT(*) filas FROM clientes
UNION ALL SELECT 'clientes_membresias', COUNT(*) FROM clientes_membresias
UNION ALL SELECT 'pagos', COUNT(*) FROM pagos
UNION ALL SELECT 'ventas', COUNT(*) FROM ventas
UNION ALL SELECT 'asistencias', COUNT(*) FROM asistencias
UNION ALL SELECT 'patrones_faciales', COUNT(*) FROM patrones_faciales
UNION ALL SELECT 'bitacora', COUNT(*) FROM bitacora
UNION ALL SELECT 'usuarios', COUNT(*) FROM usuarios
UNION ALL SELECT 'productos', COUNT(*) FROM productos
UNION ALL SELECT 'rutinas', COUNT(*) FROM rutinas
UNION ALL SELECT 'membresias (planes)', COUNT(*) FROM membresias;
