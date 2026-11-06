-- =============================================
-- GIRL FIT - Membresías repetidas (06/11/2026)
-- =============================================
-- Había clientas con la misma membresía registrada varias veces (mismo tipo y mismas fechas), por ejemplo al
-- borrarla y volver a inscribirla en el mismo momento. Eso confundía su historial ("Membresías que tuvo").
-- Borrado lógico: la repetida apunta a la que se conserva (la primera), queda cancelada y se oculta del historial
-- y de las listas. No se borra nada; sus pagos siguen como estaban.
ALTER TABLE clientes_membresias ADD COLUMN duplicada_de INT DEFAULT NULL AFTER observaciones;
ALTER TABLE clientes_membresias ADD KEY idx_cm_duplicada (duplicada_de);

UPDATE clientes_membresias d
  JOIN (SELECT MIN(id) AS id, cliente_id, tipo, fecha_inicio, fecha_vencimiento
          FROM clientes_membresias
         GROUP BY cliente_id, tipo, fecha_inicio, fecha_vencimiento HAVING COUNT(*) > 1) k
    ON k.cliente_id = d.cliente_id AND k.tipo = d.tipo AND k.fecha_inicio = d.fecha_inicio
   AND k.fecha_vencimiento = d.fecha_vencimiento AND d.id > k.id
   SET d.duplicada_de = k.id,
       d.estado = 'Cancelada',
       d.observaciones = CONCAT(IFNULL(CONCAT(d.observaciones, ' | '), ''), 'Repetida de la membresía #', k.id, ': se oculta del historial');
