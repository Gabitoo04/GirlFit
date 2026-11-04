-- Módulo Delivery con portal del repartidor (pedido del usuario, 04/11/2026):
-- - postulaciones_repartidor: el formulario "Trabaja con nosotros" de la web (se acepta o rechaza en el panel).
-- - repartidores: entran a su portal con su celular y un PIN de 4 dígitos (al inicio 1234: lo cambian al entrar).
--   Su última ubicación (la manda su celular mientras lleva un pedido) se guarda aquí; la ve solo la dueña del pedido.
-- - ventas: a quién se asignó (repartidor_id), cuándo quedó listo para recoger y el punto exacto en el mapa.
-- - opción del menú "Delivery" para Admin y Recepcionista.
CREATE TABLE IF NOT EXISTS postulaciones_repartidor (
  id INT(11) NOT NULL AUTO_INCREMENT,
  nombres VARCHAR(80) NOT NULL,
  apellidos VARCHAR(80) NOT NULL,
  dni VARCHAR(8) NOT NULL,
  celular VARCHAR(9) NOT NULL,
  vehiculo ENUM('Moto','Bicicleta','Auto','A pie') NOT NULL,
  placa VARCHAR(10) DEFAULT NULL,
  licencia VARCHAR(15) DEFAULT NULL,
  soat_vigente TINYINT(1) NOT NULL DEFAULT 0,
  distritos VARCHAR(300) NOT NULL,
  foto MEDIUMBLOB DEFAULT NULL,
  estado ENUM('Pendiente','Aceptada','Rechazada','Eliminada') NOT NULL DEFAULT 'Pendiente',
  motivo VARCHAR(200) DEFAULT NULL,
  revisado_por INT(11) DEFAULT NULL,
  revisado_en DATETIME DEFAULT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_postulaciones_estado (estado, creado_en),
  KEY idx_postulaciones_dni (dni),
  CONSTRAINT fk_postulaciones_revisado_por FOREIGN KEY (revisado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS repartidores (
  id INT(11) NOT NULL AUTO_INCREMENT,
  nombres VARCHAR(80) NOT NULL,
  apellidos VARCHAR(80) NOT NULL,
  dni VARCHAR(8) NOT NULL,
  celular VARCHAR(9) NOT NULL,
  vehiculo ENUM('Moto','Bicicleta','Auto','A pie') NOT NULL,
  placa VARCHAR(10) DEFAULT NULL,
  licencia VARCHAR(15) DEFAULT NULL,
  soat_vigente TINYINT(1) NOT NULL DEFAULT 0,
  distritos VARCHAR(300) NOT NULL,
  foto MEDIUMBLOB DEFAULT NULL,
  foto_version INT(11) NOT NULL DEFAULT 0,
  pin_hash VARCHAR(255) NOT NULL,
  pin_cambiado TINYINT(1) NOT NULL DEFAULT 0,
  pin_cambiado_en DATETIME DEFAULT NULL,
  intentos_fallidos INT(11) NOT NULL DEFAULT 0,
  bloqueado_hasta DATETIME DEFAULT NULL,
  ubicacion_lat DECIMAL(9,6) DEFAULT NULL,
  ubicacion_lng DECIMAL(9,6) DEFAULT NULL,
  ubicacion_en DATETIME DEFAULT NULL,
  estado ENUM('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  postulacion_id INT(11) DEFAULT NULL,
  creado_por INT(11) DEFAULT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_repartidores_dni (dni),
  UNIQUE KEY uq_repartidores_celular (celular),
  CONSTRAINT fk_repartidores_postulacion FOREIGN KEY (postulacion_id) REFERENCES postulaciones_repartidor (id) ON DELETE SET NULL,
  CONSTRAINT fk_repartidores_creado_por FOREIGN KEY (creado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE ventas
  ADD COLUMN repartidor_id INT(11) DEFAULT NULL AFTER repartidor,
  ADD COLUMN listo_en DATETIME DEFAULT NULL AFTER repartidor_id,
  ADD COLUMN listo_por INT(11) DEFAULT NULL AFTER listo_en,
  ADD COLUMN destino_lat DECIMAL(9,6) DEFAULT NULL AFTER celular_envio,
  ADD COLUMN destino_lng DECIMAL(9,6) DEFAULT NULL AFTER destino_lat,
  ADD KEY idx_ventas_repartidor (repartidor_id, entrega),
  ADD CONSTRAINT fk_ventas_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_ventas_listo_por FOREIGN KEY (listo_por) REFERENCES usuarios (id) ON DELETE SET NULL;

INSERT INTO opciones (id, nombre, ruta, icono, estado) VALUES (24, 'Delivery', 'delivery', 'fas fa-truck', 'Activo');
INSERT INTO perfil_opciones (perfil_id, opcion_id)
  SELECT id, 24 FROM perfiles WHERE nombre IN ('Admin', 'Recepcionista');
