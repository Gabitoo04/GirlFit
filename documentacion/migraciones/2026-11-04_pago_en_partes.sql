-- =============================================
-- GIRL FIT - Pago en partes (04/11/2026)
-- =============================================
-- Pedido del docente: en recepción una clienta puede pagar con dos o más métodos ("te pago 50 en Yape y 50 en
-- efectivo"). El pago guarda el total con metodo_pago = 'Mixto' y cada parte va en pagos_partes. El cierre de caja,
-- los reportes y Auditoría cuentan cada parte en su método (solo la parte en efectivo entra al efectivo esperado).
-- Los montos se guardan con sus 2 decimales tal cual (490.70), sin redondear.
ALTER TABLE pagos MODIFY metodo_pago ENUM('Efectivo','Yape','Plin','Transferencia','Tarjeta','Mixto') DEFAULT 'Efectivo';

CREATE TABLE IF NOT EXISTS pagos_partes (
  id INT NOT NULL AUTO_INCREMENT,
  pago_id INT NOT NULL,
  metodo_pago ENUM('Efectivo','Yape','Plin','Transferencia','Tarjeta') NOT NULL,
  monto DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id),
  KEY fk_partes_pago (pago_id),
  CONSTRAINT fk_partes_pago FOREIGN KEY (pago_id) REFERENCES pagos (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
