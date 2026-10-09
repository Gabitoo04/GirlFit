# GIRL FIT — Informe técnico de revisión y avances

**Fecha:** 08/10/2026
**Alcance:** revisión completa del sistema (backend, frontend, base de datos), correcciones aplicadas, limpieza y prueba del nuevo motor de reconocimiento facial.

---

## 0. Estado de las tareas de base de datos

| # | Acción | Estado |
|---|---|---|
| 1 | Corregir horas guardadas con +5 h ([script](migraciones/2026-10-08_fix_horas_utc.sql)) | ✅ Aplicado el 08/10. Conteos exactos (13 / 7 / 13 / 2) y verificado contra la bitácora. |
| 2 | Limpieza del esquema ([script](migraciones/2026-10-08_limpieza_esquema.sql)) | ✅ Aplicado. El bloque 6 (FK a `RESTRICT`) falló la primera vez: MariaDB no permite borrar y recrear una FK con el mismo nombre en una sola sentencia. Se separó en dos sentencias, se aplicó y el script quedó corregido. |
| 3 | Dar permisos a Recepción | ⏳ **Tuyo:** en **Perfiles → Recepcionista**, marcar *Asistencias*, *Asistencia Facial LIVE* y *Clientes*. Hoy solo tiene Dashboard, Inscripción y Configuración. |
| 4 | Probar el escaneo de Inscripción con cámara real | ⏳ **Tuyo:** Inscripción → *Registrar Rostro* → *Iniciar Escaneo*. Si falla, revisar la consola del navegador (F12). |
| 5 | Regenerar `database.sql` | ✅ Generado desde la BD real: 18 tablas + datos de configuración (perfiles, módulos, permisos, planes), sin datos personales. Validado importándolo en una BD de prueba. Es **solo para instalación nueva** (borra y recrea las tablas). |
| 6 | Activar modo estricto de MySQL | ⏳ **Tuyo (opcional):** editar `my.ini` de XAMPP (ver bloque 7 del script de limpieza) y reiniciar MySQL. |

Respaldos (la carpeta `backups/` está en `.gitignore` porque contiene DNI y datos personales):
- `backups/girlfit_db_antes_fix_horas_*.sql`
- `backups/girlfit_db_antes_migraciones_20261008.sql` (justo antes de aplicar ambos scripts)

**Seguridad:** MySQL usa `root` **sin contraseña** (configuración por defecto de XAMPP). Es aceptable en tu laptop, pero antes de instalarlo en una sede hay que crear un usuario propio para la app con contraseña y permisos solo sobre `girlfit_db`.

---

## 1. Errores corregidos

### Funcionalidades que estaban rotas
| Módulo | Problema | Corrección |
|---|---|---|
| Inscripción (escaneo facial) | El escaneo exigía poses exactas con una heurística frágil (con gorra o lentes nunca avanzaba) y el botón se activaba antes de que cargaran los modelos de IA, así que fallaba en silencio. | El botón espera a cámara + IA. Si la pose no se reconoce en 5 s, guarda el rostro igual. Sin detecciones solapadas; se detiene al cerrar el panel. |
| Tienda (ventas) | 4 fallos encadenados: no se enviaba la clienta, columna `estado` inexistente, método "POS" inválido, `fecha_pago` NULL. | Selector de clienta en el carrito. Precio y stock se validan en la BD, no en el navegador. |
| Inscripción | El método de pago no se enviaba (todo quedaba "Efectivo"). El monto venía del navegador. Correo vacío chocaba con el índice UNIQUE. | Se envía el método. El precio sale del catálogo. Vacíos = NULL. Al reactivar una clienta eliminada se borra su biometría anterior. |
| Clientes | Botón de huella llamaba a una función inexistente. Falso "ya pertenece a otro cliente" al editar. Nombres con apóstrofe rompían los botones. | Función creada. Búsqueda de duplicados corregida (`correo IS NULL` coincidía con cualquiera). Nombres escapados. |
| Asistencias | Todo salía en rojo (`'Ingreso Exitoso'` no estaba en la lista). Método siempre "Facial / Automático". | Badge correcto. Método extraído de las observaciones. |
| Escáner en vivo | Quedaba el recuadro "Desconocido" al apagar la cámara. Los logs se mezclaban entre personas. "Ya registró hoy" salía como error rojo. | Corregido; "ya registrada hoy" en azul. Reintento automático si falla la red. |
| Dashboard | "Membresías activas" siempre 0 (consultaba el catálogo). | Cuenta `clientes_membresias` vigentes (pasó de 0 a 13). |
| Pagos | El selector "Selecciona un cliente" mostraba al **staff**. | Ahora lista clientas. |
| Fechas | Sequelize guardaba en UTC (+5 h): pagos después de las 19:00 contaban como del día siguiente. | `timezone: '-05:00'`. Datos antiguos: ver pendiente #1. |
| Consulta DNI | Sin timeout: podía colgar la inscripción. | Corta a los 8 s y deja escribir el nombre a mano. |
| Arranque | `npm start` apuntaba a un archivo inexistente. 3 imports con mayúsculas incorrectas (rompían en Linux). `.env` se buscaba en la carpeta equivocada. `config_web` leía un archivo inexistente. | Corregidos. |

