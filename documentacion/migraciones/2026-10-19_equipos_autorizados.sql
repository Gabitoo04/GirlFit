-- =============================================
-- GIRL FIT - Equipos autorizados para el panel del personal (19/10/2026)
-- =============================================
-- Desde internet (túnel) cualquiera ve la web, la app y Mi cuenta, pero el panel (login, pantallas y API interna)
-- solo responde en la laptop del gimnasio o en equipos autorizados. El admin genera un código de un solo uso
-- (15 min); en el equipo nuevo se escribe en /equipo y queda autorizado con una cookie. Solo se guardan huellas
-- SHA-256 del código y del token. Revocar un equipo lo bloquea al instante.
CREATE TABLE IF NOT EXISTS equipos_autorizados (
  id INT NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(80) NOT NULL,
  estado ENUM('Pendiente','Activo','Revocado') NOT NULL DEFAULT 'Pendiente',
  codigo_hash CHAR(64) NULL,
  codigo_vence DATETIME NULL,
  token_hash CHAR(64) NULL,
  creado_por INT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  activado_en DATETIME NULL,
  usado_en DATETIME NULL,
  ip VARCHAR(45) NULL,
  agente VARCHAR(200) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_equipos_token (token_hash),
  KEY idx_equipos_codigo (codigo_hash),
  CONSTRAINT fk_equipos_usuario FOREIGN KEY (creado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
