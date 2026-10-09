-- =============================================
-- GIRL FIT - Precios de oferta en planes y productos (09/10/2026)
-- =============================================
-- precio_oferta: si tiene valor y es menor que el precio, se cobra la oferta.
-- oferta_hasta: último día de la oferta (vacío = sin fecha de fin). Pasada la fecha se cobra el precio normal.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE productos
  ADD COLUMN precio_oferta DECIMAL(10,2) NULL AFTER precio,
  ADD COLUMN oferta_hasta DATE NULL AFTER precio_oferta;

ALTER TABLE membresias
  ADD COLUMN precio_oferta DECIMAL(10,2) NULL AFTER precio,
  ADD COLUMN oferta_hasta DATE NULL AFTER precio_oferta;