### Seguridad
- **Todas las APIs internas exigen sesión** (antes `/api/clientes`, pagos, productos, etc. eran públicas). Solo quedan públicas login, recuperación de contraseña y `config_web` (la usa la web pública).
- `/api/asistencias/patrones` entregaba **todos los datos biométricos sin login**. Ahora requiere el módulo *Asistencia Facial LIVE*.
- Registro de huella: cualquiera podía registrar una huella a cualquier clienta. Ahora requiere sesión; el challenge es de un solo uso y se guarda en la sesión; el dominio ya no está fijo en `localhost:3000`.
- Logos: se podía borrar o copiar cualquier archivo del servidor con rutas `../../`. Corregido.

---

## 2. Permisos (perfiles → perfil_opciones → opciones)

**Antes:** el backend tenía roles fijos en el código (`'Admin', 'Recepcionista'`), que contradecían lo configurado en Perfiles. Ejemplo: Entrenadora veía *Inscripción* en el menú pero el backend le respondía 403.

**Ahora:** una sola fuente de verdad, la tabla `perfil_opciones`, que el Admin edita desde el frontend.
- El backend valida cada API contra los módulos del perfil (`requireOpcion` en `middlewares/authMiddleware.js`).
- Los cambios aplican **al instante** al editar un perfil (caché invalidada; máx. 30 s en cualquier otro caso).
- Si alguien escribe la URL de un módulo que no tiene, se le redirige a su primer módulo permitido.
- El Admin siempre tiene acceso total.

APIs compartidas (se permite si el perfil tiene **alguno** de los módulos):

| API | Módulos que dan acceso |
|---|---|
| `GET /api/clientes` | clientes, asistencias, membresias, pagos, productos |
| `GET /api/catalogo` | membresias, inscripcion, pagos |
| `/api/asistencias/registrar`, `/hoy` | asistencias, asistencia_live |
| `/api/asistencias/patrones` | asistencia_live |
| `/api/pagos` | pagos, historial_ventas |
| `/api/productos` | productos, gestion_tienda |
| `GET /api/perfiles` | perfiles, usuarios |
| Logos y `config_web` (escritura) | configuracion, gestion_tienda |

Verificado simulando sesiones de Admin, Recepcionista, Entrenadora, un perfil sin módulos y sin sesión.

**Perfiles nuevos:** `usuarios.perfil` era un ENUM fijo (Admin/Entrenadora/Recepcionista) y un perfil creado desde el frontend no se podía asignar. Ya es texto con FK a `perfiles.nombre`: cualquier perfil activo se puede asignar, y renombrar un perfil actualiza a sus usuarios. Nota: un usuario con sesión abierta ve el nombre nuevo de su perfil recién al volver a iniciar sesión.

---

## 3. Base de datos — opinión

