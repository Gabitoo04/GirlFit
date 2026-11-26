-- Género del personal (pedido del usuario): hay entrenadores y un recepcionista hombres. Con el género, el panel y la
-- app dicen "Entrenador" o "Entrenadora" según la persona (las clientas siguen en femenino: es un gimnasio de mujeres).
ALTER TABLE usuarios ADD COLUMN genero enum('Femenino','Masculino') NOT NULL DEFAULT 'Femenino' AFTER celular;
