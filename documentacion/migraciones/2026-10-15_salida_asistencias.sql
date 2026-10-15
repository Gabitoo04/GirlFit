-- =============================================
-- GIRL FIT - Registro de salida (15/10/2026)
-- =============================================
-- salida_en: hora en que recepción marcó la salida. El aforo en vivo deja de contar a esa persona al instante;
-- a quien no se le marque, deja de contar sola tras la duración de visita configurada.
-- Solo agrega una columna: no cambia ni borra datos existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS salida_en DATETIME NULL AFTER fecha_hora;
