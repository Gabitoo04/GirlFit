-- Mi cuenta con contraseña: la clienta (o el apoderado de una menor) entra con su DNI o su correo y una
-- contraseña que crea ella misma. La primera vez (y si la olvida) confirma su identidad con un código al correo
-- registrado. Una fila por persona que ingresa (su documento), no por cuenta: un apoderado ve con la misma
-- contraseña a todas las menores a su cargo.
CREATE TABLE IF NOT EXISTS mi_cuenta_claves (
  id INT(11) NOT NULL AUTO_INCREMENT,
  documento VARCHAR(12) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  intentos_fallidos INT(11) NOT NULL DEFAULT 0,
  bloqueado_hasta DATETIME DEFAULT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cambiado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_mi_cuenta_claves_documento (documento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
