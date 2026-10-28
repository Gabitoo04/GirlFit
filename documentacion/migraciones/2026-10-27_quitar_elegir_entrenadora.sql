-- =============================================
-- GIRL FIT - Se quita "elegir entrenadora" (27/10/2026)
-- =============================================
-- El gimnasio indicó que las entrenadoras no tienen horarios ni clientas fijas: ayudan a quien se lo pide. La página
-- de Entrenadoras solo muestra quiénes trabajan. Se quita lo creado en 2026-10-27_solicitudes_entrenadora.sql y
-- 2026-10-27_rutina_vence_entrenadora_membresias.sql (parte de entrenadoras): solicitudes, membresías por
-- entrenadora, cuenta/horario/cupo de cada entrenadora, avisos dirigidos a una persona y el módulo Solicitudes.
-- Respaldo previo: backups/girlfit_db_20261027_antes_quitar_entrenadoras.sql
DROP TABLE IF EXISTS solicitudes_entrenadora;
DROP TABLE IF EXISTS entrenadora_membresias;

ALTER TABLE entrenadoras DROP FOREIGN KEY IF EXISTS fk_entrenadoras_usuario;
ALTER TABLE entrenadoras
  DROP KEY IF EXISTS fk_entrenadoras_usuario,
  DROP COLUMN IF EXISTS usuario_id,
  DROP COLUMN IF EXISTS hora_desde,
  DROP COLUMN IF EXISTS hora_hasta,
  DROP COLUMN IF EXISTS cupo_maximo;

UPDATE notificaciones SET eliminado_en = NOW() WHERE tipo = 'entrenadora' AND eliminado_en IS NULL;
ALTER TABLE notificaciones DROP KEY IF EXISTS idx_notificaciones_usuario, DROP COLUMN IF EXISTS usuario_id;

DELETE po FROM perfil_opciones po JOIN opciones o ON o.id = po.opcion_id WHERE o.ruta = 'solicitudes';
DELETE FROM opciones WHERE ruta = 'solicitudes';

UPDATE membresias SET beneficios = REPLACE(beneficios, '\nElige a tu entrenadora desde la web', '')
WHERE beneficios LIKE '%Elige a tu entrenadora desde la web%';
