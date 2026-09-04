-- =============================================
-- GIRL FIT - Script de Base de Datos V3.0
-- Ejecutar en phpMyAdmin (XAMPP)
-- =============================================

CREATE DATABASE IF NOT EXISTS girlfit_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE girlfit_db;

-- TABLA: usuarios
CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  correo VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  perfil ENUM('Admin', 'Cliente', 'Entrenadora', 'Recepcionista') NOT NULL DEFAULT 'Cliente',
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo',
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- TABLA: perfiles
CREATE TABLE IF NOT EXISTS perfiles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL UNIQUE,
  permisos TEXT,
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo'
) ENGINE=InnoDB;

-- TABLA: productos
CREATE TABLE IF NOT EXISTS productos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  presentacion VARCHAR(150),
  categoria ENUM('Suplementos', 'Ropa Deportiva', 'Accesorios', 'Bebidas', 'Snacks', 'Otro') NOT NULL DEFAULT 'Suplementos',
  precio DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  stock INT NOT NULL DEFAULT 0,
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo'
) ENGINE=InnoDB;

-- TABLA: rutinas
CREATE TABLE IF NOT EXISTS rutinas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  dias_semana VARCHAR(200),
  grupos_musculares VARCHAR(300),
  ejercicios TEXT,
  estado ENUM('Activa', 'Inactiva', 'Eliminada') NOT NULL DEFAULT 'Activa'
) ENGINE=InnoDB;

-- TABLA: membresias
CREATE TABLE IF NOT EXISTS membresias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  tipo ENUM('Mensual', 'Trimestral', 'Semestral', 'Anual') NOT NULL DEFAULT 'Mensual',
  precio DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  fecha_inicio DATE NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  estado ENUM('Activa', 'Vencida', 'Cancelada') NOT NULL DEFAULT 'Activa',
  observaciones TEXT,
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: pagos
CREATE TABLE IF NOT EXISTS pagos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  membresia_id INT,
  concepto VARCHAR(200) NOT NULL,
  monto DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  metodo_pago ENUM('Efectivo', 'Yape', 'Plin', 'Transferencia', 'Tarjeta') NOT NULL DEFAULT 'Efectivo',
  estado ENUM('Pagado', 'Pendiente', 'Cancelado') NOT NULL DEFAULT 'Pagado',
  comprobante VARCHAR(100),
  fecha_pago DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  FOREIGN KEY (membresia_id) REFERENCES membresias(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- TABLA: codigos_recuperacion
CREATE TABLE IF NOT EXISTS codigos_recuperacion (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  codigo VARCHAR(6) NOT NULL,
  expira_en DATETIME NOT NULL,
  usado TINYINT(1) NOT NULL DEFAULT 0,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: log_ingresos
CREATE TABLE IF NOT EXISTS log_ingresos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  fecha_ingreso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: credenciales_biometricas
CREATE TABLE IF NOT EXISTS credenciales_biometricas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  credential_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INT NOT NULL DEFAULT 0,
  transports VARCHAR(100),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: bitacora
CREATE TABLE IF NOT EXISTS bitacora (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT,
  accion VARCHAR(50) NOT NULL,
  descripcion TEXT,
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- =============================================
-- DATOS INICIALES
-- =============================================
INSERT IGNORE INTO perfiles (nombre, permisos, estado) VALUES
  ('Admin', 'Acceso total al sistema', 'Activo'),
  ('Cliente', 'Ver rutinas y perfil propio', 'Activo'),
  ('Entrenadora', 'Gestionar rutinas y usuarios', 'Activo'),
  ('Recepcionista', 'Gestionar membresías y pagos', 'Activo');

INSERT IGNORE INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES
  ('Administradora GIRL FIT', 'admin@girlfit.com',
   '$2a$10$LN4U0RIhgTnaLnSWyExgI.HSz3wrguE5Gwzqx3qf08nc4XKSsKnz2',
   'Admin', 'Activo'),
  ('María Fernanda López', 'maria.l@email.com',
   '$2a$10$HNIXIKmhRZ/dh.FItqQUEe647TiFHhe4la1A0lignZkzMSwtwKoEq',
   'Cliente', 'Activo'),
  ('Ana García', 'ana.g@email.com',
   '$2a$10$IdrD7Adnv2/2.i.Hd.jKleqQsPpJomlwrm2EXRzfZld8zJB5AK6cq',
   'Entrenadora', 'Activo');

-- Membresías de ejemplo
INSERT IGNORE INTO membresias (usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES
  (2, 'Mensual', 80.00, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 30 DAY), 'Activa'),
  (3, 'Trimestral', 200.00, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 90 DAY), 'Activa');

-- Pagos de ejemplo
INSERT IGNORE INTO pagos (usuario_id, membresia_id, concepto, monto, metodo_pago, estado) VALUES
  (2, 1, 'Membresía Mensual - Septiembre 2026', 80.00, 'Yape', 'Pagado'),
  (3, 2, 'Membresía Trimestral - Sep-Nov 2026', 200.00, 'Transferencia', 'Pagado');

-- Log de ingresos de ejemplo
INSERT INTO log_ingresos (usuario_id, fecha_ingreso) VALUES
  (1, DATE_SUB(NOW(), INTERVAL 0 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 0 DAY)),
  (3, DATE_SUB(NOW(), INTERVAL 1 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 1 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 6 DAY));
