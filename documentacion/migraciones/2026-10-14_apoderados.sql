-- =============================================
-- GIRL FIT - Apoderados de menores: contacto, aviso de ingreso y portal (14/10/2026)
-- =============================================
-- 1. Correo y celular del padre, madre o tutor: con ellos entra a "Mi cuenta" y ve a los menores a su cargo.
-- 2. aviso_ingreso_apoderado: el apoderado autorizó recibir un correo cada vez que el menor ingresa, con la hora
--    y una foto tomada por la cámara de ingreso (la foto NO se guarda en el sistema: solo viaja en ese correo).
-- 3. asistencias.aviso_apoderado_en: cuándo se envió ese aviso (constancia).
-- Solo agrega columnas: no cambia ni borra datos existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE clientes ADD COLUMN IF NOT EXISTS apoderado_correo VARCHAR(150) NULL AFTER apoderado_parentesco;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS apoderado_telefono VARCHAR(20) NULL AFTER apoderado_correo;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS aviso_ingreso_apoderado TINYINT(1) NOT NULL DEFAULT 0 AFTER apoderado_telefono;
ALTER TABLE clientes ADD INDEX IF NOT EXISTS idx_clientes_apoderado (apoderado_documento);

ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS aviso_apoderado_en DATETIME NULL AFTER observaciones;
