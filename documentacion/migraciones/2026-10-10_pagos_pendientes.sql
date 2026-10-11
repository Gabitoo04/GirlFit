-- =============================================
-- GIRL FIT - Pagos en línea pendientes y notificación de Mercado Pago (10/10/2026)
-- =============================================
-- Un pago que Mercado Pago deja "en revisión" ya no se cancela: queda Pendiente con los datos de la
-- compra (pendiente_tipo / pendiente_datos) y se registra cuando Mercado Pago lo aprueba
-- (notificación /api/publico/webhooks/mercadopago o revisión automática cada 10 minutos).
-- No modifica filas existentes.
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

ALTER TABLE transacciones_pasarela
  MODIFY estado enum('Aprobado','Rechazado','Reembolsado','Pendiente') NOT NULL,
  ADD COLUMN pendiente_tipo varchar(20) DEFAULT NULL COMMENT 'inscripcion | renovacion | pedido' AFTER mensaje,
  ADD COLUMN pendiente_datos text DEFAULT NULL COMMENT 'Datos para registrar la compra al aprobarse (se borran al resolverse)' AFTER pendiente_tipo,
  ADD COLUMN resuelto_en datetime DEFAULT NULL AFTER reembolsado_en,
  ADD INDEX idx_transacciones_estado (estado);
