-- =============================================
-- GIRL FIT - Género de entrenadores (15/10/2026)
-- =============================================
-- También hay entrenadores hombres: la web muestra "Entrenadora" o "Entrenador" en cada tarjeta.
-- Las ya registradas quedan como Femenino (como hasta ahora). Solo agrega una columna.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE entrenadoras ADD COLUMN IF NOT EXISTS genero ENUM('Femenino', 'Masculino') NOT NULL DEFAULT 'Femenino' AFTER nombre;
