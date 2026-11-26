-- Notificaciones push de la app de las clientas (26/11/2026): cada celular con la app registra su token de Expo para
-- recibir avisos del servidor (clase nueva, clase cancelada o cambiada, pedido en camino o entregado, rutina nueva).
-- Una fila por celular y cuenta (un apoderado recibe los avisos de las menores a su cargo). Se borra de verdad al
-- salir de la app, al apagar los avisos o cuando Expo dice que el celular ya no existe (es un token, no un dato).
CREATE TABLE push_dispositivos (
  id int(11) NOT NULL AUTO_INCREMENT,
  cliente_id int(11) NOT NULL,
  token varchar(200) NOT NULL,
  plataforma varchar(20) DEFAULT NULL,
  creado_en datetime NOT NULL DEFAULT current_timestamp(),
  usado_en datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id),
  UNIQUE KEY uq_push_token_cliente (token, cliente_id),
  KEY idx_push_cliente (cliente_id),
  CONSTRAINT fk_push_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
