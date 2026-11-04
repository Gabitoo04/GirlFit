-- =============================================
-- GIRL FIT - Descuento para socias en la tienda (04/11/2026)
-- =============================================
-- Pedido del docente: cada producto puede tener un "% para socias" de 0 a 15. Lo paga con descuento solo quien tiene
-- una membresía vigente (se reconoce por su DNI, en recepción o en la web con su correo verificado); quien no es
-- socia o tiene la membresía vencida paga el precio normal. 0 = sin descuento.
ALTER TABLE productos ADD COLUMN descuento_socias TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER oferta_hasta;
ALTER TABLE productos ADD CONSTRAINT chk_descuento_socias CHECK (descuento_socias <= 15);
-- Cuánto se descontó en cada línea vendida (para el comprobante y los reportes)
ALTER TABLE ventas_detalle ADD COLUMN descuento_socia DECIMAL(10,2) NOT NULL DEFAULT 0.00;
