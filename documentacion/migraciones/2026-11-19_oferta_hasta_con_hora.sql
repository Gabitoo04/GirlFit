-- Ofertas con hora de fin (pedido del usuario el 19/11/2026): algunas ofertas duran solo unas horas, otras 1 o 2 días.
-- oferta_hasta pasa de DATE a DATETIME en productos y membresías. Las ofertas que ya existían valían hasta el final
-- de su día: se dejan hasta las 23:59 de esa fecha para que no pierdan horas.
ALTER TABLE productos MODIFY oferta_hasta DATETIME NULL DEFAULT NULL;
ALTER TABLE membresias MODIFY oferta_hasta DATETIME NULL DEFAULT NULL;
UPDATE productos SET oferta_hasta = oferta_hasta + INTERVAL 1439 MINUTE WHERE oferta_hasta IS NOT NULL AND TIME(oferta_hasta) = '00:00:00';
UPDATE membresias SET oferta_hasta = oferta_hasta + INTERVAL 1439 MINUTE WHERE oferta_hasta IS NOT NULL AND TIME(oferta_hasta) = '00:00:00';
