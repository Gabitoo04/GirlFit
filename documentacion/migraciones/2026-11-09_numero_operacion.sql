-- =============================================
-- GIRL FIT - Número de operación de Yape, Plin y transferencia (09/11/2026)
-- =============================================
-- En recepción (y al cobrar un delivery) un pago con Yape, Plin o transferencia se registraba sin el número de
-- operación: una captura falsa no dejaba rastro para revisarla. Ahora se anota (obligatorio en esos métodos) y el
-- sistema no acepta el mismo número dos veces (la misma captura reutilizada). En un pago en partes va en cada parte.
ALTER TABLE pagos ADD COLUMN operacion VARCHAR(40) DEFAULT NULL AFTER comprobante;
ALTER TABLE pagos ADD KEY idx_pagos_operacion (operacion);
ALTER TABLE pagos_partes ADD COLUMN operacion VARCHAR(40) DEFAULT NULL AFTER monto;
ALTER TABLE pagos_partes ADD KEY idx_partes_operacion (operacion);
