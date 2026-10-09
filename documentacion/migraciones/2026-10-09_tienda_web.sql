-- =============================================
-- GIRL FIT - Tienda en la página web: pedidos para recoger en el gimnasio (09/10/2026)
-- =============================================
-- Ventas en recepción: 'Inmediata' (se entrega al momento, como siempre).
-- Compras en la página web: 'Por recoger' hasta que recepción la marca 'Entregado'.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE ventas
  ADD COLUMN entrega ENUM('Inmediata', 'Por recoger', 'Entregado') NOT NULL DEFAULT 'Inmediata' AFTER total,
  ADD COLUMN entregado_en DATETIME NULL AFTER entrega,
  ADD COLUMN entregado_por INT NULL AFTER entregado_en;

ALTER TABLE ventas
  ADD CONSTRAINT fk_ventas_entregado_por FOREIGN KEY (entregado_por) REFERENCES usuarios(id) ON DELETE SET NULL;
