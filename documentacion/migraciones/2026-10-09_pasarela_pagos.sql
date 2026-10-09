-- =============================================
-- GIRL FIT - Pasarela de pagos en línea (Fase 2)
-- =============================================
USE girlfit_db;

-- Cada intento de cobro en línea (aprobado o rechazado) queda registrado
CREATE TABLE IF NOT EXISTS transacciones_pasarela (
  id INT AUTO_INCREMENT PRIMARY KEY,
  proveedor VARCHAR(20) NOT NULL,                 -- simulador | culqi | izipay | mercadopago
  modo_prueba TINYINT(1) NOT NULL DEFAULT 1,
  clave_idempotencia VARCHAR(64) NOT NULL,        -- evita cobrar dos veces el mismo intento
  referencia VARCHAR(100) NULL,                   -- id del cargo en la pasarela
  cliente_id INT NULL,
  pago_id INT NULL,
  concepto VARCHAR(200) NOT NULL,
  monto DECIMAL(10,2) NOT NULL,
  moneda CHAR(3) NOT NULL DEFAULT 'PEN',
  metodo ENUM('Tarjeta', 'Yape') NOT NULL,
  tarjeta_marca VARCHAR(20) NULL,
  tarjeta_ultimos4 CHAR(4) NULL,
  estado ENUM('Aprobado', 'Rechazado', 'Reembolsado') NOT NULL,
  codigo_respuesta VARCHAR(50) NULL,
  mensaje VARCHAR(255) NULL,
  creado_por INT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reembolsado_en DATETIME NULL,
  UNIQUE KEY uq_transacciones_idempotencia (clave_idempotencia),
  INDEX idx_transacciones_pago (pago_id),
  INDEX idx_transacciones_referencia (referencia),
  CONSTRAINT fk_transacciones_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL,
  CONSTRAINT fk_transacciones_pago FOREIGN KEY (pago_id) REFERENCES pagos(id) ON DELETE SET NULL,
  CONSTRAINT fk_transacciones_usuario FOREIGN KEY (creado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Canal del pago: presencial (recepción) o en línea (pasarela). Los existentes quedan como presenciales.
ALTER TABLE pagos ADD COLUMN canal ENUM('Presencial', 'En línea') NOT NULL DEFAULT 'Presencial' AFTER metodo_pago;
