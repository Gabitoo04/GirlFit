-- =============================================
-- GIRL FIT - Salidas de efectivo de la caja (egresos) (27/10/2026)
-- =============================================
-- Recepción anota cada vez que saca efectivo de la caja (compra de útiles, pago a un proveedor, retiro del dueño...)
-- con su motivo. Se restan del efectivo esperado en el cierre del día y se ven en Auditoría → Monitor de caja.
-- Nunca se borran: se anulan con motivo (borrado lógico).
CREATE TABLE IF NOT EXISTS egresos_caja (
  id INT NOT NULL AUTO_INCREMENT,
  fecha DATE NOT NULL,
  monto DECIMAL(10,2) NOT NULL,
  categoria ENUM('Compra','Pago a proveedor','Retiro del dueño','Devolución a clienta','Otro') NOT NULL DEFAULT 'Otro',
  motivo VARCHAR(200) NOT NULL,
  estado ENUM('Activo','Anulado') NOT NULL DEFAULT 'Activo',
  registrado_por INT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  anulado_por INT NULL,
  anulado_en DATETIME NULL,
  anulado_motivo VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY idx_egresos_fecha (fecha, estado),
  KEY fk_egresos_registrado (registrado_por),
  KEY fk_egresos_anulado (anulado_por),
  CONSTRAINT fk_egresos_registrado FOREIGN KEY (registrado_por) REFERENCES usuarios (id) ON DELETE SET NULL,
  CONSTRAINT fk_egresos_anulado FOREIGN KEY (anulado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
