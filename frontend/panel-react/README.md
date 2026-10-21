# GIRL FIT - Panel del personal en React (Vite)

Menú lateral fijo y cambio de módulo sin recargar. El servidor (backend/src/app.js) entrega `dist/index.html`
en `/dashboard` (con la misma validación de sesión y permisos) y los archivos en `/panel-app/`.

- `npm run build:panel` (desde la raíz): compila. `npm run dev` y `npm start` lo hacen solos antes de arrancar.
- `npm run dev:panel` (desde la raíz): Vite con recarga al instante en http://localhost:5173/panel-app/
  (necesita el servidor de GIRL FIT encendido en el puerto 3000).
- Sin compilar, o con `PANEL_REACT=false` en backend/.env, se usa el panel antiguo dentro del marco de siempre.

## Migración módulo por módulo

Los módulos que todavía no están en React se muestran con su página antigua (frontend/panel/views) dentro de un
marco, sin su menú. Para pasar uno a React: crear `src/modulos/<Nombre>.jsx` siguiendo `src/modulos/Sedes.jsx`
(el módulo modelo) y registrarlo en `REACT` de `src/nucleo/modulos.js`.

Piezas comunes: `nucleo/api.js` (llamadas), `nucleo/avisos.js` (SweetAlert), `nucleo/tiempoReal.js`,
`nucleo/validar.js` y `componentes/Campos.jsx` (mismas reglas que el servidor), `componentes/Paginado.jsx`,
`componentes/Varios.jsx` (Kpi, nombres y apellidos, gráficos), `nucleo/util.js` (fechas, fotos).
