-- =============================================
-- GIRL FIT - Clases grupales con reservas (15/10/2026)
-- =============================================
-- clases: horario semanal (por ejemplo, Baile los lunes 19:00, 20 cupos), con su entrenadora y sede.
-- reservas_clases: reserva de una clienta para una fecha concreta. Si la clase está llena queda "En espera";
--   al cancelar una reserva, sube la primera de la lista de espera. Las reservas no se borran: se cancelan.
-- Permiso del módulo "Clases" para Admin y Recepcionista (ajustable en Perfiles).
-- Solo agrega tablas y el permiso: no cambia ni borra datos existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

CREATE TABLE IF NOT EXISTS clases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  descripcion VARCHAR(300) NULL,
  entrenadora_id INT NULL,
  sede_id INT NULL,
  dia_semana TINYINT NOT NULL,
  hora_inicio TIME NOT NULL,
  duracion_min SMALLINT NOT NULL DEFAULT 60,
  cupos SMALLINT NOT NULL DEFAULT 20,
  estado ENUM('Activa', 'Inactiva', 'Eliminada') NOT NULL DEFAULT 'Activa',
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_clases_dia (dia_semana, estado),
  CONSTRAINT fk_clases_entrenadora FOREIGN KEY (entrenadora_id) REFERENCES entrenadoras (id) ON DELETE SET NULL,
  CONSTRAINT fk_clases_sede FOREIGN KEY (sede_id) REFERENCES sedes (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reservas_clases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  clase_id INT NOT NULL,
  cliente_id INT NOT NULL,
  fecha DATE NOT NULL,
  estado ENUM('Reservada', 'En espera', 'Cancelada') NOT NULL DEFAULT 'Reservada',
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelado_en DATETIME NULL,
  UNIQUE KEY uq_reserva (clase_id, cliente_id, fecha),
  KEY idx_reserva_sesion (clase_id, fecha, estado),
  KEY idx_reserva_cliente (cliente_id, fecha),
  CONSTRAINT fk_reserva_clase FOREIGN KEY (clase_id) REFERENCES clases (id),
  CONSTRAINT fk_reserva_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Clases', 'clases', 'fas fa-calendar-alt', 'Activo' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'clases');
INSERT IGNORE INTO perfil_opciones (perfil_id, opcion_id)
SELECT p.id, o.id FROM perfiles p JOIN opciones o ON o.ruta = 'clases' WHERE p.nombre IN ('Admin', 'Recepcionista');
