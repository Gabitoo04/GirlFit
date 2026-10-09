-- =============================================
-- GIRL FIT - Límite de intentos en la recuperación de contraseña
-- =============================================
-- Un código de 6 dígitos se podía probar sin límite (1 millón de combinaciones).
-- Ahora cada código admite 5 intentos fallidos; luego queda inutilizado.
USE girlfit_db;

ALTER TABLE codigos_recuperacion
  ADD COLUMN intentos INT NOT NULL DEFAULT 0 AFTER usado;

-- Los códigos pendientes de antes de este cambio dejan de ser válidos
UPDATE codigos_recuperacion SET usado = 1 WHERE usado = 0;
