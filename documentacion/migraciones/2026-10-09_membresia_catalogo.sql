-- =============================================
-- GIRL FIT - Cada membresía vendida queda vinculada a su membresía del catálogo (09/10/2026)
-- =============================================
-- Antes solo se guardaba el NOMBRE (clientes_membresias.tipo): si se renombraba una membresía del
-- catálogo, se perdía el vínculo. Ahora catalogo_id apunta a membresias.id; "tipo" se conserva como
-- el nombre que tenía al momento de la venta (historial).
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE clientes_membresias ADD COLUMN catalogo_id INT NULL AFTER cliente_id;

-- Vincular las membresías ya vendidas por su nombre
UPDATE clientes_membresias cm JOIN membresias m ON m.nombre = cm.tipo SET cm.catalogo_id = m.id WHERE cm.catalogo_id IS NULL;

ALTER TABLE clientes_membresias
  ADD CONSTRAINT fk_clientes_membresias_catalogo FOREIGN KEY (catalogo_id) REFERENCES membresias(id) ON DELETE SET NULL;

SELECT COUNT(*) AS total, SUM(catalogo_id IS NOT NULL) AS vinculadas FROM clientes_membresias;
