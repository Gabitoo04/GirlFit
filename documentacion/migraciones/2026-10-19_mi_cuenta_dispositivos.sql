-- =============================================
-- GIRL FIT - App de las clientas: mantener la sesión de "Mi cuenta" en el celular (19/10/2026)
-- =============================================
-- Al ingresar con "Mantener mi sesión en este dispositivo", el celular recibe un token (cookie httpOnly de 30 días,
-- renovable con el uso). Aquí solo se guarda su huella SHA-256: con la base no se puede entrar. Cada vez que se usa
-- se vuelven a buscar las cuentas con el documento y el contacto, así un cambio de correo o una baja lo invalida.
CREATE TABLE IF NOT EXISTS mi_cuenta_dispositivos (
  id INT NOT NULL AUTO_INCREMENT,
  token_hash CHAR(64) NOT NULL,
  documento VARCHAR(20) NOT NULL,
  contacto VARCHAR(150) NOT NULL,
  agente VARCHAR(200) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  usado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  vence_en DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_mi_cuenta_token (token_hash),
  KEY idx_mi_cuenta_documento (documento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
