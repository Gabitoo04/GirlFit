-- =============================================
-- GIRL FIT - Esquema de la base de datos (generado desde la BD real el 09/10/2026)
-- ⚠️  SOLO PARA INSTALACIÓN NUEVA: borra y recrea todas las tablas. NO importar sobre una BD con datos reales.
-- Incluye datos de CONFIGURACION: perfiles, opciones (modulos), permisos y catalogo de planes.
-- NO incluye clientas, usuarios ni pagos. Tras importar, crear el primer usuario Admin.
-- Regenerar: mysqldump --default-character-set=utf8mb4 --no-data --databases girlfit_db --ignore-table=girlfit_db.sessions (+ datos de perfiles, opciones, perfil_opciones, membresias)
-- =============================================

-- MariaDB dump 10.19  Distrib 10.4.32-MariaDB, for Win64 (AMD64)
--
-- Host: localhost    Database: girlfit_db
-- ------------------------------------------------------
-- Server version	10.4.32-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `girlfit_db`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `girlfit_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;

USE `girlfit_db`;

--
-- Table structure for table `asistencias`
--

DROP TABLE IF EXISTS `asistencias`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `asistencias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `fecha_hora` datetime NOT NULL DEFAULT current_timestamp(),
  `salida_en` datetime DEFAULT NULL,
  `estado` enum('Ingreso Exitoso','Denegado por Membresia') NOT NULL DEFAULT 'Ingreso Exitoso',
  `observaciones` varchar(255) DEFAULT NULL,
  `aviso_apoderado_en` datetime DEFAULT NULL,
  `alerta_permanencia_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_asistencias_fecha` (`fecha_hora`),
  KEY `idx_asistencias_cliente_fecha` (`cliente_id`,`fecha_hora`),
  CONSTRAINT `asistencias_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `avisos_vencimiento`
--

DROP TABLE IF EXISTS `avisos_vencimiento`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `avisos_vencimiento` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `membresia_id` int(11) NOT NULL,
  `correo` varchar(150) NOT NULL,
  `resultado` enum('Enviado','Error') NOT NULL,
  `detalle` varchar(255) DEFAULT NULL,
  `manual` tinyint(1) NOT NULL DEFAULT 0,
  `enviado_por` int(11) DEFAULT NULL,
  `enviado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_avisos_usuario` (`enviado_por`),
  KEY `idx_avisos_membresia` (`membresia_id`),
  CONSTRAINT `fk_avisos_membresia` FOREIGN KEY (`membresia_id`) REFERENCES `clientes_membresias` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_avisos_usuario` FOREIGN KEY (`enviado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `bitacora`
--

DROP TABLE IF EXISTS `bitacora`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `bitacora` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) DEFAULT NULL,
  `accion` varchar(50) NOT NULL,
  `modulo` varchar(50) DEFAULT NULL,
  `entidad` varchar(50) DEFAULT NULL,
  `entidad_id` int(11) DEFAULT NULL,
  `descripcion` text DEFAULT NULL,
  `detalle` longtext DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `fecha` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_bitacora_fecha` (`fecha`),
  KEY `idx_bitacora_modulo` (`modulo`,`fecha`),
  KEY `idx_bitacora_entidad` (`entidad`,`entidad_id`),
  KEY `idx_bitacora_usuario_fecha` (`usuario_id`,`fecha`),
  CONSTRAINT `bitacora_ibfk_1` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `cierres_caja`
--

DROP TABLE IF EXISTS `cierres_caja`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cierres_caja` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `fecha` date NOT NULL,
  `esperado_efectivo` decimal(10,2) NOT NULL DEFAULT 0.00,
  `declarado_efectivo` decimal(10,2) NOT NULL DEFAULT 0.00,
  `diferencia` decimal(10,2) NOT NULL DEFAULT 0.00,
  `total_cobrado` decimal(10,2) NOT NULL DEFAULT 0.00,
  `totales` longtext DEFAULT NULL,
  `observaciones` varchar(500) DEFAULT NULL,
  `cerrado_por` int(11) DEFAULT NULL,
  `cerrado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `fecha` (`fecha`),
  KEY `fk_cierres_usuario` (`cerrado_por`),
  CONSTRAINT `fk_cierres_usuario` FOREIGN KEY (`cerrado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `clientes`
--

DROP TABLE IF EXISTS `clientes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `clientes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `documento` varchar(20) DEFAULT NULL,
  `nombre` varchar(150) NOT NULL,
  `nombres` varchar(100) DEFAULT NULL,
  `apellidos` varchar(100) DEFAULT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `correo` varchar(150) DEFAULT NULL,
  `correo_verificado` tinyint(1) NOT NULL DEFAULT 0,
  `direccion` varchar(255) DEFAULT NULL,
  `fecha_nacimiento` date DEFAULT NULL,
  `consentimiento_biometrico` tinyint(1) NOT NULL DEFAULT 0,
  `terminos_version` varchar(20) DEFAULT NULL,
  `terminos_aceptados_en` datetime DEFAULT NULL,
  `terminos_medio` varchar(200) DEFAULT NULL,
  `apoderado_nombre` varchar(150) DEFAULT NULL,
  `apoderado_documento` varchar(12) DEFAULT NULL,
  `apoderado_parentesco` varchar(20) DEFAULT NULL,
  `apoderado_correo` varchar(150) DEFAULT NULL,
  `apoderado_telefono` varchar(20) DEFAULT NULL,
  `aviso_ingreso_apoderado` tinyint(1) NOT NULL DEFAULT 0,
  `estado` enum('Activo','Inactivo','Eliminado') DEFAULT 'Activo',
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  `sesion_desde` datetime(3) DEFAULT NULL,
  `nombre_verificado` tinyint(1) NOT NULL DEFAULT 0,
  `paleta` varchar(20) DEFAULT NULL,
  `codigo_referido` varchar(12) DEFAULT NULL,
  `dias_regalo` smallint(6) NOT NULL DEFAULT 0,
  `eliminacion_pedida_en` datetime DEFAULT NULL,
  `eliminado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_clientes_apoderado` (`apoderado_documento`),
  UNIQUE KEY `documento` (`documento`),
  UNIQUE KEY `correo` (`correo`),
  UNIQUE KEY `uq_clientes_codigo_referido` (`codigo_referido`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Gastos del local: foto del recibo (opcional)
--
DROP TABLE IF EXISTS `egresos_fotos`;
CREATE TABLE `egresos_fotos` (
  `egreso_id` int(11) NOT NULL,
  `foto` mediumblob NOT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`egreso_id`),
  CONSTRAINT `fk_egresos_fotos_egreso` FOREIGN KEY (`egreso_id`) REFERENCES `egresos_caja` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Foto que toma el repartidor al entregar un pedido (la ven recepción y la clienta)
--
DROP TABLE IF EXISTS `fotos_entrega`;
CREATE TABLE `fotos_entrega` (
  `venta_id` int(11) NOT NULL,
  `foto` mediumblob NOT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`venta_id`),
  CONSTRAINT `fk_fotos_entrega_venta` FOREIGN KEY (`venta_id`) REFERENCES `ventas` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Rendición del repartidor: entrega en recepción el efectivo cobrado al entregar (contraentrega)
--
DROP TABLE IF EXISTS `rendiciones_repartidor`;
CREATE TABLE `rendiciones_repartidor` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `repartidor_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `pedidos` int(11) NOT NULL DEFAULT 0,
  `yape_plin` decimal(10,2) NOT NULL DEFAULT 0.00,
  `tarjeta` decimal(10,2) NOT NULL DEFAULT 0.00,
  `efectivo_esperado` decimal(10,2) NOT NULL DEFAULT 0.00,
  `efectivo_recibido` decimal(10,2) NOT NULL DEFAULT 0.00,
  `yape_recibido` decimal(10,2) NOT NULL DEFAULT 0.00,
  `yape_operacion` varchar(20) DEFAULT NULL,
  `diferencia` decimal(10,2) NOT NULL DEFAULT 0.00,
  `observaciones` varchar(500) DEFAULT NULL,
  `recibido_por` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_rendiciones_fecha` (`fecha`),
  KEY `idx_rendiciones_repartidor` (`repartidor_id`,`fecha`),
  KEY `fk_rendiciones_usuario` (`recibido_por`),
  CONSTRAINT `fk_rendiciones_repartidor` FOREIGN KEY (`repartidor_id`) REFERENCES `repartidores` (`id`),
  CONSTRAINT `fk_rendiciones_usuario` FOREIGN KEY (`recibido_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Foto de perfil de la clienta (Mi perfil de la app): la ve ella y recepción. Al quitarla, foto = NULL y quitada_en
--
DROP TABLE IF EXISTS `fotos_perfil`;
CREATE TABLE `fotos_perfil` (
  `cliente_id` int(11) NOT NULL,
  `foto` mediumblob DEFAULT NULL,
  `actualizado_en` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `quitada_en` datetime DEFAULT NULL,
  PRIMARY KEY (`cliente_id`),
  CONSTRAINT `fk_fotos_perfil_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `cliente_rutinas`
--

DROP TABLE IF EXISTS `cliente_rutinas`;
CREATE TABLE `cliente_rutinas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `rutina_id` int(11) NOT NULL,
  `asignado_por` int(11) DEFAULT NULL,
  `desde` date NOT NULL,
  `hasta` date DEFAULT NULL,
  `vence` date DEFAULT NULL,
  `estado` enum('Activa','Finalizada') NOT NULL DEFAULT 'Activa',
  `observaciones` varchar(255) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_cliente_rutina_estado` (`cliente_id`,`estado`),
  KEY `idx_cliente_rutinas_vence` (`estado`,`vence`),
  KEY `idx_rutina_estado` (`rutina_id`,`estado`),
  KEY `fk_cliente_rutinas_usuario` (`asignado_por`),
  CONSTRAINT `fk_cliente_rutinas_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cliente_rutinas_rutina` FOREIGN KEY (`rutina_id`) REFERENCES `rutinas` (`id`),
  CONSTRAINT `fk_cliente_rutinas_usuario` FOREIGN KEY (`asignado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `clientes_membresias`
--

DROP TABLE IF EXISTS `clientes_membresias`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `clientes_membresias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `catalogo_id` int(11) DEFAULT NULL,
  `tipo` varchar(150) NOT NULL DEFAULT 'Mensual',
  `precio` decimal(10,2) DEFAULT 0.00,
  `fecha_inicio` date NOT NULL,
  `fecha_vencimiento` date NOT NULL,
  `estado` enum('Activa','Vencida','Cancelada') DEFAULT 'Activa',
  `observaciones` text DEFAULT NULL,
  `duplicada_de` int(11) DEFAULT NULL,
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_cm_duplicada` (`duplicada_de`),
  KEY `fk_clientes_membresias_catalogo` (`catalogo_id`),
  KEY `idx_membresias_estado_vence` (`estado`,`fecha_vencimiento`),
  KEY `idx_membresias_cliente_estado_vence` (`cliente_id`,`estado`,`fecha_vencimiento`),
  CONSTRAINT `clientes_membresias_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_clientes_membresias_catalogo` FOREIGN KEY (`catalogo_id`) REFERENCES `membresias` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `codigos_recuperacion`
--

DROP TABLE IF EXISTS `codigos_recuperacion`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `codigos_recuperacion` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `codigo` varchar(6) NOT NULL,
  `expira_en` datetime NOT NULL,
  `usado` tinyint(1) NOT NULL DEFAULT 0,
  `intentos` int(11) NOT NULL DEFAULT 0,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `usuario_id` (`usuario_id`),
  CONSTRAINT `codigos_recuperacion_ibfk_1` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `cambios_membresia`
--

DROP TABLE IF EXISTS `cambios_membresia`;
CREATE TABLE cambios_membresia (
  id INT NOT NULL AUTO_INCREMENT,
  membresia_id INT NOT NULL,
  tipo_anterior VARCHAR(150) NOT NULL,
  catalogo_anterior_id INT DEFAULT NULL,
  precio_anterior DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  vence_anterior DATE NOT NULL,
  dias_restantes INT NOT NULL DEFAULT 0,   -- días que le quedaban a la anterior al cambiarla
  tipo_nuevo VARCHAR(150) NOT NULL,
  catalogo_nuevo_id INT DEFAULT NULL,
  precio_nuevo DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  vence_nuevo DATE NOT NULL,
  pago_id INT DEFAULT NULL,                -- el cobro de la membresía nueva
  estado ENUM('Activo','Anulado') NOT NULL DEFAULT 'Activo', -- Anulado = se anuló el pago y se deshizo el cambio
  registrado_por INT DEFAULT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cambios_membresia (membresia_id),
  KEY idx_cambios_pago (pago_id),
  CONSTRAINT fk_cambios_membresia FOREIGN KEY (membresia_id) REFERENCES clientes_membresias (id),
  CONSTRAINT fk_cambios_pago FOREIGN KEY (pago_id) REFERENCES pagos (id) ON DELETE SET NULL,
  CONSTRAINT fk_cambios_registrado FOREIGN KEY (registrado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `comprobantes_yape`
--

DROP TABLE IF EXISTS `comprobantes_yape`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `comprobantes_yape` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pago_id` int(11) NOT NULL,
  `cliente_id` int(11) NOT NULL,
  `archivo` varchar(80) NOT NULL,
  `operacion` varchar(40) NOT NULL,
  `estado` enum('En revisión','Aprobado','Rechazado') NOT NULL DEFAULT 'En revisión',
  `motivo` varchar(200) DEFAULT NULL,
  `revisado_por` int(11) DEFAULT NULL,
  `revisado_en` datetime DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_comprobantes_yape_archivo` (`archivo`),
  KEY `idx_comprobantes_yape_pago` (`pago_id`,`estado`),
  KEY `idx_comprobantes_yape_estado` (`estado`,`creado_en`),
  KEY `fk_comprobantes_yape_cliente` (`cliente_id`),
  KEY `fk_comprobantes_yape_usuario` (`revisado_por`),
  CONSTRAINT `fk_comprobantes_yape_pago` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`),
  CONSTRAINT `fk_comprobantes_yape_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comprobantes_yape_usuario` FOREIGN KEY (`revisado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `congelamientos`
--

DROP TABLE IF EXISTS `congelamientos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `congelamientos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `membresia_id` int(11) NOT NULL,
  `desde` date NOT NULL,
  `hasta` date NOT NULL,
  `dias` int(11) NOT NULL,
  `motivo` varchar(255) NOT NULL,
  `estado` enum('Activo','Terminado','Anulado') NOT NULL DEFAULT 'Activo',
  `registrado_por` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `terminado_por` int(11) DEFAULT NULL,
  `terminado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_congelamientos_registrado` (`registrado_por`),
  KEY `fk_congelamientos_terminado` (`terminado_por`),
  KEY `idx_congelamientos_fechas` (`membresia_id`,`desde`,`hasta`),
  CONSTRAINT `fk_congelamientos_membresia` FOREIGN KEY (`membresia_id`) REFERENCES `clientes_membresias` (`id`),
  CONSTRAINT `fk_congelamientos_registrado` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_congelamientos_terminado` FOREIGN KEY (`terminado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `consentimientos_biometricos`
--

DROP TABLE IF EXISTS `consentimientos_biometricos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `consentimientos_biometricos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `accion` enum('Otorgado','Revocado') NOT NULL,
  `version_texto` varchar(20) NOT NULL,
  `es_menor` tinyint(1) NOT NULL DEFAULT 0,
  `edad` tinyint(3) unsigned DEFAULT NULL,
  `apoderado_nombre` varchar(150) DEFAULT NULL,
  `apoderado_documento` varchar(20) DEFAULT NULL,
  `apoderado_parentesco` varchar(40) DEFAULT NULL,
  `motivo` varchar(255) DEFAULT NULL,
  `registrado_por` int(11) DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_consentimientos_cliente` (`cliente_id`,`id`),
  KEY `fk_consentimientos_usuario` (`registrado_por`),
  CONSTRAINT `fk_consentimientos_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_consentimientos_usuario` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `credenciales_huella_personal`
--

DROP TABLE IF EXISTS `credenciales_huella_personal`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `credenciales_huella_personal` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `credential_id` text NOT NULL,
  `public_key` text NOT NULL,
  `counter` int(11) NOT NULL DEFAULT 0,
  `transports` varchar(100) DEFAULT NULL,
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `usuario_id` (`usuario_id`),
  CONSTRAINT `fk_huella_personal_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `credenciales_huella_clientes`
--

DROP TABLE IF EXISTS `credenciales_huella_clientes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `credenciales_huella_clientes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `credential_id` text NOT NULL,
  `public_key` text NOT NULL,
  `counter` int(11) NOT NULL DEFAULT 0,
  `transports` varchar(100) DEFAULT NULL,
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `cliente_id` (`cliente_id`),
  CONSTRAINT `credenciales_huella_clientes_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `entrenadoras`
--

DROP TABLE IF EXISTS `entrenadoras`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `entrenadoras` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(150) NOT NULL,
  `genero` enum('Femenino','Masculino') NOT NULL DEFAULT 'Femenino',
  `especialidad` varchar(120) NOT NULL,
  `descripcion` varchar(500) DEFAULT NULL,
  `foto` mediumtext DEFAULT NULL,
  `sede_id` int(11) DEFAULT NULL,
  `orden` smallint(6) NOT NULL DEFAULT 0,
  `estado` enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_entrenadoras_sede` (`sede_id`),
  CONSTRAINT `fk_entrenadoras_sede` FOREIGN KEY (`sede_id`) REFERENCES `sedes` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `espacios`
--

DROP TABLE IF EXISTS `espacios`;
CREATE TABLE `espacios` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(120) NOT NULL,
  `descripcion` varchar(500) DEFAULT NULL,
  `icono` varchar(40) NOT NULL DEFAULT 'bi-stars' COMMENT 'Ícono de Bootstrap Icons si no hay fotos',
  `sede_id` int(11) DEFAULT NULL,
  `fotos` mediumtext DEFAULT NULL,
  `orden` smallint(6) NOT NULL DEFAULT 0,
  `estado` enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_espacios_sede` (`sede_id`),
  CONSTRAINT `fk_espacios_sede` FOREIGN KEY (`sede_id`) REFERENCES `sedes` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO `espacios` (`nombre`, `descripcion`, `icono`, `orden`) VALUES
  ('Zona de pesas','Máquinas y peso libre para entrenamiento de fuerza.','bi-lightning-charge',1),
  ('Zona cardio','Caminadoras, bicicletas y elípticas de última generación.','bi-heart-pulse',2),
  ('Sala de clases grupales','Zumba, spinning, yoga y funcional en grupo.','bi-people',3),
  ('Zona funcional','Espacio abierto para entrenamiento funcional y crossfit.','bi-activity',4);

--
-- Table structure for table `carrusel_inicio`
--

DROP TABLE IF EXISTS `carrusel_inicio`;
CREATE TABLE `carrusel_inicio` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `titulo` varchar(90) DEFAULT NULL,
  `texto` varchar(160) DEFAULT NULL,
  `foto` mediumtext DEFAULT NULL,
  `encuadre` varchar(20) NOT NULL DEFAULT '50% 50%',
  `ajuste` enum('Recortar','Completa') NOT NULL DEFAULT 'Recortar',
  `boton_texto` varchar(30) DEFAULT NULL,
  `boton_destino` enum('membresias','tienda','espacios','entrenadoras','locales') DEFAULT NULL,
  `desde` date DEFAULT NULL,
  `hasta` date DEFAULT NULL,
  `orden` smallint(6) NOT NULL DEFAULT 0,
  `estado` enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_carrusel_estado` (`estado`,`orden`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO `carrusel_inicio` (`titulo`, `texto`, `boton_texto`, `boton_destino`, `orden`) VALUES
  ('Tu única competencia eres tú','Un espacio pensado 100% para mujeres. Empieza hoy.','Ver membresías','membresias',1);

--
-- Table structure for table `fotos_progreso`
--

DROP TABLE IF EXISTS `fotos_progreso`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `fotos_progreso` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `archivo` varchar(80) NOT NULL,
  `bytes` int(11) NOT NULL DEFAULT 0,
  `ancho` int(11) DEFAULT NULL,
  `alto` int(11) DEFAULT NULL,
  `estado` enum('Activa','Eliminada') NOT NULL DEFAULT 'Activa',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fotos_progreso_archivo` (`archivo`),
  KEY `idx_fotos_progreso_cliente` (`cliente_id`,`estado`),
  CONSTRAINT `fk_fotos_progreso_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `libro_reclamaciones`
--

DROP TABLE IF EXISTS `libro_reclamaciones`;
CREATE TABLE `libro_reclamaciones` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `codigo` varchar(20) NOT NULL,
  `cliente_id` int(11) DEFAULT NULL,
  `tipo` enum('Reclamo','Queja') NOT NULL,
  `nombre` varchar(150) NOT NULL,
  `documento_tipo` enum('DNI','CE','Pasaporte') NOT NULL DEFAULT 'DNI',
  `documento` varchar(20) NOT NULL,
  `domicilio` varchar(255) NOT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `correo` varchar(150) NOT NULL,
  `menor` tinyint(1) NOT NULL DEFAULT 0,
  `apoderado` varchar(150) DEFAULT NULL,
  `bien_tipo` enum('Servicio','Producto') NOT NULL DEFAULT 'Servicio',
  `monto` decimal(10,2) DEFAULT NULL,
  `bien_descripcion` varchar(255) NOT NULL,
  `detalle` text NOT NULL,
  `pedido` text NOT NULL,
  `estado` enum('Pendiente','Respondido') NOT NULL DEFAULT 'Pendiente',
  `respuesta` text DEFAULT NULL,
  `respondido_por` int(11) DEFAULT NULL,
  `respondido_en` datetime DEFAULT NULL,
  `fecha_limite` date NOT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_reclamo_codigo` (`codigo`),
  KEY `idx_reclamo_estado` (`estado`,`creado_en`),
  KEY `fk_reclamo_usuario` (`respondido_por`),
  KEY `fk_reclamo_cliente` (`cliente_id`),
  CONSTRAINT `fk_reclamo_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_reclamo_usuario` FOREIGN KEY (`respondido_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `membresias`
--

DROP TABLE IF EXISTS `membresias`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `membresias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `precio` decimal(10,2) NOT NULL,
  `precio_oferta` decimal(10,2) DEFAULT NULL,
  `oferta_hasta` datetime DEFAULT NULL,
  `duracion_dias` int(11) NOT NULL DEFAULT 30,
  `dias_congelamiento` smallint(6) NOT NULL DEFAULT 0,
  `beneficios` text DEFAULT NULL,
  `en_web` tinyint(1) NOT NULL DEFAULT 1,
  `recomendada` tinyint(1) NOT NULL DEFAULT 0,
  `estado` enum('Activo','Inactivo','Eliminado') DEFAULT 'Activo',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `opciones`
--

DROP TABLE IF EXISTS `opciones`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `opciones` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(150) NOT NULL,
  `ruta` varchar(255) NOT NULL,
  `icono` varchar(100) DEFAULT NULL,
  `estado` enum('Activo','Inactivo') DEFAULT 'Activo',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `pagos`
--

DROP TABLE IF EXISTS `pagos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pagos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `membresia_id` int(11) DEFAULT NULL,
  `concepto` varchar(200) NOT NULL,
  `monto` decimal(10,2) DEFAULT 0.00,
  `metodo_pago` enum('Efectivo','Yape','Plin','Transferencia','Tarjeta','Mixto') DEFAULT 'Efectivo',
  `canal` enum('Presencial','En línea') NOT NULL DEFAULT 'Presencial',
  `estado` enum('Pagado','Pendiente','Cancelado') DEFAULT 'Pagado',
  `comprobante` varchar(100) DEFAULT NULL,
  `operacion` varchar(40) DEFAULT NULL,
  `fecha_pago` datetime NOT NULL DEFAULT current_timestamp(),
  `registrado_por` int(11) DEFAULT NULL,
  `repartidor_id` int(11) DEFAULT NULL,
  `rendicion_id` int(11) DEFAULT NULL,
  `anulado_motivo` varchar(255) DEFAULT NULL,
  `anulado_por` int(11) DEFAULT NULL,
  `anulado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `membresia_id` (`membresia_id`),
  KEY `idx_pagos_rendicion` (`repartidor_id`,`rendicion_id`),
  KEY `fk_pagos_rendicion` (`rendicion_id`),
  KEY `pagos_ibfk_3` (`cliente_id`),
  KEY `fk_pagos_anulado_por` (`anulado_por`),
  KEY `fk_pagos_registrado_por` (`registrado_por`),
  KEY `idx_pagos_fecha` (`fecha_pago`),
  KEY `idx_pagos_estado_fecha` (`estado`,`fecha_pago`),
  KEY `idx_pagos_operacion` (`operacion`),
  CONSTRAINT `fk_pagos_anulado_por` FOREIGN KEY (`anulado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pagos_registrado_por` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pagos_repartidor` FOREIGN KEY (`repartidor_id`) REFERENCES `repartidores` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pagos_rendicion` FOREIGN KEY (`rendicion_id`) REFERENCES `rendiciones_repartidor` (`id`) ON DELETE SET NULL,
  CONSTRAINT `pagos_ibfk_2` FOREIGN KEY (`membresia_id`) REFERENCES `clientes_membresias` (`id`) ON DELETE SET NULL,
  CONSTRAINT `pagos_ibfk_3` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `pagos_partes`
--

DROP TABLE IF EXISTS `pagos_partes`;
CREATE TABLE `pagos_partes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pago_id` int(11) NOT NULL,
  `metodo_pago` enum('Efectivo','Yape','Plin','Transferencia','Tarjeta') NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `operacion` varchar(40) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_partes_pago` (`pago_id`),
  KEY `idx_partes_operacion` (`operacion`),
  CONSTRAINT `fk_partes_pago` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `patrones_faciales`
--

DROP TABLE IF EXISTS `patrones_faciales`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `patrones_faciales` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `modelo` varchar(50) NOT NULL DEFAULT 'faceapi_128',
  `origen` varchar(10) NOT NULL DEFAULT 'registro',
  `descriptor` blob NOT NULL,
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `cliente_id` (`cliente_id`),
  KEY `idx_patrones_modelo` (`modelo`,`cliente_id`),
  CONSTRAINT `patrones_faciales_ibfk_1` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `perfil_opciones`
--

DROP TABLE IF EXISTS `perfil_opciones`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `perfil_opciones` (
  `perfil_id` int(11) NOT NULL,
  `opcion_id` int(11) NOT NULL,
  PRIMARY KEY (`perfil_id`,`opcion_id`),
  KEY `opcion_id` (`opcion_id`),
  CONSTRAINT `perfil_opciones_ibfk_1` FOREIGN KEY (`perfil_id`) REFERENCES `perfiles` (`id`) ON DELETE CASCADE,
  CONSTRAINT `perfil_opciones_ibfk_2` FOREIGN KEY (`opcion_id`) REFERENCES `opciones` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `perfiles`
--

DROP TABLE IF EXISTS `perfiles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `perfiles` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `descripcion` text DEFAULT NULL,
  `estado` enum('Activo','Inactivo','Eliminado') DEFAULT 'Activo',
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `postulaciones_repartidor`
--

DROP TABLE IF EXISTS `postulaciones_repartidor`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `postulaciones_repartidor` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombres` varchar(80) NOT NULL,
  `apellidos` varchar(80) NOT NULL,
  `dni` varchar(8) NOT NULL,
  `celular` varchar(9) NOT NULL,
  `vehiculo` enum('Moto','Bicicleta','Auto','A pie') NOT NULL,
  `placa` varchar(10) DEFAULT NULL,
  `licencia` varchar(15) DEFAULT NULL,
  `soat_vigente` tinyint(1) NOT NULL DEFAULT 0,
  `distritos` varchar(300) NOT NULL,
  `foto` mediumblob DEFAULT NULL,
  `condiciones_aceptadas` text DEFAULT NULL,
  `condiciones_aceptadas_en` datetime DEFAULT NULL,
  `estado` enum('Pendiente','Aceptada','Rechazada','Eliminada') NOT NULL DEFAULT 'Pendiente',
  `motivo` varchar(200) DEFAULT NULL,
  `revisado_por` int(11) DEFAULT NULL,
  `revisado_en` datetime DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_postulaciones_estado` (`estado`,`creado_en`),
  KEY `idx_postulaciones_dni` (`dni`),
  KEY `fk_postulaciones_revisado_por` (`revisado_por`),
  CONSTRAINT `fk_postulaciones_revisado_por` FOREIGN KEY (`revisado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `productos`
--

DROP TABLE IF EXISTS `productos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `productos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(150) NOT NULL,
  `presentacion` varchar(150) DEFAULT NULL,
  `categoria` varchar(40) NOT NULL DEFAULT 'Suplementos',
  `precio` decimal(10,2) DEFAULT 0.00,
  `precio_oferta` decimal(10,2) DEFAULT NULL,
  `oferta_hasta` datetime DEFAULT NULL,
  `descuento_socias` tinyint(3) unsigned NOT NULL DEFAULT 0,
  `stock` int(11) DEFAULT 0,
  `stock_minimo` int(11) NOT NULL DEFAULT 5,
  `alerta_stock_en` datetime DEFAULT NULL,
  `estado` enum('Activo','Inactivo','Eliminado') DEFAULT 'Activo',
  `imagen` text DEFAULT NULL,
  `imagenes` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`imagenes`)),
  `descripcion` text DEFAULT NULL,
  `precios_presentacion` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`precios_presentacion`)),
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_descuento_socias` CHECK (`descuento_socias` <= 15)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `rutinas`
--

DROP TABLE IF EXISTS `rutinas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `rutinas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(150) NOT NULL,
  `dias_semana` varchar(200) DEFAULT NULL,
  `grupos_musculares` varchar(300) DEFAULT NULL,
  `ejercicios` text DEFAULT NULL,
  `estado` enum('Activa','Inactiva','Eliminada') NOT NULL DEFAULT 'Activa',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `rutinas_propias`
--

DROP TABLE IF EXISTS `rutinas_propias`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `rutinas_propias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `nombre` varchar(60) NOT NULL,
  `ejercicios` text NOT NULL,
  `plantilla_id` int(11) DEFAULT NULL,
  `estado` enum('Activa','Eliminada') NOT NULL DEFAULT 'Activa',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `actualizado_en` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_rutinas_propias_cliente` (`cliente_id`,`estado`),
  KEY `fk_rutinas_propias_plantilla` (`plantilla_id`),
  CONSTRAINT `fk_rutinas_propias_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rutinas_propias_plantilla` FOREIGN KEY (`plantilla_id`) REFERENCES `rutinas` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `sedes`
--

DROP TABLE IF EXISTS `sedes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `sedes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(120) NOT NULL,
  `direccion` varchar(255) NOT NULL,
  `horario` varchar(150) DEFAULT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `latitud` decimal(9,6) DEFAULT NULL,
  `longitud` decimal(9,6) DEFAULT NULL,
  `orden` smallint(6) NOT NULL DEFAULT 0,
  `estado` enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `clases`
--

DROP TABLE IF EXISTS `clases`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `clases` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `descripcion` varchar(300) DEFAULT NULL,
  `entrenadora_id` int(11) DEFAULT NULL,
  `sede_id` int(11) DEFAULT NULL,
  `dia_semana` tinyint(4) NOT NULL,
  `fecha` date DEFAULT NULL,
  `hora_inicio` time NOT NULL,
  `duracion_min` smallint(6) NOT NULL DEFAULT 60,
  `cupos` smallint(6) NOT NULL DEFAULT 20,
  `estado` enum('Activa','Inactiva','Eliminada') NOT NULL DEFAULT 'Activa',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_clases_dia` (`dia_semana`,`estado`),
  KEY `idx_clases_fecha` (`fecha`),
  KEY `fk_clases_entrenadora` (`entrenadora_id`),
  KEY `fk_clases_sede` (`sede_id`),
  CONSTRAINT `fk_clases_entrenadora` FOREIGN KEY (`entrenadora_id`) REFERENCES `entrenadoras` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_clases_sede` FOREIGN KEY (`sede_id`) REFERENCES `sedes` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `repartidores`
--

DROP TABLE IF EXISTS `repartidores`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `repartidores` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombres` varchar(80) NOT NULL,
  `apellidos` varchar(80) NOT NULL,
  `dni` varchar(8) NOT NULL,
  `celular` varchar(9) NOT NULL,
  `vehiculo` enum('Moto','Bicicleta','Auto','A pie') NOT NULL,
  `placa` varchar(10) DEFAULT NULL,
  `licencia` varchar(15) DEFAULT NULL,
  `soat_vigente` tinyint(1) NOT NULL DEFAULT 0,
  `distritos` varchar(300) NOT NULL,
  `foto` mediumblob DEFAULT NULL,
  `foto_version` int(11) NOT NULL DEFAULT 0,
  `pin_hash` varchar(255) NOT NULL,
  `pin_cambiado` tinyint(1) NOT NULL DEFAULT 0,
  `pin_cambiado_en` datetime DEFAULT NULL,
  `intentos_fallidos` int(11) NOT NULL DEFAULT 0,
  `bloqueado_hasta` datetime DEFAULT NULL,
  `ubicacion_lat` decimal(9,6) DEFAULT NULL,
  `ubicacion_lng` decimal(9,6) DEFAULT NULL,
  `ubicacion_en` datetime DEFAULT NULL,
  `estado` enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  `postulacion_id` int(11) DEFAULT NULL,
  `creado_por` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_repartidores_dni` (`dni`),
  UNIQUE KEY `uq_repartidores_celular` (`celular`),
  KEY `fk_repartidores_postulacion` (`postulacion_id`),
  KEY `fk_repartidores_creado_por` (`creado_por`),
  CONSTRAINT `fk_repartidores_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_repartidores_postulacion` FOREIGN KEY (`postulacion_id`) REFERENCES `postulaciones_repartidor` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `reservas_clases`
--

DROP TABLE IF EXISTS `reservas_clases`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `reservas_clases` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `clase_id` int(11) NOT NULL,
  `cliente_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `estado` enum('Reservada','En espera','Cancelada') NOT NULL DEFAULT 'Reservada',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `cancelado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_reserva` (`clase_id`,`cliente_id`,`fecha`),
  KEY `idx_reserva_sesion` (`clase_id`,`fecha`,`estado`),
  KEY `idx_reserva_cliente` (`cliente_id`,`fecha`),
  CONSTRAINT `fk_reserva_clase` FOREIGN KEY (`clase_id`) REFERENCES `clases` (`id`),
  CONSTRAINT `fk_reserva_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `entrenamientos`
--

DROP TABLE IF EXISTS `entrenamientos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `entrenamientos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `minutos` smallint(6) NOT NULL,
  `rutina_id` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_entrenamiento_dia` (`cliente_id`,`fecha`),
  KEY `fk_entrenamiento_rutina` (`rutina_id`),
  CONSTRAINT `fk_entrenamiento_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`),
  CONSTRAINT `fk_entrenamiento_rutina` FOREIGN KEY (`rutina_id`) REFERENCES `rutinas` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `comprobantes_electronicos`
--

DROP TABLE IF EXISTS `comprobantes_electronicos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `comprobantes_electronicos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pago_id` int(11) NOT NULL,
  `tipo` enum('Boleta','Factura','Nota de crédito') NOT NULL,
  `modo` enum('pruebas','produccion') NOT NULL,
  `proveedor` varchar(20) NOT NULL,
  `serie` char(4) NOT NULL,
  `numero` int(11) NOT NULL,
  `modifica_id` int(11) DEFAULT NULL,
  `motivo` varchar(255) DEFAULT NULL,
  `cliente_documento` varchar(15) NOT NULL,
  `cliente_nombre` varchar(150) NOT NULL,
  `cliente_direccion` varchar(255) DEFAULT NULL,
  `descripcion` varchar(250) NOT NULL,
  `total` decimal(10,2) NOT NULL,
  `canjeado_por` int(11) DEFAULT NULL,
  `estado` enum('Pendiente','Enviado','Aceptado','Rechazado','Error') NOT NULL DEFAULT 'Pendiente',
  `intentos` int(11) NOT NULL DEFAULT 0,
  `respuesta` varchar(500) DEFAULT NULL,
  `enlace_pdf` varchar(500) DEFAULT NULL,
  `codigo_hash` varchar(100) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `enviado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_comprobante_numero` (`modo`,`tipo`,`serie`,`numero`),
  UNIQUE KEY `uq_comprobante_pago` (`pago_id`,`tipo`,`modo`),
  KEY `idx_comprobante_estado` (`estado`),
  KEY `fk_comprobante_modifica` (`modifica_id`),
  CONSTRAINT `fk_comprobante_modifica` FOREIGN KEY (`modifica_id`) REFERENCES `comprobantes_electronicos` (`id`),
  CONSTRAINT `fk_comprobante_pago` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `transacciones_pasarela`
--

DROP TABLE IF EXISTS `transacciones_pasarela`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `transacciones_pasarela` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `proveedor` varchar(20) NOT NULL,
  `modo_prueba` tinyint(1) NOT NULL DEFAULT 1,
  `clave_idempotencia` varchar(64) NOT NULL,
  `referencia` varchar(100) DEFAULT NULL,
  `cliente_id` int(11) DEFAULT NULL,
  `pago_id` int(11) DEFAULT NULL,
  `concepto` varchar(200) NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `moneda` char(3) NOT NULL DEFAULT 'PEN',
  `metodo` enum('Tarjeta','Yape') NOT NULL,
  `tarjeta_marca` varchar(20) DEFAULT NULL,
  `tarjeta_ultimos4` char(4) DEFAULT NULL,
  `estado` enum('Aprobado','Rechazado','Reembolsado','Pendiente') NOT NULL,
  `codigo_respuesta` varchar(50) DEFAULT NULL,
  `mensaje` varchar(255) DEFAULT NULL,
  `pendiente_tipo` varchar(20) DEFAULT NULL COMMENT 'inscripcion | renovacion | pedido',
  `pendiente_datos` text DEFAULT NULL COMMENT 'Datos para registrar la compra al aprobarse (se borran al resolverse)',
  `creado_por` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `reembolsado_en` datetime DEFAULT NULL,
  `resuelto_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_transacciones_idempotencia` (`clave_idempotencia`),
  KEY `idx_transacciones_pago` (`pago_id`),
  KEY `idx_transacciones_referencia` (`referencia`),
  KEY `fk_transacciones_cliente` (`cliente_id`),
  KEY `fk_transacciones_usuario` (`creado_por`),
  KEY `idx_transacciones_creado` (`creado_en`),
  KEY `idx_transacciones_estado` (`estado`),
  CONSTRAINT `fk_transacciones_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_transacciones_pago` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_transacciones_usuario` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `usuarios`
--

DROP TABLE IF EXISTS `usuarios`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `usuarios` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `correo` varchar(150) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `perfil` varchar(100) NOT NULL DEFAULT 'Recepcionista',
  `estado` enum('Activo','Inactivo','Eliminado') DEFAULT 'Activo',
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  `dni` varchar(20) DEFAULT NULL,
  `celular` varchar(20) DEFAULT NULL,
  `genero` enum('Femenino','Masculino') NOT NULL DEFAULT 'Femenino',
  `forma_pago` enum('Mensual','Quincenal','Por hora','Por clase') DEFAULT NULL,
  `sueldo` decimal(10,2) DEFAULT NULL,
  `tarifa` decimal(10,2) DEFAULT NULL,
  `intentos_fallidos` int(11) DEFAULT 0,
  `bloqueado_hasta` datetime DEFAULT NULL,
  `foto` mediumblob DEFAULT NULL,
  `foto_version` int(11) NOT NULL DEFAULT 0,
  `asistencia_facial` tinyint(1) NOT NULL DEFAULT 0,
  `asistencia_facial_en` datetime DEFAULT NULL,
  `descriptor_facial` text DEFAULT NULL,
  `modelo_facial` varchar(50) DEFAULT NULL,
  `contrato_planta` tinyint(1) NOT NULL DEFAULT 0,
  `huella_autorizada_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `correo` (`correo`),
  UNIQUE KEY `dni` (`dni`),
  KEY `fk_usuarios_perfil` (`perfil`),
  CONSTRAINT `fk_usuarios_perfil` FOREIGN KEY (`perfil`) REFERENCES `perfiles` (`nombre`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `asistencias_personal`
--

DROP TABLE IF EXISTS `asistencias_personal`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `asistencias_personal` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `tipo` enum('Turno','Entrenamiento') NOT NULL DEFAULT 'Turno',
  `entrada` datetime NOT NULL DEFAULT current_timestamp(),
  `salida` datetime DEFAULT NULL,
  `metodo` varchar(20) NOT NULL DEFAULT 'Facial',
  `eliminado_en` datetime DEFAULT NULL,
  `eliminado_por` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_asistencias_personal_usuario` (`usuario_id`,`entrada`),
  KEY `idx_asistencias_personal_entrada` (`entrada`),
  KEY `fk_asistencias_personal_eliminado_por` (`eliminado_por`),
  CONSTRAINT `fk_asistencias_personal_eliminado_por` FOREIGN KEY (`eliminado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_asistencias_personal_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `dni_verificados`
--

DROP TABLE IF EXISTS `dni_verificados`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `dni_verificados` (
  `documento` char(8) NOT NULL,
  `nombres` varchar(120) NOT NULL,
  `apellido_paterno` varchar(80) NOT NULL,
  `apellido_materno` varchar(80) NOT NULL DEFAULT '',
  `nombre_completo` varchar(255) NOT NULL,
  `fecha_nacimiento` date DEFAULT NULL,
  `proveedor` varchar(20) NOT NULL,
  `consultado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`documento`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `mi_cuenta_claves`
--

DROP TABLE IF EXISTS `mi_cuenta_claves`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `mi_cuenta_claves` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `documento` varchar(12) NOT NULL,
  `password_hash` varchar(100) NOT NULL,
  `intentos_fallidos` int(11) NOT NULL DEFAULT 0,
  `bloqueado_hasta` datetime DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `cambiado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mi_cuenta_claves_documento` (`documento`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `push_dispositivos`
--

DROP TABLE IF EXISTS `push_dispositivos`;
CREATE TABLE `push_dispositivos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `token` varchar(200) NOT NULL,
  `plataforma` varchar(20) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `usado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_push_token_cliente` (`token`,`cliente_id`),
  KEY `idx_push_cliente` (`cliente_id`),
  CONSTRAINT `fk_push_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `push_avisos`
--

DROP TABLE IF EXISTS `push_avisos`;
CREATE TABLE `push_avisos` (
  `clave` varchar(80) NOT NULL,
  `cliente_id` int(11) NOT NULL,
  `enviado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`clave`),
  KEY `idx_push_avisos_cliente` (`cliente_id`),
  CONSTRAINT `fk_push_avisos_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `mi_cuenta_dispositivos`
--

DROP TABLE IF EXISTS `mi_cuenta_dispositivos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `mi_cuenta_dispositivos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `token_hash` char(64) NOT NULL,
  `documento` varchar(20) NOT NULL,
  `contacto` varchar(150) NOT NULL,
  `agente` varchar(200) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `usado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `vence_en` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mi_cuenta_token` (`token_hash`),
  KEY `idx_mi_cuenta_documento` (`documento`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `equipos_autorizados`
--

DROP TABLE IF EXISTS `equipos_autorizados`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `equipos_autorizados` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(80) NOT NULL,
  `estado` enum('Pendiente','Activo','Revocado','Eliminado') NOT NULL DEFAULT 'Pendiente',
  `codigo_hash` char(64) DEFAULT NULL,
  `codigo_vence` datetime DEFAULT NULL,
  `token_hash` char(64) DEFAULT NULL,
  `creado_por` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `activado_en` datetime DEFAULT NULL,
  `usado_en` datetime DEFAULT NULL,
  `eliminado_en` datetime DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `agente` varchar(200) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_equipos_token` (`token_hash`),
  KEY `idx_equipos_codigo` (`codigo_hash`),
  KEY `fk_equipos_usuario` (`creado_por`),
  CONSTRAINT `fk_equipos_usuario` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `notificaciones`
--

DROP TABLE IF EXISTS `notificaciones`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `notificaciones` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `tipo` varchar(30) NOT NULL,
  `titulo` varchar(150) NOT NULL,
  `detalle` varchar(255) DEFAULT NULL,
  `enlace` varchar(80) DEFAULT NULL,
  `opcion` varchar(50) DEFAULT NULL,
  `clave` varchar(120) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `eliminado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_notificaciones_clave` (`clave`),
  KEY `idx_notificaciones_fecha` (`creado_en`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `notificaciones_leidas`
--

DROP TABLE IF EXISTS `notificaciones_leidas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `notificaciones_leidas` (
  `notificacion_id` int(11) NOT NULL,
  `usuario_id` int(11) NOT NULL,
  `leida_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`notificacion_id`,`usuario_id`),
  KEY `fk_notif_leidas_usuario` (`usuario_id`),
  CONSTRAINT `fk_notif_leidas_notificacion` FOREIGN KEY (`notificacion_id`) REFERENCES `notificaciones` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notif_leidas_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `combos`
--

DROP TABLE IF EXISTS `combos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `combos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `descuento` decimal(10,2) NOT NULL,
  `vigente_hasta` date DEFAULT NULL,
  `estado` enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  `creado_por` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_combos_estado` (`estado`),
  KEY `fk_combos_creado_por` (`creado_por`),
  CONSTRAINT `fk_combos_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `combos_productos`
--

DROP TABLE IF EXISTS `combos_productos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `combos_productos` (
  `combo_id` int(11) NOT NULL,
  `producto_id` int(11) NOT NULL,
  `cantidad` tinyint(4) NOT NULL DEFAULT 1,
  PRIMARY KEY (`combo_id`,`producto_id`),
  KEY `fk_combos_productos_producto` (`producto_id`),
  CONSTRAINT `fk_combos_productos_combo` FOREIGN KEY (`combo_id`) REFERENCES `combos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_combos_productos_producto` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `referidos`
--

DROP TABLE IF EXISTS `referidos`;
CREATE TABLE `referidos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `referidora_id` int(11) NOT NULL,
  `referida_id` int(11) NOT NULL,
  `pago_id` int(11) DEFAULT NULL,
  `membresia_referida_id` int(11) DEFAULT NULL,
  `membresia_referidora_id` int(11) DEFAULT NULL,
  `dias_referidora` smallint(6) NOT NULL DEFAULT 0,
  `dias_referida` smallint(6) NOT NULL DEFAULT 0,
  `como` enum('Membresia','A favor') DEFAULT NULL,
  `estado` enum('Pendiente','Otorgado','Anulado') NOT NULL DEFAULT 'Pendiente',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `otorgado_en` datetime DEFAULT NULL,
  `anulado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_referidos_referida` (`referida_id`),
  KEY `idx_referidos_referidora` (`referidora_id`),
  KEY `idx_referidos_pago` (`pago_id`),
  CONSTRAINT `fk_referidos_referidora` FOREIGN KEY (`referidora_id`) REFERENCES `clientes` (`id`),
  CONSTRAINT `fk_referidos_referida` FOREIGN KEY (`referida_id`) REFERENCES `clientes` (`id`),
  CONSTRAINT `fk_referidos_pago` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `retos`
--

DROP TABLE IF EXISTS `retos`;
CREATE TABLE `retos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `tipo` enum('visitas_mes','racha_semanas','visitas_total') NOT NULL,
  `meta` smallint(6) NOT NULL,
  `premio` varchar(150) NOT NULL,
  `dias_canje` smallint(6) NOT NULL DEFAULT 30,
  `estado` enum('Activo','Inactivo','Eliminado') NOT NULL DEFAULT 'Activo',
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `retos` (`id`, `nombre`, `tipo`, `meta`, `premio`, `dias_canje`, `estado`) VALUES
  (1,'12 visitas en el mes','visitas_mes',12,'Shaker GIRL FIT',30,'Inactivo'),
  (2,'Racha de 4 semanas','racha_semanas',4,'10% de descuento en la tienda',30,'Inactivo'),
  (3,'50 visitas','visitas_total',50,'Polo GIRL FIT',60,'Inactivo');

--
-- Table structure for table `premios_ganados`
--

DROP TABLE IF EXISTS `premios_ganados`;
CREATE TABLE `premios_ganados` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `reto_id` int(11) NOT NULL,
  `periodo` varchar(20) NOT NULL,
  `codigo` varchar(10) NOT NULL,
  `premio` varchar(150) NOT NULL,
  `estado` enum('Disponible','Canjeado','Anulado') NOT NULL DEFAULT 'Disponible',
  `ganado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `vence` date DEFAULT NULL,
  `canjeado_en` datetime DEFAULT NULL,
  `canjeado_por` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_premios_codigo` (`codigo`),
  UNIQUE KEY `uq_premios_cliente_reto_periodo` (`cliente_id`,`reto_id`,`periodo`),
  KEY `fk_premios_reto` (`reto_id`),
  KEY `fk_premios_canjeado_por` (`canjeado_por`),
  CONSTRAINT `fk_premios_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`),
  CONSTRAINT `fk_premios_reto` FOREIGN KEY (`reto_id`) REFERENCES `retos` (`id`),
  CONSTRAINT `fk_premios_canjeado_por` FOREIGN KEY (`canjeado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `pases_invitada`
--

DROP TABLE IF EXISTS `pases_invitada`;
CREATE TABLE `pases_invitada` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `documento` varchar(12) NOT NULL,
  `nombre` varchar(150) NOT NULL,
  `telefono` varchar(15) NOT NULL,
  `correo` varchar(150) NOT NULL,
  `fecha_visita` date NOT NULL,
  `estado` enum('Reservado','Usado','Vencido','Cancelado') NOT NULL DEFAULT 'Reservado',
  `usado_en` datetime DEFAULT NULL,
  `usado_por` int(11) DEFAULT NULL,
  `descuento` decimal(10,2) DEFAULT NULL,
  `oferta_enviada_en` datetime DEFAULT NULL,
  `oferta_hasta` datetime DEFAULT NULL,
  `cliente_id` int(11) DEFAULT NULL,
  `pago_id` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pases_documento` (`documento`),
  UNIQUE KEY `uq_pases_correo` (`correo`),
  UNIQUE KEY `uq_pases_telefono` (`telefono`),
  KEY `idx_pases_visita` (`fecha_visita`,`estado`),
  KEY `fk_pases_usado_por` (`usado_por`),
  KEY `fk_pases_cliente` (`cliente_id`),
  CONSTRAINT `fk_pases_usado_por` FOREIGN KEY (`usado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pases_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `ciclo_menstrual` (datos de salud: solo los ve la socia)
--

DROP TABLE IF EXISTS `ciclo_menstrual`;
CREATE TABLE `ciclo_menstrual` (
  `cliente_id` int(11) NOT NULL,
  `duracion_ciclo` tinyint(3) unsigned NOT NULL DEFAULT 28,
  `duracion_periodo` tinyint(3) unsigned NOT NULL DEFAULT 5,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `actualizado_en` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`cliente_id`),
  CONSTRAINT `fk_ciclo_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `ciclo_periodos`
--

DROP TABLE IF EXISTS `ciclo_periodos`;
CREATE TABLE `ciclo_periodos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `inicio` date NOT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ciclo_periodo` (`cliente_id`,`inicio`),
  CONSTRAINT `fk_ciclo_periodo_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `ventas`
--

DROP TABLE IF EXISTS `ventas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ventas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `cliente_id` int(11) NOT NULL,
  `pago_id` int(11) DEFAULT NULL,
  `total` decimal(10,2) NOT NULL DEFAULT 0.00,
  `entrega` enum('Inmediata','Por recoger','Por enviar','En camino','Entregado') NOT NULL DEFAULT 'Inmediata',
  `tipo_entrega` enum('Recojo','Delivery') NOT NULL DEFAULT 'Recojo',
  `direccion_envio` varchar(200) DEFAULT NULL,
  `distrito_envio` varchar(80) DEFAULT NULL,
  `referencia_envio` varchar(200) DEFAULT NULL,
  `celular_envio` varchar(15) DEFAULT NULL,
  `destino_lat` decimal(9,6) DEFAULT NULL,
  `destino_lng` decimal(9,6) DEFAULT NULL,
  `costo_envio` decimal(10,2) NOT NULL DEFAULT 0.00,
  `descuento_combo` decimal(10,2) NOT NULL DEFAULT 0.00,
  `combos_texto` varchar(255) DEFAULT NULL,
  `contraentrega` tinyint(1) NOT NULL DEFAULT 0,
  `paga_con` decimal(10,2) DEFAULT NULL,
  `clave_pedido` varchar(64) DEFAULT NULL,
  `repartidor` varchar(100) DEFAULT NULL,
  `repartidor_id` int(11) DEFAULT NULL,
  `listo_en` datetime DEFAULT NULL,
  `listo_por` int(11) DEFAULT NULL,
  `enviado_en` datetime DEFAULT NULL,
  `enviado_por` int(11) DEFAULT NULL,
  `entregado_en` datetime DEFAULT NULL,
  `entregado_por` int(11) DEFAULT NULL,
  `recordatorio_en` datetime DEFAULT NULL,
  `fecha_venta` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ventas_clave_pedido` (`clave_pedido`),
  KEY `pago_id` (`pago_id`),
  KEY `fk_ventas_cliente` (`cliente_id`),
  KEY `fk_ventas_entregado_por` (`entregado_por`),
  KEY `idx_ventas_entrega_fecha` (`entrega`,`fecha_venta`),
  KEY `fk_ventas_enviado_por` (`enviado_por`),
  KEY `idx_ventas_repartidor` (`repartidor_id`,`entrega`),
  KEY `fk_ventas_listo_por` (`listo_por`),
  CONSTRAINT `fk_ventas_cliente` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`),
  CONSTRAINT `fk_ventas_entregado_por` FOREIGN KEY (`entregado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_ventas_enviado_por` FOREIGN KEY (`enviado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_ventas_listo_por` FOREIGN KEY (`listo_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_ventas_repartidor` FOREIGN KEY (`repartidor_id`) REFERENCES `repartidores` (`id`) ON DELETE SET NULL,
  CONSTRAINT `ventas_ibfk_2` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `ventas_detalle`
--

DROP TABLE IF EXISTS `ventas_detalle`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ventas_detalle` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `venta_id` int(11) NOT NULL,
  `producto_id` int(11) NOT NULL,
  `cantidad` int(11) NOT NULL,
  `precio_unitario` decimal(10,2) NOT NULL,
  `subtotal` decimal(10,2) NOT NULL,
  `descuento_socia` decimal(10,2) NOT NULL DEFAULT 0.00,
  `descuento_combo` decimal(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `venta_id` (`venta_id`),
  KEY `ventas_detalle_ibfk_2` (`producto_id`),
  CONSTRAINT `ventas_detalle_ibfk_1` FOREIGN KEY (`venta_id`) REFERENCES `ventas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ventas_detalle_ibfk_2` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `egresos_caja`
--

DROP TABLE IF EXISTS `egresos_caja`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `egresos_caja` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `fecha` date NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `categoria` enum('Compra','Pago a proveedor','Retiro del dueño','Devolución a clienta','Luz','Agua','Alquiler','Internet y teléfono','Sueldos','Mantenimiento','Pago a repartidor','Otro') NOT NULL DEFAULT 'Otro',
  `medio` enum('Efectivo de caja','Yape/Plin','Transferencia','Tarjeta') NOT NULL DEFAULT 'Efectivo de caja',
  `motivo` varchar(200) NOT NULL,
  `usuario_id` int(11) DEFAULT NULL,
  `tipo_planilla` enum('Sueldo','Quincena','Horas','Clases','Adelanto','Bono') DEFAULT NULL,
  `periodo` char(7) DEFAULT NULL,
  `cantidad` decimal(8,2) DEFAULT NULL,
  `estado` enum('Activo','Anulado') NOT NULL DEFAULT 'Activo',
  `registrado_por` int(11) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  `anulado_por` int(11) DEFAULT NULL,
  `anulado_en` datetime DEFAULT NULL,
  `anulado_motivo` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_egresos_fecha` (`fecha`,`estado`),
  KEY `idx_egresos_medio` (`medio`,`fecha`,`estado`),
  KEY `fk_egresos_registrado` (`registrado_por`),
  KEY `fk_egresos_anulado` (`anulado_por`),
  KEY `idx_egresos_planilla` (`usuario_id`,`periodo`,`estado`),
  CONSTRAINT `fk_egresos_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_egresos_registrado` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_egresos_anulado` FOREIGN KEY (`anulado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `verificaciones_correo`
--

DROP TABLE IF EXISTS `verificaciones_correo`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `verificaciones_correo` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `correo` varchar(150) NOT NULL,
  `codigo_hash` char(64) NOT NULL,
  `intentos` tinyint(3) unsigned NOT NULL DEFAULT 0,
  `expira_en` datetime NOT NULL,
  `verificado_en` datetime DEFAULT NULL,
  `token_hash` char(64) DEFAULT NULL,
  `token_usado` tinyint(1) NOT NULL DEFAULT 0,
  `ip` varchar(45) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_verificaciones_correo` (`correo`,`id`),
  KEY `idx_verificaciones_token` (`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed

-- ============ Datos de configuración ============
USE `girlfit_db`;

-- MariaDB dump 10.19  Distrib 10.4.32-MariaDB, for Win64 (AMD64)
--
-- Host: localhost    Database: girlfit_db
-- ------------------------------------------------------
-- Server version	10.4.32-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Dumping data for table `perfiles`
--

LOCK TABLES `perfiles` WRITE;
/*!40000 ALTER TABLE `perfiles` DISABLE KEYS */;
INSERT INTO `perfiles` (`id`, `nombre`, `descripcion`, `estado`, `fecha_registro`) VALUES (1,'Admin','Acceso total al sistema','Activo','2026-09-25 04:55:50');
INSERT INTO `perfiles` (`id`, `nombre`, `descripcion`, `estado`, `fecha_registro`) VALUES (2,'Cliente','Ver rutinas y perfil propio','Eliminado','2026-09-25 04:55:50');
INSERT INTO `perfiles` (`id`, `nombre`, `descripcion`, `estado`, `fecha_registro`) VALUES (3,'Entrenadora','Gestionar rutinas y usuarios','Activo','2026-09-25 04:55:50');
INSERT INTO `perfiles` (`id`, `nombre`, `descripcion`, `estado`, `fecha_registro`) VALUES (4,'Recepcionista','cobrar y ver dashboard\n','Activo','2026-09-25 04:55:50');
/*!40000 ALTER TABLE `perfiles` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `opciones`
--

LOCK TABLES `opciones` WRITE;
/*!40000 ALTER TABLE `opciones` DISABLE KEYS */;
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (1,'Dashboard','dashboard','fas fa-tachometer-alt','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (2,'Usuarios','usuarios','fas fa-users','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (3,'Clientes','clientes','fas fa-user-friends','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (4,'Inscripción Rápida','inscripcion','fas fa-file-signature','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (5,'Asistencias','asistencias','fas fa-clipboard-check','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (6,'Perfiles','perfiles','fas fa-id-badge','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (7,'Gestión de Tienda','gestion_tienda','fas fa-store','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (8,'Membresías','membresias','fas fa-id-card','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (9,'Pagos','pagos','fas fa-money-bill-wave','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (10,'Historial Ventas','historial_ventas','fas fa-receipt','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (11,'Productos','productos','fas fa-box','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (12,'Rutinas','rutinas','fas fa-dumbbell','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (13,'Asistencia Facial LIVE','asistencia_live','fas fa-camera','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (14,'Configuración','configuracion','fas fa-cog','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (15,'Auditoría','auditoria','fas fa-shield-alt','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (16,'Reportes','reportes','fas fa-chart-line','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (17,'Cierre de Caja','caja','fas fa-cash-register','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (18,'Sedes','sedes','fas fa-map-marker-alt','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (19,'Entrenadoras','entrenadoras','fas fa-user-tie','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (20,'Espacios','espacios','fas fa-images','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (21,'Carrusel del inicio','carrusel','fas fa-photo-film','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (22,'Libro de Reclamaciones','reclamaciones','fas fa-book','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (23,'Clases','clases','fas fa-calendar-alt','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (24,'Delivery','delivery','fas fa-truck','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (25,'Tienda online','tienda_online','fas fa-globe-americas','Activo');
INSERT INTO `opciones` (`id`, `nombre`, `ruta`, `icono`, `estado`) VALUES (26,'Comunidad','comunidad','fas fa-heart','Activo');
/*!40000 ALTER TABLE `opciones` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `perfil_opciones`
--

LOCK TABLES `perfil_opciones` WRITE;
/*!40000 ALTER TABLE `perfil_opciones` DISABLE KEYS */;
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,1);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,23);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,2);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,3);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,4);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,5);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,6);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,7);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,8);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,9);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,10);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,11);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,12);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,18);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,19);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (3,3);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (3,4);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (3,5);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (3,8);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,1);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,3);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,4);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,5);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,7);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,8);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,9);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,11);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,12);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,13);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,14);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,16);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,17);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,18);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,19);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,20);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,21);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,24);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,24);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,25);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,25);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (1,26);
INSERT INTO `perfil_opciones` (`perfil_id`, `opcion_id`) VALUES (4,26);
/*!40000 ALTER TABLE `perfil_opciones` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping data for table `membresias`
--

LOCK TABLES `membresias` WRITE;
/*!40000 ALTER TABLE `membresias` DISABLE KEYS */;
INSERT INTO `membresias` (`id`, `nombre`, `precio`, `precio_oferta`, `oferta_hasta`, `duracion_dias`, `beneficios`, `estado`) VALUES (1,'Membresía interdiaria',70.00,NULL,NULL,30,'Entrena 3 días por semana (interdiario)
Zona de pesas, cardio y funcional
Ingreso rápido con reconocimiento facial
App GIRL FIT: guía de ejercicios y Mi progreso','Activo');
INSERT INTO `membresias` (`id`, `nombre`, `precio`, `precio_oferta`, `oferta_hasta`, `duracion_dias`, `beneficios`, `estado`) VALUES (2,'Membresía por 2 meses',180.00,NULL,NULL,60,'Todo lo de la membresía mensual
Precio fijo por 2 meses aunque suba la tarifa
Congela tu membresía hasta 7 días (viaje o salud)','Activo');
INSERT INTO `membresias` (`id`, `nombre`, `precio`, `precio_oferta`, `oferta_hasta`, `duracion_dias`, `beneficios`, `estado`) VALUES (3,'Membresía mensual',100.00,NULL,NULL,30,'Acceso libre todos los días
Zona de pesas, cardio y funcional
Clases grupales con reserva desde la web o la app
Rutina personalizada armada por tu entrenadora
Ingreso rápido con reconocimiento facial
App GIRL FIT: guía de ejercicios y Mi progreso','Activo');
INSERT INTO `membresias` (`id`, `nombre`, `precio`, `precio_oferta`, `oferta_hasta`, `duracion_dias`, `beneficios`, `estado`) VALUES (4,'Membresía por 3 meses',260.00,NULL,NULL,90,'Todo lo de la membresía mensual
Tu rutina se renueva cada mes
Entrena en cualquiera de nuestras sedes
Congela tu membresía hasta 15 días','Activo');
INSERT INTO `membresias` (`id`, `nombre`, `precio`, `precio_oferta`, `oferta_hasta`, `duracion_dias`, `beneficios`, `estado`) VALUES (5,'Membresía por 6 meses',350.00,NULL,NULL,180,'Todo lo de la membresía por 3 meses
El mejor precio por mes
Seguimiento mensual de tu progreso con tu entrenadora
Congela tu membresía hasta 30 días','Activo');
/*!40000 ALTER TABLE `membresias` ENABLE KEYS */;
UNLOCK TABLES;
UPDATE `membresias` SET `dias_congelamiento` = CASE WHEN `duracion_dias` >= 180 THEN 30 WHEN `duracion_dias` >= 90 THEN 15 WHEN `duracion_dias` >= 60 THEN 7 ELSE 0 END;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed
