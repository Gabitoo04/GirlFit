-- =============================================
-- GIRL FIT - Limpieza y corrección del esquema (PROPUESTA)
-- =============================================
-- Revisar cada bloque antes de ejecutar. Hacer respaldo antes:
--   mysqldump -u root girlfit_db > backups/girlfit_db_antes_limpieza.sql
-- Los bloques son independientes: se puede omitir el que no se quiera aplicar.

USE girlfit_db;

-- ---------------------------------------------
-- 1. Tablas que ya no se usan
-- ---------------------------------------------
-- Login biométrico del STAFF (desactivado). 2 filas de prueba, sin FK.
-- Las huellas de CLIENTES están en credenciales_huella_clientes (esa se queda).
DROP TABLE IF EXISTS credenciales_biometricas;

-- Galería antigua de productos: ningún código la usa y sus 2 imágenes
-- ya están copiadas en productos.imagenes (verificado).
DROP TABLE IF EXISTS producto_imagenes;

-- ---------------------------------------------
-- 2. Columnas sin uso
-- ---------------------------------------------
ALTER TABLE productos DROP COLUMN imagenes_extra;  -- siempre NULL, se usa "imagenes"
ALTER TABLE clientes  DROP COLUMN biometria;       -- se calcula desde patrones_faciales / credenciales_huella_clientes

-- ---------------------------------------------
-- 3. Índices UNIQUE duplicados (creados por sequelize.sync)
-- ---------------------------------------------
ALTER TABLE clientes DROP INDEX documento_2, DROP INDEX correo_2;
ALTER TABLE usuarios DROP INDEX correo_2;
ALTER TABLE perfiles DROP INDEX nombre_2;

-- ---------------------------------------------
-- 4. Perfiles: usuarios.perfil era un ENUM fijo (Admin/Entrenadora/Recepcionista),
--    así que un perfil nuevo creado desde el frontend NO se podía asignar a nadie.
--    Pasa a texto con FK a perfiles.nombre: renombrar un perfil actualiza a sus usuarios.
-- ---------------------------------------------
ALTER TABLE usuarios MODIFY perfil VARCHAR(100) NOT NULL DEFAULT 'Recepcionista';
ALTER TABLE usuarios ADD CONSTRAINT fk_usuarios_perfil
  FOREIGN KEY (perfil) REFERENCES perfiles(nombre) ON UPDATE CASCADE;

-- Perfil "Cliente": heredado de cuando las clientas tenían login. Sin usuarios ni módulos.
UPDATE perfiles SET estado = 'Eliminado' WHERE nombre = 'Cliente';

-- Módulo "Actividad" existe en el sidebar pero no en opciones (nadie salvo Admin podía verlo)
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Actividad', 'actividad', 'fas fa-list-alt', 'Activo'
WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'actividad');

-- ---------------------------------------------
-- 5. Fechas sin valor por defecto (los INSERT sin fecha quedaban en NULL)
-- ---------------------------------------------
ALTER TABLE pagos               MODIFY fecha_pago     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE clientes            MODIFY fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE clientes_membresias MODIFY fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE usuarios            MODIFY fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE perfiles            MODIFY fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- ---------------------------------------------
-- 6. Proteger el historial contable
--    Hoy, borrar físicamente un producto o un cliente BORRA en cascada sus ventas,
--    pagos y asistencias. El sistema usa borrado lógico (estado = 'Eliminado'),
--    así que se cambia a RESTRICT para que un DELETE accidental no destruya registros.
-- ---------------------------------------------
-- MariaDB no permite borrar y recrear una FK con el mismo nombre en una sola sentencia
-- (error 1005 / errno 121): por eso van en dos ALTER separados.
ALTER TABLE ventas_detalle DROP FOREIGN KEY ventas_detalle_ibfk_2;
ALTER TABLE ventas_detalle ADD CONSTRAINT ventas_detalle_ibfk_2 FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE RESTRICT;
ALTER TABLE ventas DROP FOREIGN KEY fk_ventas_cliente;
ALTER TABLE ventas ADD CONSTRAINT fk_ventas_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE RESTRICT;
ALTER TABLE pagos DROP FOREIGN KEY pagos_ibfk_3;
ALTER TABLE pagos ADD CONSTRAINT pagos_ibfk_3 FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE asistencias DROP FOREIGN KEY asistencias_ibfk_1;
ALTER TABLE asistencias ADD CONSTRAINT asistencias_ibfk_1 FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE RESTRICT;
ALTER TABLE clientes_membresias DROP FOREIGN KEY clientes_membresias_ibfk_1;
ALTER TABLE clientes_membresias ADD CONSTRAINT clientes_membresias_ibfk_1 FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------
-- 7. Modo estricto (recomendado; se configura en my.ini de XAMPP, sección [mysqld]):
--    sql_mode = "STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION"
--    Sin esto, un valor inválido en un ENUM se guarda como '' en silencio.
-- ---------------------------------------------
