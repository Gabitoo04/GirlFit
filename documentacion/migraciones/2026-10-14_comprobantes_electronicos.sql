-- =============================================
-- GIRL FIT - Comprobantes electrónicos SUNAT (14/10/2026)
-- =============================================
-- Boletas electrónicas de cada pago y notas de crédito al anularlos (a través de un proveedor como Nubefact).
-- Los comprobantes NUNCA se borran: un pago con comprobante no se puede eliminar (llave foránea) y la
-- anulación de una boleta ya emitida se hace con una nota de crédito que la referencia (modifica_id).
-- Solo agrega una tabla: no cambia ni borra datos existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

CREATE TABLE IF NOT EXISTS comprobantes_electronicos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pago_id INT NOT NULL,
  tipo ENUM('Boleta', 'Nota de crédito') NOT NULL,
  modo ENUM('pruebas', 'produccion') NOT NULL,
  proveedor VARCHAR(20) NOT NULL,
  serie CHAR(4) NOT NULL,
  numero INT NOT NULL,
  modifica_id INT NULL,
  motivo VARCHAR(255) NULL,
  cliente_documento VARCHAR(15) NOT NULL,
  cliente_nombre VARCHAR(150) NOT NULL,
  descripcion VARCHAR(250) NOT NULL,
  total DECIMAL(10,2) NOT NULL,
  estado ENUM('Pendiente', 'Enviado', 'Aceptado', 'Rechazado', 'Error') NOT NULL DEFAULT 'Pendiente',
  intentos INT NOT NULL DEFAULT 0,
  respuesta VARCHAR(500) NULL,
  enlace_pdf VARCHAR(500) NULL,
  codigo_hash VARCHAR(100) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  enviado_en DATETIME NULL,
  UNIQUE KEY uq_comprobante_numero (modo, tipo, serie, numero),
  UNIQUE KEY uq_comprobante_pago (pago_id, tipo, modo),
  KEY idx_comprobante_estado (estado),
  CONSTRAINT fk_comprobante_pago FOREIGN KEY (pago_id) REFERENCES pagos (id),
  CONSTRAINT fk_comprobante_modifica FOREIGN KEY (modifica_id) REFERENCES comprobantes_electronicos (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
