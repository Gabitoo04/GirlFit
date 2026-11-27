-- Membresías (26/11/2026): el dueño a veces tiene promociones solo para el local.
--   en_web: 1 = se vende también en la página web y en la app; 0 = solo en recepción.
--   recomendada: la que la web destaca como RECOMENDADA (una sola; sin ninguna marcada, la web elige la más elegida).
ALTER TABLE membresias
  ADD COLUMN en_web tinyint(1) NOT NULL DEFAULT 1 AFTER beneficios,
  ADD COLUMN recomendada tinyint(1) NOT NULL DEFAULT 0 AFTER en_web;
