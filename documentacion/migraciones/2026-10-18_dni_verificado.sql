-- =============================================
-- GIRL FIT - Nombre validado con RENIEC (18/10/2026)
-- =============================================
-- dni_verificados: resultado de cada consulta de DNI (Decolecta, Apisperu o Factiliza). Sirve de memoria: el mismo
--   DNI no se vuelve a consultar (ahorra la cuota mensual) y es la fuente del nombre oficial en el servidor.
-- clientes.nombre_verificado: el nombre vino de RENIEC; ya no se puede cambiar a mano (solo cambiando el DNI).

ALTER TABLE clientes ADD COLUMN nombre_verificado TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS dni_verificados (
  documento CHAR(8) NOT NULL,
  nombres VARCHAR(120) NOT NULL,
  apellido_paterno VARCHAR(80) NOT NULL,
  apellido_materno VARCHAR(80) NOT NULL DEFAULT '',
  nombre_completo VARCHAR(255) NOT NULL,
  proveedor VARCHAR(20) NOT NULL,
  consultado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (documento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fecha de nacimiento, si el proveedor la entrega (Factiliza la incluye; Decolecta y Apisperu, no)
ALTER TABLE dni_verificados ADD COLUMN fecha_nacimiento DATE NULL AFTER nombre_completo;
