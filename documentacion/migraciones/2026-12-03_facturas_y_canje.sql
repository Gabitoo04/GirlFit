-- Facturas electrónicas y canje de la nota de venta (03/12/2026)
-- Cada pago lleva su nota de venta; a pedido de la clienta se canjea por una boleta (DNI) o una factura (RUC).
-- La factura necesita la dirección fiscal del cliente; las notas de crédito de una factura usan su propia serie (FC01).
-- Quién pidió el canje queda en canjeado_por (usuario del panel).
ALTER TABLE comprobantes_electronicos
  MODIFY tipo ENUM('Boleta','Factura','Nota de crédito') NOT NULL,
  ADD COLUMN cliente_direccion VARCHAR(255) DEFAULT NULL AFTER cliente_nombre,
  ADD COLUMN canjeado_por INT(11) DEFAULT NULL AFTER total;
