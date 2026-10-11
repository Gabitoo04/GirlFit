-- =============================================
-- GIRL FIT - Módulo Espacios (10/10/2026)
-- =============================================
-- Los espacios de la página web (pesas, cardio...) estaban escritos en paginaweb/js/script.js con íconos.
-- Pasan a administrarse desde el sistema, con fotos. Se cargan los 4 que ya mostraba la web.
-- fotos: lista JSON de imágenes (data:image/... reducidas en el navegador), máximo 6.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

CREATE TABLE IF NOT EXISTS espacios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  descripcion VARCHAR(500) NULL,
  icono VARCHAR(40) NOT NULL DEFAULT 'bi-stars' COMMENT 'Ícono de Bootstrap Icons si no hay fotos',
  fotos MEDIUMTEXT NULL,
  orden SMALLINT NOT NULL DEFAULT 0,
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo',
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO espacios (nombre, descripcion, icono, orden)
SELECT * FROM (
  SELECT 'Zona de pesas' AS nombre, 'Máquinas y peso libre para entrenamiento de fuerza.' AS descripcion, 'bi-lightning-charge' AS icono, 1 AS orden UNION ALL
  SELECT 'Zona cardio', 'Caminadoras, bicicletas y elípticas de última generación.', 'bi-heart-pulse', 2 UNION ALL
  SELECT 'Sala de clases grupales', 'Zumba, spinning, yoga y funcional en grupo.', 'bi-people', 3 UNION ALL
  SELECT 'Zona funcional', 'Espacio abierto para entrenamiento funcional y crossfit.', 'bi-activity', 4
) AS iniciales WHERE NOT EXISTS (SELECT 1 FROM espacios);

-- Opción del menú (permiso por perfil). El Admin la ve siempre.
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Espacios', 'espacios', 'fas fa-images', 'Activo' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'espacios');
INSERT IGNORE INTO perfil_opciones (perfil_id, opcion_id)
SELECT p.id, o.id FROM perfiles p JOIN opciones o ON o.ruta = 'espacios' WHERE p.nombre = 'Admin';
