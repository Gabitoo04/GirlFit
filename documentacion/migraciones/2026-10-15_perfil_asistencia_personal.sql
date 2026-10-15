-- =============================================
-- GIRL FIT - Foto de perfil del personal y asistencia del personal (15/10/2026)
-- =============================================
-- usuarios.foto: foto de perfil (JPEG 400x400) que se ve en el avatar de arriba a la derecha.
-- usuarios.asistencia_facial: el trabajador aceptó (Ley 29733) que su foto se use para marcar su entrada y
--   salida con la cámara de Asistencia Facial. Solo entonces se guarda descriptor_facial (sacado de la foto).
-- asistencias_personal: entrada y salida de cada trabajador.

ALTER TABLE usuarios
  ADD COLUMN foto MEDIUMBLOB NULL,
  ADD COLUMN foto_version INT NOT NULL DEFAULT 0,
  ADD COLUMN asistencia_facial TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN asistencia_facial_en DATETIME NULL,
  ADD COLUMN descriptor_facial TEXT NULL,
  ADD COLUMN modelo_facial VARCHAR(50) NULL;

CREATE TABLE IF NOT EXISTS asistencias_personal (
  id INT NOT NULL AUTO_INCREMENT,
  usuario_id INT NOT NULL,
  entrada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  salida DATETIME NULL,
  metodo VARCHAR(20) NOT NULL DEFAULT 'Facial',
  PRIMARY KEY (id),
  KEY idx_asistencias_personal_usuario (usuario_id, entrada),
  KEY idx_asistencias_personal_entrada (entrada),
  CONSTRAINT fk_asistencias_personal_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
