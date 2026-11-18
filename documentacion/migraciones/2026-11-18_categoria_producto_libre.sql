-- Categoría de productos con nombre propio (18/11/2026).
-- Antes era una lista fija (ENUM) y lo que no encajaba quedaba como "Otro". Ahora es texto: el panel ofrece las de
-- siempre y, al elegir "Otro", deja escribir el nombre (por ejemplo "Toallas"). Las categorías actuales no cambian.
ALTER TABLE productos MODIFY categoria VARCHAR(40) NOT NULL DEFAULT 'Suplementos';
