-- Pedidos del 20/11/2026 (delivery y gastos del local):
--   1) Rendición del repartidor: el efectivo que cobra al entregar (contraentrega) lo tiene él hasta que lo entrega
--      en recepción. pagos.repartidor_id marca quién lo cobró; la caja suma ese efectivo recién el día de la
--      rendición (rendiciones_repartidor). pagos.rendicion_id = en qué rendición se entregó (Yape y tarjeta también,
--      para el historial del día). Los pagos anteriores quedan con NULL y la caja los cuenta como siempre.
--   2) Foto de la entrega: el repartidor toma una foto al entregar (obligatoria en su portal). La ve recepción en
--      Delivery y la clienta en Mi cuenta. Tabla aparte para que ventas siga liviana.
--   3) Gastos del local en Caja: luz, agua, alquiler, internet, sueldos... de cualquier fecha y pagados con efectivo
--      de la caja, Yape/Plin, transferencia o tarjeta. Solo "Efectivo de caja" resta del cierre. Foto del recibo
--      opcional en egresos_fotos.
CREATE TABLE IF NOT EXISTS rendiciones_repartidor (
  id INT(11) NOT NULL AUTO_INCREMENT,
  repartidor_id INT(11) NOT NULL,
  fecha DATE NOT NULL,
  pedidos INT(11) NOT NULL DEFAULT 0,
  yape_plin DECIMAL(10,2) NOT NULL DEFAULT 0,
  tarjeta DECIMAL(10,2) NOT NULL DEFAULT 0,
  efectivo_esperado DECIMAL(10,2) NOT NULL DEFAULT 0,
  efectivo_recibido DECIMAL(10,2) NOT NULL DEFAULT 0,
  diferencia DECIMAL(10,2) NOT NULL DEFAULT 0,
  observaciones VARCHAR(500) NULL,
  recibido_por INT(11) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_rendiciones_fecha (fecha),
  KEY idx_rendiciones_repartidor (repartidor_id, fecha),
  KEY fk_rendiciones_usuario (recibido_por),
  CONSTRAINT fk_rendiciones_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores (id),
  CONSTRAINT fk_rendiciones_usuario FOREIGN KEY (recibido_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE pagos ADD COLUMN repartidor_id INT(11) NULL DEFAULT NULL AFTER registrado_por;
ALTER TABLE pagos ADD COLUMN rendicion_id INT(11) NULL DEFAULT NULL AFTER repartidor_id;
ALTER TABLE pagos ADD KEY idx_pagos_rendicion (repartidor_id, rendicion_id);
ALTER TABLE pagos ADD CONSTRAINT fk_pagos_repartidor FOREIGN KEY (repartidor_id) REFERENCES repartidores (id) ON DELETE SET NULL;
ALTER TABLE pagos ADD CONSTRAINT fk_pagos_rendicion FOREIGN KEY (rendicion_id) REFERENCES rendiciones_repartidor (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS fotos_entrega (
  venta_id INT(11) NOT NULL,
  foto MEDIUMBLOB NOT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (venta_id),
  CONSTRAINT fk_fotos_entrega_venta FOREIGN KEY (venta_id) REFERENCES ventas (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE egresos_caja MODIFY categoria ENUM('Compra','Pago a proveedor','Retiro del dueño','Devolución a clienta',
  'Luz','Agua','Alquiler','Internet y teléfono','Sueldos','Mantenimiento','Pago a repartidor','Otro') NOT NULL DEFAULT 'Otro';
ALTER TABLE egresos_caja ADD COLUMN medio ENUM('Efectivo de caja','Yape/Plin','Transferencia','Tarjeta') NOT NULL DEFAULT 'Efectivo de caja' AFTER categoria;
ALTER TABLE egresos_caja ADD KEY idx_egresos_medio (medio, fecha, estado);

CREATE TABLE IF NOT EXISTS egresos_fotos (
  egreso_id INT(11) NOT NULL,
  foto MEDIUMBLOB NOT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (egreso_id),
  CONSTRAINT fk_egresos_fotos_egreso FOREIGN KEY (egreso_id) REFERENCES egresos_caja (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
