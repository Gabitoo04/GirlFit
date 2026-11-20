-- "Mi perfil" de la app de clientas (pedido del usuario el 19/11/2026):
--   * Foto de perfil: la ve ella en su app y recepción en el panel. En una tabla aparte para que la tabla clientes
--     siga liviana. Al quitarla se borra la imagen (foto = NULL) y queda la marca quitada_en (borrado lógico).
--   * Paleta de colores de la app (rosa, lila, coral, menta, cielo, durazno); NULL = la de siempre (rosa).
--   * eliminado_en: la clienta eliminó su cuenta desde la app o la web (exigido por Google Play). Sus datos
--     personales se borran y la fila queda con estado 'Eliminado' para conservar pagos y notas de venta.
CREATE TABLE IF NOT EXISTS fotos_perfil (
  cliente_id INT(11) NOT NULL,
  foto MEDIUMBLOB NULL,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  quitada_en DATETIME NULL,
  PRIMARY KEY (cliente_id),
  CONSTRAINT fk_fotos_perfil_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE clientes ADD COLUMN paleta VARCHAR(20) NULL DEFAULT NULL AFTER nombre_verificado;
ALTER TABLE clientes ADD COLUMN eliminado_en DATETIME NULL DEFAULT NULL AFTER paleta;
