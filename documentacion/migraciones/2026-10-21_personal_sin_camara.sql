-- 21/10/2026: el personal ya no marca su turno con la cámara (todos usan "Iniciar mi turno").
-- Se borra el patrón del rostro que se había sacado de su foto de perfil (Ley 29733: no guardar biometría sin uso).
-- La foto de perfil se conserva (avatar). Las columnas quedan, sin datos.
UPDATE usuarios SET asistencia_facial = 0, asistencia_facial_en = NULL, descriptor_facial = NULL, modelo_facial = NULL;
