-- =============================================
-- GIRL FIT - Registro de entrenamientos (15/10/2026)
-- =============================================
-- La clienta marca en "Mi cuenta" que hizo su entrenamiento del día y cuánto duró: se usa para su progreso
-- (entrenamientos del mes, racha y gráfico semanal). Una fila por clienta y día. El peso para estimar
-- calorías NO se guarda aquí: queda solo en su dispositivo.
-- Solo agrega una tabla: no cambia ni borra datos existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

CREATE TABLE IF NOT EXISTS entrenamientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  fecha DATE NOT NULL,
  minutos SMALLINT NOT NULL,
  rutina_id INT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_entrenamiento_dia (cliente_id, fecha),
  CONSTRAINT fk_entrenamiento_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id),
  CONSTRAINT fk_entrenamiento_rutina FOREIGN KEY (rutina_id) REFERENCES rutinas (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
