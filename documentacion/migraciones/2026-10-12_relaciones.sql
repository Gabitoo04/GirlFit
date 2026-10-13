-- =============================================
-- GIRL FIT - Relaciones nuevas (12/10/2026)
-- =============================================
-- 1. Rutinas asignadas a clientas (antes las rutinas eran plantillas sueltas): cliente_rutinas.
--    Una clienta tiene una rutina activa; al asignarle otra, la anterior queda "Finalizada" (historial).
-- 2. Cada espacio puede pertenecer a una sede (espacios.sede_id).
-- 3. La hoja de reclamación se vincula a la socia cuando su DNI ya está registrado (libro_reclamaciones.cliente_id).
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

CREATE TABLE IF NOT EXISTS cliente_rutinas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  rutina_id INT NOT NULL,
  asignado_por INT NULL,
  desde DATE NOT NULL,
  hasta DATE NULL,
  estado ENUM('Activa', 'Finalizada') NOT NULL DEFAULT 'Activa',
  observaciones VARCHAR(255) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_cliente_rutina_estado (cliente_id, estado),
  KEY idx_rutina_estado (rutina_id, estado),
  CONSTRAINT fk_cliente_rutinas_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE CASCADE,
  CONSTRAINT fk_cliente_rutinas_rutina FOREIGN KEY (rutina_id) REFERENCES rutinas (id),
  CONSTRAINT fk_cliente_rutinas_usuario FOREIGN KEY (asignado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE espacios ADD COLUMN IF NOT EXISTS sede_id INT NULL AFTER icono;
ALTER TABLE espacios ADD CONSTRAINT fk_espacios_sede FOREIGN KEY IF NOT EXISTS (sede_id) REFERENCES sedes (id) ON DELETE SET NULL;

ALTER TABLE libro_reclamaciones ADD COLUMN IF NOT EXISTS cliente_id INT NULL AFTER codigo;
ALTER TABLE libro_reclamaciones ADD CONSTRAINT fk_reclamo_cliente FOREIGN KEY IF NOT EXISTS (cliente_id) REFERENCES clientes (id) ON DELETE SET NULL;
-- Hojas ya registradas por socias
UPDATE libro_reclamaciones r JOIN clientes c ON c.documento = r.documento AND c.estado <> 'Eliminado'
SET r.cliente_id = c.id WHERE r.cliente_id IS NULL AND r.documento_tipo = 'DNI';
