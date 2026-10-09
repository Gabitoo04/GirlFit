-- =============================================
-- GIRL FIT - Patrones faciales etiquetados por modelo
-- =============================================
-- Los descriptores de modelos distintos NO son comparables (face-api = 128 valores,
-- InsightFace/ArcFace = 512). Cada patrón guarda con qué modelo se generó y el
-- reconocimiento solo usa los del modelo activo.
-- Los patrones existentes se marcan como 'faceapi_128' (requieren re-registro).

USE girlfit_db;

ALTER TABLE patrones_faciales
  ADD COLUMN modelo VARCHAR(50) NOT NULL DEFAULT 'faceapi_128' AFTER cliente_id,
  ADD INDEX idx_patrones_modelo (modelo, cliente_id);
