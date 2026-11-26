-- Rutina según el ciclo menstrual (idea para atraer socias): la socia anota en la app o en Mi cuenta cuándo le llega
-- el periodo y la rutina le sugiere la intensidad de cada fase. Son datos de salud: solo los ve ella (el panel no los
-- muestra) y si deja de usarlo se borran de verdad, como la biometría.
CREATE TABLE ciclo_menstrual (
  cliente_id int(11) NOT NULL,
  duracion_ciclo tinyint(3) unsigned NOT NULL DEFAULT 28,
  duracion_periodo tinyint(3) unsigned NOT NULL DEFAULT 5,
  creado_en datetime NOT NULL DEFAULT current_timestamp(),
  actualizado_en datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (cliente_id),
  CONSTRAINT fk_ciclo_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ciclo_periodos (
  id int(11) NOT NULL AUTO_INCREMENT,
  cliente_id int(11) NOT NULL,
  inicio date NOT NULL,
  creado_en datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ciclo_periodo (cliente_id, inicio),
  CONSTRAINT fk_ciclo_periodo_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
