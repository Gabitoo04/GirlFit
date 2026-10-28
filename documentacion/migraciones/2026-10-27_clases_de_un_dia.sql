-- =============================================
-- GIRL FIT - Clases de un solo día (27/10/2026)
-- =============================================
-- clases.fecha: si tiene fecha, la clase se dicta solo ese día (un evento, como "Baile Fitness, martes 13, 8:10 a. m.");
-- si es NULL, se repite cada semana como hasta ahora. dia_semana se sigue guardando (para las de un día sale de la fecha).
-- Las clientas pueden reservar hasta 30 días antes (antes eran 7).
ALTER TABLE clases
  ADD COLUMN IF NOT EXISTS fecha DATE NULL AFTER dia_semana,
  ADD KEY IF NOT EXISTS idx_clases_fecha (fecha);
