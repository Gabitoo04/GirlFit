-- =============================================
-- GIRL FIT - Cambio de membresía (06/11/2026)
-- =============================================
-- Una clienta con una membresía vigente puede pasarla a otra (por ejemplo de 2 meses a 6 meses o a 1 mes).
-- No se crea otra membresía: la misma fila toma el tipo nuevo y vence contando desde el día del cambio.
-- La membresía nueva se cobra aparte (un pago propio). Aquí queda cómo era antes, para el historial y para
-- poder deshacer el cambio si se anula ese pago.
CREATE TABLE cambios_membresia (
  id INT NOT NULL AUTO_INCREMENT,
  membresia_id INT NOT NULL,
  tipo_anterior VARCHAR(150) NOT NULL,
  catalogo_anterior_id INT DEFAULT NULL,
  precio_anterior DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  vence_anterior DATE NOT NULL,
  dias_restantes INT NOT NULL DEFAULT 0,   -- días que le quedaban a la anterior al cambiarla
  tipo_nuevo VARCHAR(150) NOT NULL,
  catalogo_nuevo_id INT DEFAULT NULL,
  precio_nuevo DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  vence_nuevo DATE NOT NULL,
  pago_id INT DEFAULT NULL,                -- el cobro de la membresía nueva
  estado ENUM('Activo','Anulado') NOT NULL DEFAULT 'Activo', -- Anulado = se anuló el pago y se deshizo el cambio
  registrado_por INT DEFAULT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cambios_membresia (membresia_id),
  KEY idx_cambios_pago (pago_id),
  CONSTRAINT fk_cambios_membresia FOREIGN KEY (membresia_id) REFERENCES clientes_membresias (id),
  CONSTRAINT fk_cambios_pago FOREIGN KEY (pago_id) REFERENCES pagos (id) ON DELETE SET NULL,
  CONSTRAINT fk_cambios_registrado FOREIGN KEY (registrado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
