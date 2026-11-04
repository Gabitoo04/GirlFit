-- Turno del personal con huella (lo pidió el cliente; lo manual de Mi perfil queda como respaldo).
-- - usuarios.contrato_planta: con contrato en planta 100% entrena gratis (sin membresía), fuera de su turno.
-- - usuarios.huella_autorizada_en: cuándo la trabajadora autorizó usar su huella (Ley 29733).
-- - credenciales_huella_personal: la llave pública que entrega el lector (la huella nunca sale del lector).
-- - asistencias_personal.tipo: 'Turno' (horas trabajadas) o 'Entrenamiento' (entrenó gratis; no suma horas).
ALTER TABLE usuarios
  ADD COLUMN contrato_planta TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN huella_autorizada_en DATETIME NULL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS credenciales_huella_personal (
  id INT(11) NOT NULL AUTO_INCREMENT,
  usuario_id INT(11) NOT NULL,
  credential_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INT(11) NOT NULL DEFAULT 0,
  transports VARCHAR(100) DEFAULT NULL,
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY usuario_id (usuario_id),
  CONSTRAINT fk_huella_personal_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE asistencias_personal
  ADD COLUMN tipo ENUM('Turno','Entrenamiento') NOT NULL DEFAULT 'Turno' AFTER usuario_id;
