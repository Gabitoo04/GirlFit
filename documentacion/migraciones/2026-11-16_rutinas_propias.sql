-- Rutinas que cada socia arma para sí misma desde la app (desde cero o copiando una plantilla del gimnasio).
-- Van aparte de la rutina que asigna la entrenadora (cliente_rutinas), que sigue siendo la oficial.
-- ejercicios: mismo formato que rutinas.ejercicios -> [{"diaSemana":1,"musculos":[{"nombre":"Pecho","ejercicios":["..."]}]}]
-- Eliminar = estado 'Eliminada' (borrado lógico).
CREATE TABLE IF NOT EXISTS `rutinas_propias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `nombre` varchar(60) NOT NULL,
  `ejercicios` text NOT NULL,
  `plantilla_id` int(11) DEFAULT NULL,
  `estado` enum('Activa','Eliminada') NOT NULL DEFAULT 'Activa',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `actualizado_en` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_rutinas_propias_cliente` (`cliente_id`,`estado`),
  KEY `fk_rutinas_propias_plantilla` (`plantilla_id`),
  CONSTRAINT `fk_rutinas_propias_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rutinas_propias_plantilla` FOREIGN KEY (`plantilla_id`) REFERENCES `rutinas` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
