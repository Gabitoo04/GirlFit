-- =============================================
-- GIRL FIT - Limpieza aprobada el 09/10/2026
-- =============================================
USE girlfit_db;

-- 1. log_ingresos: ningún código la leía; la bitácora ya registra cada LOGIN (con IP)
DROP TABLE IF EXISTS log_ingresos;

-- 2. 2FA con app autenticadora: eliminado del sistema (el login nunca lo activaba)
ALTER TABLE usuarios DROP COLUMN two_factor_secret, DROP COLUMN two_factor_enabled;

-- 3. Códigos de recuperación usados o vencidos hace más de 7 días
--    (a partir de ahora lo hace la tarea periódica del servidor)
DELETE FROM codigos_recuperacion WHERE (usado = 1 OR expira_en < NOW()) AND creado_en < NOW() - INTERVAL 7 DAY;