**Bien:** relaciones principales correctas (clientas → membresías → pagos → ventas), tabla puente `perfil_opciones` con clave compuesta, borrado lógico con `estado`.

**Problemas** (todos corregidos con la migración de limpieza, ya aplicada):
1. Tablas sin uso: `credenciales_biometricas` (login biométrico del staff, ya eliminado) y `producto_imagenes` (sus 2 imágenes ya están en `productos.imagenes`, verificado).
2. `usuarios.perfil` como ENUM fijo (ver sección 2).
3. **Borrado en cascada del historial:** borrar físicamente un producto o una clienta elimina sus ventas, pagos y asistencias. Se propone `RESTRICT`.
4. Fechas sin valor por defecto (`pagos.fecha_pago`, `fecha_registro`).
5. Índices UNIQUE duplicados; columnas sin uso (`clientes.biometria`, `productos.imagenes_extra`); perfil "Cliente" huérfano; falta la opción "Actividad".
6. MySQL no está en modo estricto: un valor inválido en un ENUM se guarda como `''` sin error.

**Para más adelante** (no incluido en la migración):
- `clientes_membresias.tipo` copia el **nombre** del plan en vez de una FK a `membresias`: renombrar un plan rompe el vínculo.
- `asistencias` no tiene columna de método (hoy va dentro de `observaciones`). Agregarla junto con el módulo facial nuevo.
- `patrones_faciales` necesitará una columna `modelo` (ver sección 5).

---

## 4. Limpieza realizada

Borrado con `git rm` (recuperable desde el historial):

| Archivo | Motivo |
|---|---|
| `fix_backend.js`, `fix_backend2.js`, `fix_backend3.js` | Parches temporales ya aplicados. |
| `controllers/webauthnController.js`, `services/webauthnService.js`, `routes/webauthnRoutes.js` | Login biométrico del staff (desactivado). La huella de **clientas** se mantiene. |
| `frontend/js/auth.js` → `vincularBiometria`, `loginBiometrico`, `handleRegister` | Sin botones ni formularios que las usen; `/api/registro` no existía. |
| Librería `@simplewebauthn/browser` en `login.html` y `dashboard.html` | Solo la usaba el login biométrico. |
| `routes/uploadRoutes.js` y carpeta `uploads/` | Nunca se montó; las imágenes se guardan en la BD. |
| `repositories/asistenciaRepository.js` | Sin uso; usaba columnas que no existen. |
| `paginaweb/pages/api/plantillas/[id]/aplicar.js` | Archivo de otro proyecto (importaba controladores inexistentes). |
| Modelos face-api sin uso (edad/género, expresiones, MTCNN, SSD, landmarks tiny) y los `-shard` duplicados de los 3 modelos en uso | Solo se usan 3 modelos. ⚠️ En un primer momento se borraron por error los `.bin` (que son los que sus manifiestos usan), lo que rompió la carga de la IA en Inscripción y Clientes. Se restauraron y se verificó que cada manifiesto encuentra su archivo y que el servidor lo entrega (HTTP 200). |
| `simularEscaneoHuella` en `asistencias.js` | Código muerto que mostraba "Ingreso exitoso" sin registrar nada. |
| Rutas estáticas `/vistas`, `/estilos`, `/scripts`, `/imagenes` en `app.js` | Carpetas inexistentes. |

**No borrado (a decidir):** hay dos `package.json` (raíz y `backend/`) con dependencias duplicadas. El de la raíz arranca `backend/src/app.js` y el de `backend/` arranca `src/server.js`. Conviene quedarse con uno.

---

## 5. Reconocimiento facial — prueba del nuevo motor

