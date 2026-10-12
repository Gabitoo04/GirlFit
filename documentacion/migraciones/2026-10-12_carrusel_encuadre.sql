-- =============================================
-- GIRL FIT - Encuadre de la foto en el carrusel del inicio (12/10/2026)
-- =============================================
-- El recuadro de la portada es horizontal (4:3) y la foto lo llena recortando lo que sobra. Recortar siempre
-- desde el centro cortaba cabezas en fotos verticales: "encuadre" guarda qué punto de la foto queda a la vista
-- ("X% Y%", como object-position de CSS). En el sistema se elige arrastrando la foto en la vista previa.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE carrusel_inicio
  ADD COLUMN encuadre VARCHAR(20) NOT NULL DEFAULT '50% 50%' AFTER foto;
