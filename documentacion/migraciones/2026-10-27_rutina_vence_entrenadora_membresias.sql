-- =============================================
-- GIRL FIT - Fecha límite de las rutinas y entrenadoras según la membresía (27/10/2026)
-- =============================================
-- 1) cliente_rutinas.vence: hasta cuándo vale la rutina asignada (por defecto 1 mes). Al vencer, la clienta lo ve
--    en Mi cuenta y el personal recibe el aviso "Rutinas por renovar". "hasta" sigue siendo el día en que terminó.
--    Las rutinas activas que ya existían quedan con 30 días desde su inicio.
-- 2) entrenadora_membresias: qué membresías pueden elegir a cada entrenadora desde la web. Sin filas = todas.

ALTER TABLE cliente_rutinas
  ADD COLUMN IF NOT EXISTS vence DATE NULL AFTER hasta,
  ADD KEY IF NOT EXISTS idx_cliente_rutinas_vence (estado, vence);
UPDATE cliente_rutinas SET vence = desde + INTERVAL 30 DAY WHERE vence IS NULL AND estado = 'Activa';

CREATE TABLE IF NOT EXISTS entrenadora_membresias (
  entrenadora_id INT NOT NULL,
  membresia_id INT NOT NULL,
  PRIMARY KEY (entrenadora_id, membresia_id),
  KEY fk_entrenadora_membresias_membresia (membresia_id),
  CONSTRAINT fk_entrenadora_membresias_entrenadora FOREIGN KEY (entrenadora_id) REFERENCES entrenadoras (id) ON DELETE CASCADE,
  CONSTRAINT fk_entrenadora_membresias_membresia FOREIGN KEY (membresia_id) REFERENCES membresias (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
