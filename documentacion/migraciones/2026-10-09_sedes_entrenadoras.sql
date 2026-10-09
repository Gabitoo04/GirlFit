-- =============================================
-- GIRL FIT - Módulos Sedes y Entrenadoras (09/10/2026)
-- =============================================
-- Lo que la página web mostraba escrito a mano (locales y entrenadoras) pasa a administrarse
-- desde el sistema. Se cargan los mismos datos de ejemplo para que la web no quede vacía.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

CREATE TABLE IF NOT EXISTS sedes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  direccion VARCHAR(255) NOT NULL,
  horario VARCHAR(150) NULL,
  telefono VARCHAR(20) NULL,
  latitud DECIMAL(9,6) NULL,
  longitud DECIMAL(9,6) NULL,
  orden SMALLINT NOT NULL DEFAULT 0,
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo',
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS entrenadoras (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  especialidad VARCHAR(120) NOT NULL,
  descripcion VARCHAR(500) NULL,
  foto MEDIUMTEXT NULL,
  sede_id INT NULL,
  orden SMALLINT NOT NULL DEFAULT 0,
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo',
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_entrenadoras_sede FOREIGN KEY (sede_id) REFERENCES sedes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO sedes (nombre, direccion, horario, latitud, longitud, orden) VALUES
  ('Girl Fit Miraflores', 'Av. Larco 345, Miraflores', 'Lun-Dom 5:00am - 11:00pm', -12.121100, -77.028200, 1),
  ('Girl Fit San Isidro', 'Av. Camino Real 120, San Isidro', 'Lun-Dom 5:00am - 11:00pm', -12.097700, -77.036500, 2),
  ('Girl Fit La Molina', 'Av. La Molina 890, La Molina', 'Lun-Sáb 6:00am - 10:00pm', -12.085000, -76.945000, 3);

INSERT INTO entrenadoras (nombre, especialidad, descripcion, sede_id, orden) VALUES
  ('Camila Ríos', 'Entrenadora de fuerza', 'Especialista en powerlifting y ganancia muscular.', (SELECT id FROM sedes WHERE nombre = 'Girl Fit Miraflores'), 1),
  ('Valeria Torres', 'Instructora de spinning', '5 años guiando clases de cardio en grupo.', (SELECT id FROM sedes WHERE nombre = 'Girl Fit San Isidro'), 2),
  ('Andrea Salas', 'Coach funcional', 'Certificada en entrenamiento funcional y movilidad.', (SELECT id FROM sedes WHERE nombre = 'Girl Fit Miraflores'), 3),
  ('Gabriela Ponce', 'Instructora de yoga', 'Enfoque en bienestar, flexibilidad y respiración.', (SELECT id FROM sedes WHERE nombre = 'Girl Fit La Molina'), 4);

-- Opciones del menú (permisos por perfil). El Admin las ve siempre.
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Sedes', 'sedes', 'fas fa-map-marker-alt', 'Activo' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'sedes');
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Entrenadoras', 'entrenadoras', 'fas fa-user-tie', 'Activo' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'entrenadoras');
INSERT IGNORE INTO perfil_opciones (perfil_id, opcion_id)
SELECT p.id, o.id FROM perfiles p JOIN opciones o ON o.ruta IN ('sedes', 'entrenadoras') WHERE p.nombre = 'Admin';
