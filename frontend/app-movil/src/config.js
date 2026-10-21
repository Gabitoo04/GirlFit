// Dirección del servidor de GIRL FIT (la misma API que usa la página web).
// Con el túnel de Tailscale es la dirección pública; si algún día hay dominio propio, se cambia solo aquí.
export const API_URL = 'https://gabriel.tailf6d62b.ts.net';

// Versión de la app (la de app.json). Se muestra en el ingreso y en la cabecera para saber qué APK está instalado.
import { expo } from '../app.json';
export const VERSION = expo.version;
