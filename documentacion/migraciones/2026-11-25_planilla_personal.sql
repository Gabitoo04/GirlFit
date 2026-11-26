-- Planilla del personal (pedido del usuario): los pagos al personal entran en los egresos del local y salen siempre en
-- efectivo de la caja (se restan del efectivo esperado del día, como los demás gastos). Formas de pago: sueldo mensual,
-- por quincena, por hora (con los turnos que ya registra el sistema) o por clase; además adelantos y bonos.
ALTER TABLE usuarios ADD COLUMN forma_pago enum('Mensual','Quincenal','Por hora','Por clase') DEFAULT NULL AFTER genero,
  ADD COLUMN sueldo decimal(10,2) DEFAULT NULL AFTER forma_pago,
  ADD COLUMN tarifa decimal(10,2) DEFAULT NULL AFTER sueldo;

-- Cada pago de planilla es un egreso (categoría Sueldos) con a quién, de qué tipo, de qué mes y cuántas horas o clases
ALTER TABLE egresos_caja ADD COLUMN usuario_id int(11) DEFAULT NULL AFTER motivo,
  ADD COLUMN tipo_planilla enum('Sueldo','Quincena','Horas','Clases','Adelanto','Bono') DEFAULT NULL AFTER usuario_id,
  ADD COLUMN periodo char(7) DEFAULT NULL AFTER tipo_planilla,
  ADD COLUMN cantidad decimal(8,2) DEFAULT NULL AFTER periodo,
  ADD KEY idx_egresos_planilla (usuario_id, periodo, estado),
  ADD CONSTRAINT fk_egresos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL;
