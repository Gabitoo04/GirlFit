-- Pase de invitada (idea innovadora del 25/11/2026): quien no es socia pide en la web un día gratis (con su correo
-- verificado, una vez por DNI, correo y celular). Recepción la busca por DNI y marca su ingreso ese día. Al día
-- siguiente le llega un correo con un descuento para inscribirse en las siguientes 48 horas (monto del panel).
CREATE TABLE pases_invitada (
  id int(11) NOT NULL AUTO_INCREMENT,
  documento varchar(12) NOT NULL,
  nombre varchar(150) NOT NULL,
  telefono varchar(15) NOT NULL,
  correo varchar(150) NOT NULL,
  fecha_visita date NOT NULL,
  estado enum('Reservado','Usado','Vencido','Cancelado') NOT NULL DEFAULT 'Reservado',
  usado_en datetime DEFAULT NULL,
  usado_por int(11) DEFAULT NULL,
  descuento decimal(10,2) DEFAULT NULL,
  oferta_enviada_en datetime DEFAULT NULL,
  oferta_hasta datetime DEFAULT NULL,
  cliente_id int(11) DEFAULT NULL,
  pago_id int(11) DEFAULT NULL,
  creado_en datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id),
  UNIQUE KEY uq_pases_documento (documento),
  UNIQUE KEY uq_pases_correo (correo),
  UNIQUE KEY uq_pases_telefono (telefono),
  KEY idx_pases_visita (fecha_visita, estado),
  KEY fk_pases_usado_por (usado_por),
  KEY fk_pases_cliente (cliente_id),
  CONSTRAINT fk_pases_usado_por FOREIGN KEY (usado_por) REFERENCES usuarios (id) ON DELETE SET NULL,
  CONSTRAINT fk_pases_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
