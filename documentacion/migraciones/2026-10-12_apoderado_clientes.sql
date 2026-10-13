-- =============================================
-- GIRL FIT - Apoderado de las menores en su ficha (12/10/2026)
-- =============================================
-- Toda menor se inscribe con su padre, madre o tutor, que acepta los términos (aunque no autorice la
-- biometría). Antes solo se guardaba en consentimientos_biometricos cuando autorizaba rostro/huella.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE clientes
  ADD COLUMN IF NOT EXISTS apoderado_nombre VARCHAR(150) NULL AFTER terminos_aceptados_en,
  ADD COLUMN IF NOT EXISTS apoderado_documento VARCHAR(12) NULL AFTER apoderado_nombre,
  ADD COLUMN IF NOT EXISTS apoderado_parentesco VARCHAR(20) NULL AFTER apoderado_documento;
