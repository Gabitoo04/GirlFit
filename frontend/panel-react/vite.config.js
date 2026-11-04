// Panel del personal en React (Vite). El servidor Express entrega dist/index.html en /dashboard y los archivos
// en /panel-app/. Para programar con recarga al instante: npm run dev (http://localhost:5173/panel-app/),
// que pasa al servidor de GIRL FIT (puerto 3000) todo lo demás: API, WebSocket, estilos y módulos antiguos.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const pagina = (f) => fileURLToPath(new URL(f, import.meta.url));

export default defineConfig({
  plugins: [react()],
  base: '/panel-app/',
  // Tres páginas: el panel (index.html), el ingreso / recuperar contraseña (acceso.html, sin menú ni sesión) y el
  // portal del repartidor (repartidor.html, en su celular)
  build: { outDir: 'dist', emptyOutDir: true, rollupOptions: { input: { index: pagina('index.html'), acceso: pagina('acceso.html'), repartidor: pagina('repartidor.html') } } },
  server: {
    port: 5173,
    proxy: { '^/(?!panel-app).*': { target: 'http://localhost:3000', ws: true } }
  }
});
