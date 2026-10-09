-- =============================================
-- GIRL FIT - Corrige textos con codificación dañada (09/10/2026)
-- =============================================
-- Las migraciones de Auditoría y Pasarela se aplicaron sin --default-character-set=utf8mb4 y
-- "Auditoría" / "En línea" se guardaron como "Auditor├¡a" / "En l├¡nea".
-- Aplicar SIEMPRE así:  mysql -u root --default-character-set=utf8mb4 girlfit_db < archivo.sql
USE girlfit_db;

UPDATE opciones SET nombre = 'Auditoría' WHERE ruta = 'auditoria';
ALTER TABLE pagos MODIFY COLUMN canal ENUM('Presencial', 'En línea') NOT NULL DEFAULT 'Presencial';

SELECT nombre, HEX(nombre) FROM opciones WHERE ruta = 'auditoria';
SELECT HEX(COLUMN_TYPE) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'girlfit_db' AND TABLE_NAME = 'pagos' AND COLUMN_NAME = 'canal';
