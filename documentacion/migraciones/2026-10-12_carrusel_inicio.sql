-- =============================================
-- GIRL FIT - Carrusel del inicio de la página web (12/10/2026)
-- =============================================
-- Diapositivas que arma el dueño (promociones, frases motivacionales, eventos): foto de fondo, título,
-- texto, botón opcional y fechas desde/hasta (aparecen y desaparecen solas). Las ofertas vigentes de
-- membresías y productos se agregan solas (interruptor en el módulo; config_web.json -> carrusel_ofertas).
-- Aplicar con: mysql -u root --default-character-set=utf8mb4 girlfit_db < este_archivo.sql
USE girlfit_db;

CREATE TABLE IF NOT EXISTS carrusel_inicio (
  id INT AUTO_INCREMENT PRIMARY KEY,
  titulo VARCHAR(90) NOT NULL,
  texto VARCHAR(160) NULL,
  foto MEDIUMTEXT NULL,
  boton_texto VARCHAR(30) NULL,
  boton_destino ENUM('membresias', 'tienda', 'espacios', 'entrenadoras', 'locales') NULL,
  desde DATE NULL,
  hasta DATE NULL,
  orden SMALLINT NOT NULL DEFAULT 0,
  estado ENUM('Activo', 'Inactivo', 'Eliminado') NOT NULL DEFAULT 'Activo',
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_carrusel_estado (estado, orden)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Una frase de ejemplo para que el carrusel no empiece vacío (se puede editar o eliminar)
INSERT INTO carrusel_inicio (titulo, texto, boton_texto, boton_destino, orden)
SELECT 'Tu única competencia eres tú', 'Un espacio pensado 100% para mujeres. Empieza hoy.', 'Ver membresías', 'membresias', 1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM carrusel_inicio);

-- Opción del menú (permiso por perfil). El Admin la ve siempre.
INSERT INTO opciones (nombre, ruta, icono, estado)
SELECT 'Carrusel del inicio', 'carrusel', 'fas fa-photo-film', 'Activo' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'carrusel');
INSERT IGNORE INTO perfil_opciones (perfil_id, opcion_id)
SELECT p.id, o.id FROM perfiles p JOIN opciones o ON o.ruta = 'carrusel' WHERE p.nombre = 'Admin';
