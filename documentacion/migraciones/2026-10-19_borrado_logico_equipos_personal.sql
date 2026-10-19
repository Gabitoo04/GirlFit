-- =============================================
-- GIRL FIT - Borrado lógico en equipos autorizados y asistencia del personal (19/10/2026)
-- =============================================
-- "Eliminar" ya no borra la fila: la marca como eliminada (se oculta en el sistema y queda en la base).
ALTER TABLE equipos_autorizados
  MODIFY estado ENUM('Pendiente','Activo','Revocado','Eliminado') NOT NULL DEFAULT 'Pendiente',
  ADD COLUMN eliminado_en DATETIME NULL AFTER usado_en;

ALTER TABLE asistencias_personal
  ADD COLUMN eliminado_en DATETIME NULL,
  ADD COLUMN eliminado_por INT NULL,
  ADD KEY fk_asistencias_personal_eliminado_por (eliminado_por),
  ADD CONSTRAINT fk_asistencias_personal_eliminado_por FOREIGN KEY (eliminado_por) REFERENCES usuarios (id) ON DELETE SET NULL;