### Decisión
- **Motor:** modelos de [InsightFace](https://github.com/deepinsight/insightface) (detector SCRFD + reconocedor ArcFace) ejecutados con `onnxruntime-node` dentro del backend Node. No requiere Python.
- **Comunicación:** WebSocket (socket.io); el reconocimiento se hace en el servidor, así los patrones faciales nunca salen al navegador.
- **Licencia:** los modelos de InsightFace son **solo para uso no comercial**. Válido para el proyecto de estudiante. **Antes de alquilar** el sistema (incluido el uso real en las 2 sedes) hay que licenciarlos (`recognition-oss-pack@insightface.ai`) o cambiar a YuNet (MIT) + SFace (Apache 2.0).
- **Diseño intercambiable:** `backend/src/services/facial/motorInsightFace.js` expone solo `detectar()` y `extraerDescriptores()`. Cambiar de modelo = cambiar ese archivo.

### Resultados (laptop: AMD Ryzen 7 4700U, 8 hilos, sin GPU dedicada)
Imagen de prueba con **6 rostros**, procesando los 6 en cada cuadro (peor caso: 6 personas nuevas a la vez).
Script reproducible: `node backend/tools/benchmark-facial.js [imagen.jpg]`.

| Configuración | ms por cuadro | Cuadros/s | Otra foto (misma persona) | Gorra simulada: detectados / aciertos | Gorra: similitud mín. misma persona / máx. otra |
|---|---|---|---|---|---|
| buffalo_s @640 | 64 | **15.7** | 6/6 | 5/6 detectados | 0.67 / 0.25 |
| buffalo_s @320 | 55 | 18.3 | 6/6 | 5/6 detectados | 0.23 / 0.22 ⚠️ sin margen |
| **híbrido @640** (det. buffalo_l + rec. buffalo_s) | 144 | **7.0** | 6/6 | **6/6** | 0.36 / 0.23 |
| híbrido @480 | 94 | 10.6 | 6/6 | 5/6 detectados | 0.65 / 0.22 |
| buffalo_l @640 | 342 | 2.9 | 6/6 | 6/6 | 0.53 / 0.20 |

Comparar 6 rostros contra **500 clientas × 5 patrones**: **10 ms** (no es un cuello de botella).

### Hallazgo importante de rendimiento
Con la configuración por defecto de ONNX, detector y reconocedor **se estorbaban**: cada sesión deja sus hilos en espera activa y le roba CPU a la otra. Desactivarlo (`allow_spinning: '0'`) hizo el proceso **3.6 veces más rápido** (de 4.3 a 15.7 cuadros/s). Ya está aplicado en el motor.

### Recomendación
1. **Usar el híbrido @640.** Es la única configuración rápida que detectó los 6 rostros con gorra. 7 cuadros/s es el **peor caso**; con seguimiento de rostros (el descriptor se calcula solo cuando aparece una persona nueva) el ritmo normal queda limitado por la detección (~90 ms → ~10 cuadros/s).
2. Si en la práctica no hay problemas con gorras, **buffalo_s @640** duplica la velocidad. Se cambia con una variable de configuración.
3. **Umbral de reconocimiento:** empezar en ~0.40 y confirmar a la persona en 2 de 3 cuadros. Con gorra, la similitud de la misma persona bajó hasta 0.36: por eso, al registrar a una clienta que suele venir con gorra, conviene capturar también una muestra **con gorra**. Calibrar con datos reales.

### Limitaciones de la prueba (importante)
- Una sola imagen con 6 rostros y una gorra **simulada** (franja negra + sombra), no gorras reales. Sirve para comparar configuraciones entre sí, no como medida de precisión definitiva.
- Antes de producción: registrar a 10–20 personas reales y probar con y sin gorra, lentes y de perfil.

### Consecuencias de migrar
- Los 96 patrones actuales (face-api, 128 valores) **no son compatibles** con el modelo nuevo (512 valores): hay que volver a escanear a las clientas.
- Agregar columna `modelo` a `patrones_faciales` para no mezclar patrones de modelos distintos.
- Los modelos (~200 MB) están en `backend/models-ia/`, excluida de git por tamaño y licencia.

---

## 5b. Módulo facial implementado (WebSocket + InsightFace)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Motor | `backend/src/services/facial/motorInsightFace.js` | Detección SCRFD + reconocimiento ArcFace (intercambiable). |
| Configuración | `backend/src/services/facial/index.js` | `FACIAL_PAQUETE` (por defecto `hibrido`), `FACIAL_TAM` (640), `FACIAL_UMBRAL` (0.40) en `.env`. |
| Galería | `backend/src/services/facial/galeria.js` | Patrones del modelo activo en memoria; se recarga al registrar/borrar patrones o editar/eliminar clientas. |
| Validación | `backend/src/services/facial/patrones.js` | Rechaza vectores inválidos y rostros ya registrados a **otra** clienta (similitud ≥ 0.50). |
| Registro | `POST /api/facial/analizar` + `frontend/js/escaneoFacial.js` | Escaneo guiado de Inscripción y Clientes: el servidor detecta, valida calidad (1 sola persona, tamaño, nitidez), estima la pose y calcula el descriptor. |
| Asistencia LIVE | `backend/src/sockets/asistenciaFacial.js` + `frontend/js/asistencia_live.js` | socket.io en `/asistencia-facial`. Seguimiento de rostros: se confirma a la persona con 2 de 3 coincidencias y luego solo se sigue (re-verifica cada 20 cuadros). El **servidor** registra la asistencia (una vez por persona, 5 min de espera entre registros). |

**Cambios relacionados:**
- face-api.js y sus modelos se eliminaron del frontend; los patrones biométricos ya **no viajan al navegador** (se quitó `/api/asistencias/patrones`).
- `patrones_faciales.modelo` (migración [`2026-10-08_patrones_modelo.sql`](migraciones/2026-10-08_patrones_modelo.sql), aplicada): los 101 patrones antiguos quedaron como `faceapi_128` y la tabla de Clientes muestra **"Re-escanear"** en las 6 clientas afectadas.
- Bug corregido de la versión anterior: la pantalla LIVE mostraba "Fallo de conexión" tras cada ingreso exitoso porque intentaba reproducir un `<audio>` inexistente.

**Prueba de punta a punta** (servidor real, galería y registro de asistencia simulados para no escribir en la BD, foto con 6 personas):
- 1.er cuadro: 6 "analizando"; 2.º cuadro: las 6 reconocidas.
- Ritmo estable: **7.8 cuadros/s** con 6 personas en cámara (ida y vuelta completa por WebSocket).
- 6 asistencias registradas, una por persona, sin duplicados; cuadros extra enviados a la vez se descartan ("ocupado"), no se encolan.
- Permisos: sin sesión → 401; perfil sin "Asistencia Facial LIVE" → conexión rechazada.
- Validación: rechaza patrones de face-api (128 valores) y detecta el mismo rostro como duplicado.
- Limitación: la similitud de 100% en la prueba se debe a que se usó la misma foto; con personas reales será menor (por eso el umbral de 0.40).

## 5c. Dependencias

Había **dos `node_modules`** (raíz 41 MB + `backend/` 369 MB) y dos `package.json`. Node siempre resolvía los paquetes desde `backend/`, así que el de la raíz solo ocupaba espacio (sus únicos paquetes propios, `glob` y `multer`, no se usaban). Ahora:
- **Un solo `node_modules`** en `backend/`.
- El `package.json` de la raíz es solo un lanzador (sin dependencias): `npm run dev` y `npm start` funcionan igual que antes, y `npm install` en la raíz instala el backend.
- `sharp` pasó a dependencias de producción (decodifica los cuadros de la cámara).

## 6. Siguientes pasos propuestos
1. Completar los pendientes de la sección 0 (permisos de Recepción).
2. ~~WebSocket, pantalla LIVE, registro en Inscripción/Clientes, columna `modelo`~~ ✅ hecho (sección 5b).
3. **Re-escanear a las 6 clientas** marcadas "Re-escanear" en Clientes.
4. Prueba con personas reales (con y sin gorra) para calibrar el umbral.
5. Seguridad: recuperación de contraseña con límite de intentos, sesión regenerada al iniciar sesión, escapar HTML en el resto de módulos, campos permitidos en los CRUD, anulación de pagos en vez de borrado.
6. Consentimiento biométrico y HTTPS; después, multi-sede.
