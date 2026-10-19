-- =============================================
-- GIRL FIT - Nombres y apellidos por separado (19/10/2026)
-- =============================================
-- clientes.nombre se mantiene como el nombre completo (lo usan listas, correos, PDF y el reconocimiento facial);
-- nombres y apellidos se guardan aparte para editarlos en dos campos. Los existentes se separan así:
--   validados con RENIEC: exactos (dni_verificados); escritos a mano: las dos últimas palabras son los apellidos.
ALTER TABLE clientes
  ADD COLUMN nombres VARCHAR(100) NULL AFTER nombre,
  ADD COLUMN apellidos VARCHAR(100) NULL AFTER nombres;

UPDATE clientes c JOIN dni_verificados d ON d.documento = c.documento
  SET c.nombres = d.nombres, c.apellidos = TRIM(CONCAT(d.apellido_paterno, ' ', d.apellido_materno))
  WHERE c.nombre_verificado = 1;

-- Resto: palabras separadas por un espacio (se normalizan los espacios dobles)
UPDATE clientes SET nombre = TRIM(REGEXP_REPLACE(nombre, '[[:space:]]+', ' ')) WHERE nombres IS NULL;
UPDATE clientes SET
  nombres = CASE
    WHEN nombre NOT LIKE '% %' THEN nombre
    WHEN (CHAR_LENGTH(nombre) - CHAR_LENGTH(REPLACE(nombre, ' ', ''))) = 1 THEN SUBSTRING_INDEX(nombre, ' ', 1)
    ELSE SUBSTRING_INDEX(nombre, ' ', (CHAR_LENGTH(nombre) - CHAR_LENGTH(REPLACE(nombre, ' ', ''))) - 1)
  END,
  apellidos = CASE
    WHEN nombre NOT LIKE '% %' THEN ''
    WHEN (CHAR_LENGTH(nombre) - CHAR_LENGTH(REPLACE(nombre, ' ', ''))) = 1 THEN SUBSTRING_INDEX(nombre, ' ', -1)
    ELSE SUBSTRING_INDEX(nombre, ' ', -2)
  END
WHERE nombres IS NULL;

-- Después de esta migración: `npm run dividir-nombres` corrige los apellidos compuestos ("Ventura de la Cruz",
-- "del Águila") con la misma regla que usa el sistema (backend/src/utils/validar.js -> dividirNombre).
