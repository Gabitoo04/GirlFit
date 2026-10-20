-- =============================================
-- GIRL FIT - Centro de notificaciones del panel (19/10/2026)
-- =============================================
-- Avisos para el personal (campana junto a la foto): ventas y pagos web, stock bajo, membresías por vencer y
-- reclamos nuevos. Cada aviso exige un módulo (opcion): solo lo ve quien tiene ese permiso (el Admin, todos).
-- "clave" evita repetir el mismo aviso (por ejemplo, el stock bajo de un producto en el mismo día).
-- Leído / no leído es por persona. Borrado lógico (eliminado_en).
CREATE TABLE IF NOT EXISTS notificaciones (
  id INT NOT NULL AUTO_INCREMENT,
  tipo VARCHAR(30) NOT NULL,
  titulo VARCHAR(150) NOT NULL,
  detalle VARCHAR(255) NULL,
  enlace VARCHAR(80) NULL,
  opcion VARCHAR(50) NULL,
  clave VARCHAR(120) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  eliminado_en DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notificaciones_clave (clave),
  KEY idx_notificaciones_fecha (creado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notificaciones_leidas (
  notificacion_id INT NOT NULL,
  usuario_id INT NOT NULL,
  leida_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (notificacion_id, usuario_id),
  KEY fk_notif_leidas_usuario (usuario_id),
  CONSTRAINT fk_notif_leidas_notificacion FOREIGN KEY (notificacion_id) REFERENCES notificaciones (id) ON DELETE CASCADE,
  CONSTRAINT fk_notif_leidas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
