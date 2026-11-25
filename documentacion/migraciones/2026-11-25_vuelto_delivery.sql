-- Vuelto del delivery (pedido del docente): la clienta que paga al recibir en efectivo dice con cuánto pagará
-- ("compra S/ 150 y paga con S/ 200"); el repartidor ve el vuelto que debe llevar. NULL = paga exacto o con Yape/Plin/tarjeta.
ALTER TABLE ventas ADD COLUMN paga_con decimal(10,2) DEFAULT NULL AFTER contraentrega;
