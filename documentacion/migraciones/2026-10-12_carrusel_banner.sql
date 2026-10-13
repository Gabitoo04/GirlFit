-- =============================================
-- GIRL FIT - Carrusel: banners sin título y fotos completas (12/10/2026)
-- =============================================
-- Una diapositiva puede ser solo una imagen (un banner que ya trae su texto): el título pasa a ser opcional
-- (se exige título o foto). "ajuste": Recortar = llena el recuadro 4:3 (con encuadre); Completa = la imagen
-- entera sin recortar (vertical u horizontal), con la misma imagen desenfocada de fondo.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE carrusel_inicio MODIFY titulo VARCHAR(90) NULL;
ALTER TABLE carrusel_inicio ADD COLUMN IF NOT EXISTS ajuste ENUM('Recortar', 'Completa') NOT NULL DEFAULT 'Recortar' AFTER encuadre;
