-- =============================================
-- GIRL FIT - Términos y condiciones versionados y Libro de Reclamaciones virtual (12/10/2026)
-- =============================================
-- Cada clienta guarda qué versión de los términos aceptó y cuándo. El Libro de Reclamaciones
-- (Ley 29571 art. 150, D.S. 011-2011-PCM) recibe las hojas desde la web; el personal las responde
-- en el módulo "Libro de Reclamaciones" (máximo 15 días hábiles).
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE clientes
  ADD COLUMN IF NOT EXISTS terminos_version VARCHAR(20) NULL AFTER consentimiento_biometrico,
  ADD COLUMN IF NOT EXISTS terminos_aceptados_en DATETIME NULL AFTER terminos_version;

CREATE TABLE IF NOT EXISTS libro_reclamaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(20) NOT NULL,
  tipo ENUM('Reclamo', 'Queja') NOT NULL,
  nombre VARCHAR(150) NOT NULL,
  documento_tipo ENUM('DNI', 'CE', 'Pasaporte') NOT NULL DEFAULT 'DNI',
  documento VARCHAR(20) NOT NULL,
  domicilio VARCHAR(255) NOT NULL,
  telefono VARCHAR(20) NULL,
  correo VARCHAR(150) NOT NULL,
  menor TINYINT(1) NOT NULL DEFAULT 0,
  apoderado VARCHAR(150) NULL,
  bien_tipo ENUM('Servicio', 'Producto') NOT NULL DEFAULT 'Servicio',
  monto DECIMAL(10,2) NULL,
  bien_descripcion VARCHAR(255) NOT NULL,
  detalle TEXT NOT NULL,
  pedido TEXT NOT NULL,
  estado ENUM('Pendiente', 'Respondido') NOT NULL DEFAULT 'Pendiente',
  respuesta TEXT NULL,
  respondido_por INT NULL,
  respondido_en DATETIME NULL,
  fecha_limite DATE NOT NULL,
  ip VARCHAR(45) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_reclamo_codigo (codigo),
  KEY idx_reclamo_estado (estado, creado_en),
  CONSTRAINT fk_reclamo_usuario FOREIGN KEY (respondido_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Opción del menú (permiso por perfil). El Admin la ve siempre.
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Libro de Reclamaciones', 'reclamaciones', 'fas fa-book', 'Activo' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'reclamaciones');
INSERT IGNORE INTO perfil_opciones (perfil_id, opcion_id)
SELECT p.id, o.id FROM perfiles p JOIN opciones o ON o.ruta = 'reclamaciones' WHERE p.nombre = 'Admin';
