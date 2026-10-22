-- 22/10/2026: la cámara aprende con el uso. Además de los 5 patrones del registro, guarda hasta 5 "aprendidos"
-- cuando reconoce a alguien con mucha seguridad (como máximo uno por día); el más antiguo se reemplaza.
-- Los del registro nunca se tocan. Borrar los datos biométricos borra ambos.
ALTER TABLE patrones_faciales
  ADD COLUMN origen VARCHAR(10) NOT NULL DEFAULT 'registro' AFTER modelo;
