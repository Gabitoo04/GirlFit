-- Rendición del repartidor en partes (24/11/2026): además del efectivo que entrega en recepción, puede rendir una
-- parte por Yape/Plin a la cuenta del gimnasio. Se guarda cuánto llegó por Yape/Plin y su número de operación.
-- La diferencia pasa a ser (efectivo_recibido + yape_recibido) - efectivo_esperado; a la caja física solo entra el efectivo.
ALTER TABLE rendiciones_repartidor
  ADD COLUMN yape_recibido decimal(10,2) NOT NULL DEFAULT 0.00 AFTER efectivo_recibido,
  ADD COLUMN yape_operacion varchar(20) DEFAULT NULL AFTER yape_recibido;
