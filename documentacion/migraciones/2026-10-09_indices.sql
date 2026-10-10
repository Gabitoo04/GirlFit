-- =============================================
-- GIRL FIT - Índices para las búsquedas más frecuentes (09/10/2026)
-- =============================================
-- No cambia datos: acelera reportes, caja, avisos de vencimiento, asistencias y auditoría cuando
-- las tablas crezcan (miles de pagos y asistencias).
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE asistencias
  ADD INDEX idx_asistencias_fecha (fecha_hora),
  ADD INDEX idx_asistencias_cliente_fecha (cliente_id, fecha_hora);

ALTER TABLE clientes_membresias
  ADD INDEX idx_membresias_estado_vence (estado, fecha_vencimiento),
  ADD INDEX idx_membresias_cliente_estado_vence (cliente_id, estado, fecha_vencimiento);

ALTER TABLE pagos ADD INDEX idx_pagos_estado_fecha (estado, fecha_pago);

ALTER TABLE ventas ADD INDEX idx_ventas_entrega_fecha (entrega, fecha_venta);

ALTER TABLE transacciones_pasarela ADD INDEX idx_transacciones_creado (creado_en);
