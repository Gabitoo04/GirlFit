-- =============================================
-- GIRL FIT - Alertas de stock bajo (15/10/2026)
-- =============================================
-- stock_minimo: cantidad a partir de la cual se avisa (5 por defecto, editable por producto).
-- alerta_stock_en: cuándo se avisó por correo; vuelve a NULL al reponer el stock (así se avisa una sola vez).
-- Solo agrega columnas: no cambia ni borra datos existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE productos ADD COLUMN IF NOT EXISTS stock_minimo INT NOT NULL DEFAULT 5 AFTER stock;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS alerta_stock_en DATETIME NULL AFTER stock_minimo;
