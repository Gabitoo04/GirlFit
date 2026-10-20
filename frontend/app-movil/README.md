# GIRL FIT - App de las clientas (React Native + Expo)

App nativa para las socias: membresía, rutina con guía de ejercicios, reserva de clases y progreso.
Usa la misma API del sistema (`/api/publico/mi-cuenta/...`); en vez de cookies envía un token
(`Authorization: Bearer`) que el servidor entrega al ingresar y que se guarda cifrado con SecureStore.

## Estructura

```
App.js                  Punto de entrada: ingreso o cuenta según haya token
src/config.js           Dirección del servidor (API_URL)
src/api.js              Llamadas a la API y manejo del token
src/tema.js             Colores de GIRL FIT
src/componentes.js      Tarjeta, Boton, Etiqueta, MensajeError
src/pantallas/          Ingreso, Principal (pestañas), Inicio, Rutina, Clases, Progreso
```

## Probar en el celular (Expo Go)

1. Instala **Expo Go** desde Play Store.
2. Con el servidor de GIRL FIT y el túnel encendidos:
   ```
   cd frontend/app-movil
   npm install
   npx expo start --tunnel
   ```
3. Escanea el código QR con Expo Go.

## Generar el APK (EAS, en la nube de Expo)

```
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build -p android --profile preview
```
