-- =============================================
-- GIRL FIT - Elegir entrenadora desde la web y beneficios de las membresías (27/10/2026)
-- =============================================
-- 1) La clienta elige con quién entrenar desde la página web (Mi cuenta). La solicitud le llega a la
--    entrenadora: aviso en la campana del panel y correo, si su ficha está ligada a una cuenta del sistema
--    (entrenadoras.usuario_id). Recepción/Admin y la entrenadora la aceptan o rechazan en el módulo Solicitudes.
--    Nunca se borra: la clienta la "cancela" y una aceptada pasa a "Finalizada" cuando acepta otra.
-- 2) notificaciones.usuario_id: aviso solo para una persona (la entrenadora elegida).
-- 3) Beneficios de cada membresía (solo si aún tenían el texto de relleno "Aún no hay beneficios").

ALTER TABLE entrenadoras
  ADD COLUMN IF NOT EXISTS usuario_id INT NULL AFTER sede_id,
  ADD KEY IF NOT EXISTS fk_entrenadoras_usuario (usuario_id);
ALTER TABLE entrenadoras
  ADD CONSTRAINT fk_entrenadoras_usuario FOREIGN KEY IF NOT EXISTS (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS solicitudes_entrenadora (
  id INT NOT NULL AUTO_INCREMENT,
  cliente_id INT NOT NULL,
  entrenadora_id INT NOT NULL,
  objetivo VARCHAR(60) NOT NULL,
  horario VARCHAR(60) NOT NULL,
  mensaje VARCHAR(300) NULL,
  estado ENUM('Pendiente','Aceptada','Rechazada','Cancelada','Finalizada') NOT NULL DEFAULT 'Pendiente',
  respuesta VARCHAR(255) NULL,
  respondido_por INT NULL,
  respondido_en DATETIME NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_solicitudes_estado (estado, creado_en),
  KEY fk_solicitudes_cliente (cliente_id),
  KEY fk_solicitudes_entrenadora (entrenadora_id),
  KEY fk_solicitudes_respondido_por (respondido_por),
  CONSTRAINT fk_solicitudes_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id),
  CONSTRAINT fk_solicitudes_entrenadora FOREIGN KEY (entrenadora_id) REFERENCES entrenadoras (id),
  CONSTRAINT fk_solicitudes_respondido_por FOREIGN KEY (respondido_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE notificaciones
  ADD COLUMN IF NOT EXISTS usuario_id INT NULL AFTER opcion,
  ADD KEY IF NOT EXISTS idx_notificaciones_usuario (usuario_id);

-- Módulo "Solicitudes" del panel: Admin, Entrenadora y Recepcionista
INSERT INTO opciones (id, nombre, ruta, icono, estado)
  SELECT 24, 'Solicitudes de entrenamiento', 'solicitudes', 'fas fa-hand-holding-heart', 'Activo'
  WHERE NOT EXISTS (SELECT 1 FROM opciones WHERE ruta = 'solicitudes');
INSERT IGNORE INTO perfil_opciones (perfil_id, opcion_id)
  SELECT p.id, o.id FROM perfiles p JOIN opciones o ON o.ruta = 'solicitudes' WHERE p.nombre IN ('Admin', 'Entrenadora', 'Recepcionista');

-- Beneficios (uno por línea). Los ahorros frente a pagar mes a mes los calcula la web con los precios del día.
UPDATE membresias SET beneficios = CONCAT_WS('\n',
  'Entrena 3 días por semana (interdiario)',
  'Zona de pesas, cardio y funcional',
  'Elige a tu entrenadora desde la web',
  'Ingreso rápido con reconocimiento facial',
  'App GIRL FIT: guía de ejercicios y Mi progreso')
WHERE id = 1 AND (beneficios IS NULL OR beneficios REGEXP '^(a[uú]n no hay|no hay|sin) ');

UPDATE membresias SET beneficios = CONCAT_WS('\n',
  'Acceso libre todos los días',
  'Zona de pesas, cardio y funcional',
  'Clases grupales con reserva desde la web o la app',
  'Elige a tu entrenadora desde la web',
  'Rutina personalizada armada por tu entrenadora',
  'Ingreso rápido con reconocimiento facial',
  'App GIRL FIT: guía de ejercicios y Mi progreso')
WHERE id = 3 AND (beneficios IS NULL OR beneficios REGEXP '^(a[uú]n no hay|no hay|sin) ');

UPDATE membresias SET beneficios = CONCAT_WS('\n',
  'Todo lo de la membresía mensual',
  'Precio fijo por 2 meses aunque suba la tarifa',
  'Congela tu membresía hasta 7 días (viaje o salud)')
WHERE id = 2 AND (beneficios IS NULL OR beneficios REGEXP '^(a[uú]n no hay|no hay|sin) ');

UPDATE membresias SET beneficios = CONCAT_WS('\n',
  'Todo lo de la membresía mensual',
  'Tu rutina se renueva cada mes',
  'Entrena en cualquiera de nuestras sedes',
  'Congela tu membresía hasta 15 días')
WHERE id = 4 AND (beneficios IS NULL OR beneficios REGEXP '^(a[uú]n no hay|no hay|sin) ');

UPDATE membresias SET beneficios = CONCAT_WS('\n',
  'Todo lo de la membresía por 3 meses',
  'El mejor precio por mes',
  'Seguimiento mensual de tu progreso con tu entrenadora',
  'Congela tu membresía hasta 30 días')
WHERE id = 5 AND (beneficios IS NULL OR beneficios REGEXP '^(a[uú]n no hay|no hay|sin) ');
