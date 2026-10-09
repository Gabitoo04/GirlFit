-- =============================================
-- GIRL FIT - Verificación de correos y recordatorio de pedidos web (09/10/2026)
-- =============================================
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

-- Códigos de 6 dígitos enviados al correo (se guarda solo el hash). Al acertar se entrega un
-- token de un solo uso que prueba que el correo es de quien se registra.
CREATE TABLE IF NOT EXISTS verificaciones_correo (
  id INT AUTO_INCREMENT PRIMARY KEY,
  correo VARCHAR(150) NOT NULL,
  codigo_hash CHAR(64) NOT NULL,
  intentos TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expira_en DATETIME NOT NULL,
  verificado_en DATETIME NULL,
  token_hash CHAR(64) NULL,
  token_usado TINYINT(1) NOT NULL DEFAULT 0,
  ip VARCHAR(45) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_verificaciones_correo (correo, id),
  INDEX idx_verificaciones_token (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE clientes ADD COLUMN correo_verificado TINYINT(1) NOT NULL DEFAULT 0 AFTER correo;

-- Pedidos web: fecha del recordatorio enviado a la clienta por no recoger
ALTER TABLE ventas ADD COLUMN recordatorio_en DATETIME NULL AFTER entregado_por;
