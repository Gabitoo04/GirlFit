-- =============================================
-- GIRL FIT - Consentimiento biométrico y protección de menores (09/10/2026)
-- =============================================
-- Ley 29733 (Protección de Datos Personales): el rostro y la huella son datos sensibles y
-- requieren consentimiento expreso. Menores de edad: consiente su padre, madre o tutor.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE clientes
  ADD COLUMN fecha_nacimiento DATE NULL AFTER direccion,
  ADD COLUMN consentimiento_biometrico TINYINT(1) NOT NULL DEFAULT 0 AFTER fecha_nacimiento;

-- Historial: cada otorgamiento o revocación queda registrado (no se borra)
CREATE TABLE IF NOT EXISTS consentimientos_biometricos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  accion ENUM('Otorgado', 'Revocado') NOT NULL,
  version_texto VARCHAR(20) NOT NULL,
  es_menor TINYINT(1) NOT NULL DEFAULT 0,
  edad TINYINT UNSIGNED NULL,
  apoderado_nombre VARCHAR(150) NULL,
  apoderado_documento VARCHAR(20) NULL,
  apoderado_parentesco VARCHAR(40) NULL,
  motivo VARCHAR(255) NULL,
  registrado_por INT NULL,
  ip VARCHAR(45) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_consentimientos_cliente (cliente_id, id),
  CONSTRAINT fk_consentimientos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
  CONSTRAINT fk_consentimientos_usuario FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
