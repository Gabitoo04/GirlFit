-- =============================================
-- GIRL FIT - Correos falsos y bitácora con texto dañado (09/10/2026, pedido del usuario)
-- =============================================
-- Respaldo previo: backups/girlfit_db_antes_limpieza2_20261009.sql
USE girlfit_db;

-- Correos inválidos o de prueba: quedan vacíos para completarlos a mano (las clientas y sus pagos se mantienen)
UPDATE clientes SET correo = NULL WHERE id IN (64, 65, 66) AND correo IN ('grab@gmail.com', 'irvin@eduardo', 'prueba@gmail.com');

-- 2 registros antiguos de la bitácora con tildes dañadas ("Auditor├¡a")
DELETE FROM bitacora WHERE HEX(descripcion) REGEXP '^(..)*(E2949C)';

SELECT id, nombre, correo FROM clientes ORDER BY id;
SELECT COUNT(*) AS bitacora_danada FROM bitacora WHERE HEX(descripcion) REGEXP '^(..)*(E2949C)';
