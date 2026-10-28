-- =============================================
-- GIRL FIT - Congelamiento según la membresía (27/10/2026)
-- =============================================
-- membresias.dias_congelamiento: días que se pueden congelar en total por cada membresía comprada (0 = no se
-- congela). Coincide con los beneficios publicados: 2 meses 7, 3 meses 15, 6 meses 30; interdiaria y mensual 0.
-- Se edita en Membresías (catálogo). Tope general: 30 días calendario.
ALTER TABLE membresias ADD COLUMN IF NOT EXISTS dias_congelamiento SMALLINT NOT NULL DEFAULT 0 AFTER duracion_dias;
UPDATE membresias SET dias_congelamiento = CASE
  WHEN duracion_dias >= 180 THEN 30
  WHEN duracion_dias >= 90 THEN 15
  WHEN duracion_dias >= 60 THEN 7
  ELSE 0 END
WHERE dias_congelamiento = 0;
