-- =============================================
-- GIRL FIT - Cómo se aceptaron los términos (14/10/2026)
-- =============================================
-- Constancia de la aceptación del contrato: "Código al correo (correo)", "Hoja firmada en recepción" o
-- "Página web (correo verificado)". Solo agrega una columna: no cambia ni borra datos existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE clientes ADD COLUMN IF NOT EXISTS terminos_medio VARCHAR(200) NULL AFTER terminos_aceptados_en;
