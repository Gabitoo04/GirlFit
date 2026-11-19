-- Condiciones para repartidores: al postular en la web deben aceptar el texto que el gimnasio escribe en
-- Delivery -> Configuración. Se guarda una copia exacta del texto que aceptó y cuándo, por si luego se cambia.
ALTER TABLE postulaciones_repartidor
  ADD COLUMN condiciones_aceptadas TEXT DEFAULT NULL AFTER foto,
  ADD COLUMN condiciones_aceptadas_en DATETIME DEFAULT NULL AFTER condiciones_aceptadas;
