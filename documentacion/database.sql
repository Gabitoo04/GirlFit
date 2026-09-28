-- =============================================
-- GIRL FIT - Script de Base de Datos V3.0
-- Ejecutar en phpMyAdmin (XAMPP)
-- =============================================

DROP DATABASE IF EXISTS girlfit_db;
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
  dni VARCHAR(20) UNIQUE,
  celular VARCHAR(20),
  perfil ENUM('Admin', 'Entrenadora', 'Recepcionista') NOT NULL DEFAULT 'Recepcionista',
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo',
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;


-- TABLA: clientes (Módulo CRM)
CREATE TABLE IF NOT EXISTS clientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  documento VARCHAR(20) UNIQUE,
  nombre VARCHAR(150) NOT NULL,
  telefono VARCHAR(20),
  correo VARCHAR(150) UNIQUE,
  direccion VARCHAR(255),
  biometria ENUM('Ninguno', 'Facial', 'Huella', 'Ambos') DEFAULT 'Ninguno',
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
  presentacion ENUM('Caja', 'Unidad', 'Pote') DEFAULT 'Unidad',
  precio_oferta DECIMAL(10,2) NULL,
  imagen LONGTEXT,
  categoria ENUM('Suplementos', 'Ropa Deportiva', 'Accesorios', 'Bebidas', 'Snacks', 'Otro') NOT NULL DEFAULT 'Suplementos',
  precio DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  imagenes_extra JSON,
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
CREATE TABLE IF NOT EXISTS clientes_membresias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  tipo ENUM('Plan interdiario', 'Mensualidad', 'Plan 2 meses', 'Plan 3 meses') NOT NULL DEFAULT 'Mensualidad',
  precio DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  fecha_inicio DATE NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  estado ENUM('Activa', 'Vencida', 'Cancelada') NOT NULL DEFAULT 'Activa',
  observaciones TEXT,
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: pagos
CREATE TABLE IF NOT EXISTS pagos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  membresia_id INT,
  concepto VARCHAR(200) NOT NULL,
  monto DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  metodo_pago ENUM('Efectivo', 'Yape', 'POS') NOT NULL DEFAULT 'Efectivo',
  estado ENUM('Pagado', 'Pendiente', 'Cancelado') NOT NULL DEFAULT 'Pagado',
  comprobante VARCHAR(100),
  fecha_pago DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
  FOREIGN KEY (membresia_id) REFERENCES clientes_membresias(id) ON DELETE SET NULL
) ENGINE=InnoDB;


-- TABLA: ventas
CREATE TABLE IF NOT EXISTS ventas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  pago_id INT,
  total DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  fecha_venta DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
  FOREIGN KEY (pago_id) REFERENCES pagos(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- TABLA: ventas_detalle
CREATE TABLE IF NOT EXISTS ventas_detalle (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad INT NOT NULL,
  precio_unitario DECIMAL(10,2) NOT NULL,
  subtotal DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE,
  FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: asistencias
CREATE TABLE IF NOT EXISTS asistencias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metodo_ingreso ENUM('Manual', 'Biometrico') NOT NULL DEFAULT 'Biometrico',
  estado ENUM('Aprobado', 'Denegado') NOT NULL DEFAULT 'Aprobado',
  notas VARCHAR(255),
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: codigos_recuperacion
CREATE TABLE IF NOT EXISTS codigos_recuperacion (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  codigo VARCHAR(6) NOT NULL,
  expira_en DATETIME NOT NULL,
  usado TINYINT(1) NOT NULL DEFAULT 0,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: log_ingresos
CREATE TABLE IF NOT EXISTS log_ingresos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  fecha_ingreso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: credenciales_biometricas
CREATE TABLE IF NOT EXISTS credenciales_biometricas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  credential_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INT NOT NULL DEFAULT 0,
  transports VARCHAR(100),
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: bitacora
CREATE TABLE IF NOT EXISTS bitacora (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT,
  accion VARCHAR(50) NOT NULL,
  descripcion TEXT,
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
) ENGINE=InnoDB;


-- TABLA: patrones_faciales
CREATE TABLE IF NOT EXISTS patrones_faciales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  descriptor_json TEXT NOT NULL,
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- TABLA: asistencias
CREATE TABLE IF NOT EXISTS asistencias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  estado ENUM('Ingreso Exitoso', 'Denegado por Membresia') NOT NULL DEFAULT 'Ingreso Exitoso',
  observaciones VARCHAR(255),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =============================================
-- DATOS INICIALES
-- =============================================
INSERT IGNORE INTO perfiles (nombre, permisos, estado) VALUES
  ('Admin', 'Acceso total al sistema', 'Activo'),
  ('Cliente', 'Ver rutinas y perfil propio', 'Activo'),
  ('Entrenadora', 'Gestionar rutinas y usuarios', 'Activo'),
  ('Recepcionista', 'Gestionar membresías y pagos', 'Activo');

-- Membresías de ejemplo
INSERT IGNORE INTO membresias (usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES
  (2, 'Mensualidad', 100.00, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 30 DAY), 'Activa'),
  (3, 'Plan 3 meses', 260.00, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 90 DAY), 'Activa');

-- Pagos de ejemplo
INSERT IGNORE INTO pagos (usuario_id, membresia_id, concepto, monto, metodo_pago, estado) VALUES
  (2, 1, 'Mensualidad - Septiembre 2026', 100.00, 'Yape', 'Pagado'),
  (3, 2, 'Plan 3 meses - Sep-Nov 2026', 260.00, 'POS', 'Pagado');

-- Log de ingresos de ejemplo
INSERT IGNORE INTO log_ingresos (usuario_id, fecha_ingreso) VALUES
  (1, DATE_SUB(NOW(), INTERVAL 0 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 0 DAY)),
  (3, DATE_SUB(NOW(), INTERVAL 1 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 1 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 6 DAY));

-- TABLA: credenciales_huella_clientes
CREATE TABLE IF NOT EXISTS credenciales_huella_clientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  credential_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INT NOT NULL DEFAULT 0,
  transports VARCHAR(100),
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
) ENGINE=InnoDB;
