// Dirección del servidor de GIRL FIT (la misma API que usa la página web).
// Servidor de prueba en la nube (AWS). Antes era el túnel de Tailscale de la laptop; si hay dominio propio, se cambia solo aquí.
export const API_URL = 'https://girlfit-gym.duckdns.org';

// Versión de la app (la de app.json). Se muestra en el ingreso y en la cabecera para saber qué APK está instalado.
import { expo } from '../app.json';
export const VERSION = expo.version;
