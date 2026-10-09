-- =============================================
-- GIRL FIT - Módulo de Auditoría
-- =============================================
USE girlfit_db;

-- Quién registró (cobró) cada pago. Los pagos anteriores a este cambio quedan en NULL.
ALTER TABLE pagos
  ADD COLUMN registrado_por INT NULL AFTER fecha_pago,
  ADD CONSTRAINT fk_pagos_registrado_por FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL,
  ADD INDEX idx_pagos_fecha (fecha_pago);

-- "Actividad" pasa a ser "Auditoría" (misma bitácora, con filtros, detalle y verificación de pagos).
-- Se reutiliza la misma opción para conservar los permisos ya asignados.
UPDATE opciones SET nombre = 'Auditoría', ruta = 'auditoria', icono = 'fas fa-shield-alt' WHERE ruta = 'actividad';
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Auditoría', 'auditoria', 'fas fa-shield-alt', 'Activo'
WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'auditoria');

-- Consultas de auditoría por usuario y fecha
ALTER TABLE bitacora ADD INDEX idx_bitacora_usuario_fecha (usuario_id, fecha);
