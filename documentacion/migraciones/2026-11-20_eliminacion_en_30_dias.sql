-- Eliminar la cuenta como en Facebook (pedido del usuario el 19/11/2026): al pedirlo, la cuenta queda desactivada
-- (estado 'Inactivo') y eliminacion_pedida_en guarda cuándo. Si vuelve a ingresar antes de 30 días, la recupera.
-- Pasados los 30 días, una tarea del servidor borra sus datos personales (eliminado_en) y la fila queda 'Eliminado':
-- si vuelve a registrarse con el mismo DNI o correo, es una cuenta nueva sin historial.
ALTER TABLE clientes ADD COLUMN eliminacion_pedida_en DATETIME NULL DEFAULT NULL AFTER paleta;
