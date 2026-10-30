-- =============================================
-- GIRL FIT - Cerrar las sesiones de "Mi cuenta" al dar de baja o reactivar a una clienta (29/10/2026)
-- =============================================
-- Toda sesión de Mi cuenta (web o app) abierta antes de esta fecha deja de valer: al eliminarla, su celular sale
-- de inmediato, y al reactivarla tiene que volver a ingresar con su DNI y contraseña.
ALTER TABLE clientes ADD COLUMN sesion_desde DATETIME(3) NULL DEFAULT NULL AFTER fecha_registro;
