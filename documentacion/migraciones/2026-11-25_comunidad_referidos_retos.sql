-- Comunidad (ideas innovadoras elegidas por el usuario el 25/11/2026):
-- 1. "Trae a tu amiga": cada socia tiene su código; si una amiga se inscribe con él y paga, las dos ganan días gratis
--    (los elige el panel). Si la socia que invitó no tiene una membresía vigente, los días quedan "a favor" (dias_regalo)
--    y se suman solos a su próxima membresía. Si el pago de la amiga se anula, los días se quitan.
-- 2. Rachas y retos: la racha son semanas seguidas con N visitas; los retos (los arma el panel) dan un cupón con código
--    que la socia ve en la app y recepción canjea una sola vez.
ALTER TABLE clientes ADD COLUMN codigo_referido varchar(12) DEFAULT NULL AFTER paleta,
  ADD COLUMN dias_regalo smallint(6) NOT NULL DEFAULT 0 AFTER codigo_referido,
  ADD UNIQUE KEY uq_clientes_codigo_referido (codigo_referido);

CREATE TABLE referidos (
  id int(11) NOT NULL AUTO_INCREMENT,
  referidora_id int(11) NOT NULL,
  referida_id int(11) NOT NULL,
  pago_id int(11) DEFAULT NULL,
  membresia_referida_id int(11) DEFAULT NULL,
  membresia_referidora_id int(11) DEFAULT NULL,
  dias_referidora smallint(6) NOT NULL DEFAULT 0,
  dias_referida smallint(6) NOT NULL DEFAULT 0,
  como enum('Membresia','A favor') DEFAULT NULL,
  estado enum('Pendiente','Otorgado','Anulado') NOT NULL DEFAULT 'Pendiente',
  creado_en datetime NOT NULL DEFAULT current_timestamp(),
  otorgado_en datetime DEFAULT NULL,
  anulado_en datetime DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_referidos_referida (referida_id),
  KEY idx_referidos_referidora (referidora_id),
  KEY idx_referidos_pago (pago_id),
  CONSTRAINT fk_referidos_referidora FOREIGN KEY (referidora_id) REFERENCES clientes (id),
  CONSTRAINT fk_referidos_referida FOREIGN KEY (referida_id) REFERENCES clientes (id),
  CONSTRAINT fk_referidos_pago FOREIGN KEY (pago_id) REFERENCES pagos (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE retos (
  id int(11) NOT NULL AUTO_INCREMENT,
  nombre varchar(100) NOT NULL,
  tipo enum('visitas_mes','racha_semanas','visitas_total') NOT NULL,
  meta smallint(6) NOT NULL,
  premio varchar(150) NOT NULL,
  dias_canje smallint(6) NOT NULL DEFAULT 30,
  estado enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  creado_en datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE premios_ganados (
  id int(11) NOT NULL AUTO_INCREMENT,
  cliente_id int(11) NOT NULL,
  reto_id int(11) NOT NULL,
  periodo varchar(20) NOT NULL,
  codigo varchar(10) NOT NULL,
  premio varchar(150) NOT NULL,
  estado enum('Disponible','Canjeado','Anulado') NOT NULL DEFAULT 'Disponible',
  ganado_en datetime NOT NULL DEFAULT current_timestamp(),
  vence date DEFAULT NULL,
  canjeado_en datetime DEFAULT NULL,
  canjeado_por int(11) DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_premios_codigo (codigo),
  UNIQUE KEY uq_premios_cliente_reto_periodo (cliente_id, reto_id, periodo),
  KEY fk_premios_reto (reto_id),
  KEY fk_premios_canjeado_por (canjeado_por),
  CONSTRAINT fk_premios_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id),
  CONSTRAINT fk_premios_reto FOREIGN KEY (reto_id) REFERENCES retos (id),
  CONSTRAINT fk_premios_canjeado_por FOREIGN KEY (canjeado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Retos de ejemplo, pausados: el gimnasio elige los premios reales y los activa en el panel (Comunidad)
INSERT INTO retos (nombre, tipo, meta, premio, dias_canje, estado) VALUES
  ('12 visitas en el mes', 'visitas_mes', 12, 'Shaker GIRL FIT', 30, 'Inactivo'),
  ('Racha de 4 semanas', 'racha_semanas', 4, '10% de descuento en la tienda', 30, 'Inactivo'),
  ('50 visitas', 'visitas_total', 50, 'Polo GIRL FIT', 60, 'Inactivo');

-- Módulo del panel "Comunidad" (invitaciones, retos y canje de premios): Admin y Recepcionista
INSERT INTO opciones (id, nombre, ruta, icono, estado) VALUES (26, 'Comunidad', 'comunidad', 'fas fa-heart', 'Activo');
INSERT INTO perfil_opciones (perfil_id, opcion_id) SELECT id, 26 FROM perfiles WHERE nombre IN ('Admin', 'Recepcionista');
