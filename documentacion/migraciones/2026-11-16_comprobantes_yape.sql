-- Comprobantes de Yape que la socia sube desde la app para un pago pendiente (yapea al número del gimnasio y sube la
-- captura con el número de operación). Recepción lo revisa en Pagos: al aprobarlo el pago pasa a Pagado con Yape
-- (con su nota de venta NV-...), entra a la caja del día y se guarda el número de operación; al rechazarlo la socia
-- ve el motivo y puede subir otro. La captura se guarda fuera de las carpetas públicas (COMPROBANTES_YAPE_DIR).
CREATE TABLE IF NOT EXISTS `comprobantes_yape` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pago_id` int(11) NOT NULL,
  `cliente_id` int(11) NOT NULL,
  `archivo` varchar(80) NOT NULL,
  `operacion` varchar(40) NOT NULL,
  `estado` enum('En revisión','Aprobado','Rechazado') NOT NULL DEFAULT 'En revisión',
  `motivo` varchar(200) DEFAULT NULL,
  `revisado_por` int(11) DEFAULT NULL,
  `revisado_en` datetime DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_comprobantes_yape_archivo` (`archivo`),
  KEY `idx_comprobantes_yape_pago` (`pago_id`,`estado`),
  KEY `idx_comprobantes_yape_estado` (`estado`,`creado_en`),
  KEY `fk_comprobantes_yape_cliente` (`cliente_id`),
  KEY `fk_comprobantes_yape_usuario` (`revisado_por`),
  CONSTRAINT `fk_comprobantes_yape_pago` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`),
  CONSTRAINT `fk_comprobantes_yape_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comprobantes_yape_usuario` FOREIGN KEY (`revisado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
