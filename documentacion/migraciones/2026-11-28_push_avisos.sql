-- Recordatorio de vencimiento por notificación en la app (28/11/2026): 3 días antes y el día que vence la membresía.
-- Cada aviso automático se anota una sola vez por su clave (por ejemplo "vence:123:antes") para no repetirlo en cada
-- revisión horaria ni al reiniciar el servidor.
CREATE TABLE push_avisos (
  clave varchar(80) NOT NULL,
  cliente_id int(11) NOT NULL,
  enviado_en datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (clave),
  KEY idx_push_avisos_cliente (cliente_id),
  CONSTRAINT fk_push_avisos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
