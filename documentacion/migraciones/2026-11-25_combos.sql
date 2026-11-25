-- Combos con descuento (pedido del docente): "creatina + guantes = total - oferta". Un combo junta productos (con su
-- cantidad) y un descuento en soles; si el carrito los trae, el descuento sale solo (una vez por combo completo) en
-- la web, la app y el carrito del panel. Eliminar = estado 'Eliminado' (borrado lógico).
CREATE TABLE combos (
  id int(11) NOT NULL AUTO_INCREMENT,
  nombre varchar(100) NOT NULL,
  descuento decimal(10,2) NOT NULL,
  vigente_hasta date DEFAULT NULL,
  estado enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  creado_por int(11) DEFAULT NULL,
  creado_en datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id),
  KEY idx_combos_estado (estado),
  CONSTRAINT fk_combos_creado_por FOREIGN KEY (creado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE combos_productos (
  combo_id int(11) NOT NULL,
  producto_id int(11) NOT NULL,
  cantidad tinyint(4) NOT NULL DEFAULT 1,
  PRIMARY KEY (combo_id, producto_id),
  KEY fk_combos_productos_producto (producto_id),
  CONSTRAINT fk_combos_productos_combo FOREIGN KEY (combo_id) REFERENCES combos (id) ON DELETE CASCADE,
  CONSTRAINT fk_combos_productos_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Lo que se descontó por combos en cada venta (y en cada línea, para que Reportes → Productos vendidos cuadre)
ALTER TABLE ventas ADD COLUMN descuento_combo decimal(10,2) NOT NULL DEFAULT 0.00 AFTER costo_envio,
  ADD COLUMN combos_texto varchar(255) DEFAULT NULL AFTER descuento_combo;
ALTER TABLE ventas_detalle ADD COLUMN descuento_combo decimal(10,2) NOT NULL DEFAULT 0.00 AFTER descuento_socia;
