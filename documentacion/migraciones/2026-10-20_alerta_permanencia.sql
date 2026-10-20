-- Alerta de permanencia: si la cámara vuelve a ver a una clienta que lleva más de 2 h 30 min dentro,
-- se le envía UN correo con la foto de ese momento. Esta columna evita repetirlo en la misma visita.
ALTER TABLE asistencias
  ADD COLUMN alerta_permanencia_en DATETIME DEFAULT NULL AFTER aviso_apoderado_en;
