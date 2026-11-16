-- Fotos de progreso (antes / después) que la socia sube desde la app. Son privadas: SOLO las ve ella (ni la
-- entrenadora ni el panel tienen acceso). El archivo se guarda fuera de las carpetas públicas (FOTOS_PROGRESO_DIR)
-- y se entrega solo con su sesión. Al eliminar una foto se borra el archivo y la fila queda como 'Eliminada'.
CREATE TABLE IF NOT EXISTS `fotos_progreso` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `archivo` varchar(80) NOT NULL,
  `bytes` int(11) NOT NULL DEFAULT 0,
  `ancho` int(11) DEFAULT NULL,
  `alto` int(11) DEFAULT NULL,
  `estado` enum('Activa','Eliminada') NOT NULL DEFAULT 'Activa',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fotos_progreso_archivo` (`archivo`),
  KEY `idx_fotos_progreso_cliente` (`cliente_id`,`estado`),
  CONSTRAINT `fk_fotos_progreso_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
