-- =============================================
-- GIRL FIT - Corrección de horas guardadas en UTC (+5h)
-- =============================================
-- Sequelize guardaba DATETIME en UTC mientras MySQL trabaja en hora de Perú (UTC-5).
-- Desde el 25/09/2026 (refactor a Sequelize) estas filas quedaron con 5 horas de adelanto.
-- Verificado fila por fila contra la tabla bitacora (que usa NOW() local).
--
-- NO se tocan (no se puede saber su hora real): pago 13, cliente 13, usuario 14 y perfiles.
-- Respaldo previo: backups/girlfit_db_antes_fix_horas_*.sql
--
-- Es seguro ejecutarlo una sola vez: cada UPDATE exige que la fecha aún esté adelantada.

USE girlfit_db;

START TRANSACTION;

UPDATE pagos SET fecha_pago = fecha_pago - INTERVAL 5 HOUR
WHERE id IN (15,29,30,33,34,35,36,37,38,39,40,41,42) AND fecha_pago >= '2026-09-25 10:00:00';
SELECT ROW_COUNT() AS pagos_corregidos;           -- esperado: 13

UPDATE clientes SET fecha_registro = fecha_registro - INTERVAL 5 HOUR
WHERE id IN (60,61,62,63,64,65,66) AND fecha_registro >= '2026-09-27 00:00:00';
SELECT ROW_COUNT() AS clientes_corregidos;        -- esperado: 7

UPDATE clientes_membresias SET fecha_registro = fecha_registro - INTERVAL 5 HOUR
WHERE id IN (11,25,26,29,30,31,32,33,34,35,36,37,38) AND fecha_registro >= '2026-09-25 10:00:00';
SELECT ROW_COUNT() AS membresias_corregidas;      -- esperado: 13

UPDATE usuarios SET fecha_registro = fecha_registro - INTERVAL 5 HOUR
WHERE id IN (15,16) AND fecha_registro >= '2026-09-27 00:00:00';
SELECT ROW_COUNT() AS usuarios_corregidos;        -- esperado: 2

-- Si los conteos coinciden con lo esperado: COMMIT; si no: ROLLBACK;
COMMIT;
