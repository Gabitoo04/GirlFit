# GIRL FIT - Panel del personal en React (Vite)

Menú lateral fijo y cambio de módulo sin recargar. El servidor (backend/src/app.js) entrega `dist/index.html`
en cualquier pantalla del sistema (/dashboard, /clientes...) con la misma validación de sesión y permisos,
`dist/acceso.html` en /login y /recuperar, y los archivos en `/panel-app/`.

- `npm run build:panel` (desde la raíz): compila. `npm run dev` y `npm start` lo hacen solos antes de arrancar.
  Sin compilar, el servidor responde "El panel no está compilado".
- `npm run dev:panel` (desde la raíz): Vite con recarga al instante en http://localhost:5173/panel-app/
  (necesita el servidor de GIRL FIT encendido en el puerto 3000).
- `pwa/`: manifiesto y service worker de la app instalable del panel (el servidor los entrega en la raíz).

## Módulos

Cada módulo está en `src/modulos/<Nombre>.jsx` (modelo: `Sedes.jsx`) y se registra en `REACT` y en el menú
(`GRUPOS`) de `src/nucleo/modulos.js`. Un módulo nuevo también va en `backend/src/config/pantallasPanel.js`.

Piezas comunes: `nucleo/api.js` (llamadas), `nucleo/avisos.js` (SweetAlert), `nucleo/tiempoReal.js`,
`nucleo/validar.js` y `componentes/Campos.jsx` (mismas reglas que el servidor), `componentes/Paginado.jsx`,
`componentes/Varios.jsx` (Kpi, nombres y apellidos, gráficos), `nucleo/util.js` (fechas, fotos),
`nucleo/escaneoFacial.js` (cámara y escaneo guiado), `estilos/` (estilos generales del panel y del ingreso).
