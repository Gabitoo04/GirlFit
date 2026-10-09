-- =============================================
-- GIRL FIT - Bitácora detallada (base del módulo de Auditoría) y anulación de pagos
-- =============================================
USE girlfit_db;

-- Bitácora: qué módulo, qué registro y qué cambió (antes/después). Las filas existentes quedan con NULL.
ALTER TABLE bitacora
  ADD COLUMN modulo VARCHAR(50) NULL AFTER accion,
  ADD COLUMN entidad VARCHAR(50) NULL AFTER modulo,
  ADD COLUMN entidad_id INT NULL AFTER entidad,
  ADD COLUMN detalle LONGTEXT NULL AFTER descripcion,
  ADD COLUMN ip VARCHAR(45) NULL AFTER detalle,
  ADD INDEX idx_bitacora_fecha (fecha),
  ADD INDEX idx_bitacora_modulo (modulo, fecha),
  ADD INDEX idx_bitacora_entidad (entidad, entidad_id);

-- Pagos: se anulan (estado 'Cancelado') en vez de borrarse; queda quién, cuándo y por qué.
ALTER TABLE pagos
  ADD COLUMN anulado_motivo VARCHAR(255) NULL,
  ADD COLUMN anulado_por INT NULL,
  ADD COLUMN anulado_en DATETIME NULL,
  ADD CONSTRAINT fk_pagos_anulado_por FOREIGN KEY (anulado_por) REFERENCES usuarios(id) ON DELETE SET NULL;
