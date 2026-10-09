-- =============================================
-- GIRL FIT - Fase 7: congelamientos, avisos de vencimiento, cierres de caja y reportes
-- =============================================
USE girlfit_db;

-- Congelamiento (pausa) de una membresía: corre su vencimiento los días congelados
CREATE TABLE IF NOT EXISTS congelamientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  membresia_id INT NOT NULL,
  desde DATE NOT NULL,
  hasta DATE NOT NULL,
  dias INT NOT NULL,
  motivo VARCHAR(255) NOT NULL,
  estado ENUM('Activo', 'Terminado', 'Anulado') NOT NULL DEFAULT 'Activo',
  registrado_por INT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  terminado_por INT NULL,
  terminado_en DATETIME NULL,
  CONSTRAINT fk_congelamientos_membresia FOREIGN KEY (membresia_id) REFERENCES clientes_membresias(id) ON DELETE RESTRICT,
  CONSTRAINT fk_congelamientos_registrado FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL,
  CONSTRAINT fk_congelamientos_terminado FOREIGN KEY (terminado_por) REFERENCES usuarios(id) ON DELETE SET NULL,
  INDEX idx_congelamientos_fechas (membresia_id, desde, hasta)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Recordatorios de vencimiento enviados (uno por membresía: evita correos repetidos)
CREATE TABLE IF NOT EXISTS avisos_vencimiento (
  id INT AUTO_INCREMENT PRIMARY KEY,
  membresia_id INT NOT NULL,
  correo VARCHAR(150) NOT NULL,
  resultado ENUM('Enviado', 'Error') NOT NULL,
  detalle VARCHAR(255) NULL,
  manual TINYINT(1) NOT NULL DEFAULT 0,
  enviado_por INT NULL,
  enviado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_avisos_membresia FOREIGN KEY (membresia_id) REFERENCES clientes_membresias(id) ON DELETE CASCADE,
  CONSTRAINT fk_avisos_usuario FOREIGN KEY (enviado_por) REFERENCES usuarios(id) ON DELETE SET NULL,
  INDEX idx_avisos_membresia (membresia_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cierre de caja diario (uno por día). "totales" guarda la foto de lo esperado al momento del cierre.
CREATE TABLE IF NOT EXISTS cierres_caja (
  id INT AUTO_INCREMENT PRIMARY KEY,
  fecha DATE NOT NULL UNIQUE,
  esperado_efectivo DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  declarado_efectivo DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  diferencia DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  total_cobrado DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  totales LONGTEXT NULL,
  observaciones VARCHAR(500) NULL,
  cerrado_por INT NULL,
  cerrado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cierres_usuario FOREIGN KEY (cerrado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nuevos módulos (el Admin los asigna a los perfiles desde Perfiles)
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Reportes', 'reportes', 'fas fa-chart-line', 'Activo' WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'reportes');
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Cierre de Caja', 'caja', 'fas fa-cash-register', 'Activo' WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'caja');
