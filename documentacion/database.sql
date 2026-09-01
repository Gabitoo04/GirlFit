-- =============================================
-- GIRL FIT - Script de Base de Datos
-- Ejecutar en phpMyAdmin (XAMPP)
-- =============================================

-- Crear la base de datos
CREATE DATABASE IF NOT EXISTS girlfit_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE girlfit_db;

-- =============================================
-- TABLA: usuarios
-- =============================================
CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  correo VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  perfil ENUM('Admin', 'Cliente', 'Entrenadora') NOT NULL DEFAULT 'Cliente',
  estado ENUM('Activo', 'Inactivo') NOT NULL DEFAULT 'Activo',
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- =============================================
-- TABLA: codigos_recuperacion
-- =============================================
CREATE TABLE IF NOT EXISTS codigos_recuperacion (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  codigo VARCHAR(6) NOT NULL,
  expira_en DATETIME NOT NULL,
  usado TINYINT(1) NOT NULL DEFAULT 0,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =============================================
-- TABLA: log_ingresos
-- =============================================
CREATE TABLE IF NOT EXISTS log_ingresos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  fecha_ingreso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =============================================
-- DATOS DE PRUEBA
-- Contraseñas hasheadas con bcrypt (10 rounds):
--   admin123  -> $2a$10$8K1p/a0dR1xqM8K3wL5VCOJzGSN1Q4X9ZsKj8rN6d0IqXvMhG7XHa
--   maria123  -> $2a$10$N7wV5s3oP1tY4fK8gR2vXeH3nJ6mL9qW0bD4cA5xZ7uI1jE8kF3Gy
--   ana123    -> $2a$10$P2qR7sT8uV3wX4yZ5aB6cD9eF0gH1iJ2kL3mN4oP5qR6sT7uV8wXy
-- =============================================
INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES
  ('Administradora GIRL FIT', 'admin@girlfit.com',
   '$2a$10$LN4U0RIhgTnaLnSWyExgI.HSz3wrguE5Gwzqx3qf08nc4XKSsKnz2',
   'Admin', 'Activo'),

  ('María Fernanda López', 'maria.l@email.com',
   '$2a$10$HNIXIKmhRZ/dh.FItqQUEe647TiFHhe4la1A0lignZkzMSwtwKoEq',
   'Cliente', 'Activo'),

  ('Ana García', 'ana.g@email.com',
   '$2a$10$IdrD7Adnv2/2.i.Hd.jKleqQsPpJomlwrm2EXRzfZld8zJB5AK6cq',
   'Entrenadora', 'Activo');

-- Datos de ejemplo para log_ingresos (últimos 7 días)
INSERT INTO log_ingresos (usuario_id, fecha_ingreso) VALUES
  (1, DATE_SUB(NOW(), INTERVAL 0 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 0 DAY)),
  (3, DATE_SUB(NOW(), INTERVAL 0 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 1 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 1 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (3, DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (3, DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (1, DATE_SUB(NOW(), INTERVAL 6 DAY)),
  (2, DATE_SUB(NOW(), INTERVAL 6 DAY)),
  (3, DATE_SUB(NOW(), INTERVAL 6 DAY));
