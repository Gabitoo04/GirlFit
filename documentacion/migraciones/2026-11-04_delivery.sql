-- =============================================
-- GIRL FIT - Delivery de la tienda web con seguimiento (04/11/2026)
-- =============================================
-- Pedido del docente: la clienta puede pedir sus suplementos a domicilio y seguir su pedido en Mi cuenta; recepción
-- lo ve en Historial de Ventas. Estados del delivery: Por enviar -> En camino -> Entregado (el recojo en el gimnasio
-- sigue siendo Por recoger -> Entregado). Envío con costo fijo, gratis desde un monto (se configuran en el panel).
-- Pago en línea o contraentrega (efectivo o Yape al recibir): el pago queda Pendiente y entra a la caja del día en
-- que se entrega. Quién lo lleva se anota al enviarlo (todavía no hay un repartidor fijo).
ALTER TABLE ventas MODIFY entrega ENUM('Inmediata','Por recoger','Por enviar','En camino','Entregado') NOT NULL DEFAULT 'Inmediata';

ALTER TABLE ventas
  ADD COLUMN tipo_entrega ENUM('Recojo','Delivery') NOT NULL DEFAULT 'Recojo' AFTER entrega,
  ADD COLUMN direccion_envio VARCHAR(200) NULL AFTER tipo_entrega,
  ADD COLUMN distrito_envio VARCHAR(80) NULL AFTER direccion_envio,
  ADD COLUMN referencia_envio VARCHAR(200) NULL AFTER distrito_envio,
  ADD COLUMN celular_envio VARCHAR(15) NULL AFTER referencia_envio,
  ADD COLUMN costo_envio DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER celular_envio,
  ADD COLUMN contraentrega TINYINT(1) NOT NULL DEFAULT 0 AFTER costo_envio,
  ADD COLUMN repartidor VARCHAR(100) NULL AFTER contraentrega,
  ADD COLUMN enviado_en DATETIME NULL AFTER repartidor,
  ADD COLUMN enviado_por INT NULL AFTER enviado_en,
  ADD KEY fk_ventas_enviado_por (enviado_por),
  ADD CONSTRAINT fk_ventas_enviado_por FOREIGN KEY (enviado_por) REFERENCES usuarios (id) ON DELETE SET NULL;
