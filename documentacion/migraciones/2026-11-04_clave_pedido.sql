-- Doble clic en "Confirmar pedido" (pago al recibir): cada pedido guarda la clave única del intento que manda la
-- página. Un reenvío con la misma clave devuelve el mismo pedido en vez de crear otro (los pagos con tarjeta ya lo
-- hacían con transacciones_pasarela.clave_idempotencia).
ALTER TABLE ventas
  ADD COLUMN clave_pedido VARCHAR(64) DEFAULT NULL AFTER contraentrega,
  ADD UNIQUE KEY uq_ventas_clave_pedido (clave_pedido);
