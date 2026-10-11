# GIRL FIT — Informe técnico (versión 3.2)

**Fecha:** 09/10/2026 · **Reemplaza a:** `historial/INFORME_TECNICO_2026-10-08.md` (se conserva como historial de la revisión inicial y de la prueba del motor facial)
**Resumen de cambios:** `CAMBIOS_V3.2.md` · **Uso de pantallas:** `MANUAL_DE_USO.md`

---

## 1. Arquitectura

| Capa | Tecnología |
|---|---|
| Servidor | Node.js + Express 5 (errores async al manejador central) |
| Datos | MySQL / MariaDB (XAMPP) con Sequelize 6 y `mysql2` (consultas parametrizadas) |
| Sesiones | `express-session` + `express-mysql-session` (tabla `sessions`), cookie `girlfit.sid` HttpOnly, SameSite=Lax |
| Sistema interno | HTML + Bootstrap 5 + JavaScript, SweetAlert2, Chart.js 4 |
| Página web pública | `paginaweb/` (HTML + Bootstrap 5, tema oscuro), Leaflet para el mapa |
| Reconocimiento facial | InsightFace (SCRFD + ArcFace) con `onnxruntime-node`, por WebSocket (socket.io `/asistencia-facial`) |
| Pagos en línea | Adaptador intercambiable: Mercado Pago (Checkout API) o simulador |
| Correo | Nodemailer (Gmail con contraseña de aplicación) |

### Arquitectura en capas (`backend/src`)

```
routes/        Solo rutas, permisos (requireOpcion) y límites por IP. Sin lógica.
controllers/   Leen la petición, llaman al servicio, registran la bitácora y responden. Sin SQL.
services/      Reglas del negocio y validaciones (renovación, pagos, consentimiento, ofertas...).
repositories/  Acceso a datos de los módulos CRUD (clientas, productos, pagos, sedes, entrenadoras...).
models/        Modelos Sequelize (tablas).
utils/         Errores (AppError), validaciones, precios, CSV.
middlewares/   Sesión y permisos, límites de intentos.
sockets/       Asistencia facial en vivo (WebSocket).
```

**Regla de acceso a datos:** los módulos CRUD usan su repositorio o su modelo Sequelize. Los servicios de **lectura de varias tablas** (reportes, auditoría, caja, dashboard, avisos) consultan con SQL directo (`mysql2`), porque son consultas de agregación más claras y rápidas que con el ORM. Nunca hay SQL en rutas ni controladores.

**Listados grandes:** Clientes, Pagos y Membresías aceptan `?pagina=&por_pagina=&q=` (`utils/paginacion.js`) y devuelven `{ filas, total, pagina, paginas }`; sin `pagina` devuelven la lista completa (la usan los selectores de otras pantallas). En el navegador, `crearListadoPaginado` (`common.js`). El menú lateral se genera en `frontend/js/menu.js`.

Convenciones: archivos en camelCase (los modelos en PascalCase, convención de Sequelize); errores con `AppError` y el manejador central; todos los textos al usuario en español.

## 2. Seguridad y permisos

- **Permisos dinámicos:** `requireOpcion(...rutas)` valida cada API contra `perfiles → perfil_opciones → opciones` (caché que se invalida al editar un perfil). El Admin pasa siempre.
- **Pantallas protegidas en el servidor:** `destinoPantalla()` (authMiddleware) entrega cada pantalla del sistema solo con sesión y con el permiso de ese módulo; la dirección se normaliza (mayúsculas, `%2E`) antes de compararla. Las pantallas protegidas van con `Cache-Control: no-store`. `test/seguridadUrls.test.js` lee todas las rutas GET de la API y verifica que ninguna responda sin sesión.
- **URL fija** (`frontend/marco.html` + `js/marco.js`): si una pantalla se abre directamente en la pestaña (`Sec-Fetch-Dest: document`) se envía el marco, que la carga a pantalla completa y deja la barra en `/dashboard` o `/web`. Es solo presentación: la protección real es la validación anterior.
- **Errores:** `AppError` (mensaje visible) y manejador central; los errores inesperados solo se registran en el servidor.
- **Entrada de datos:** lista blanca de campos (`soloCampos`) y `utils/validar.js` (DNI, celular, correo, nombres). Las mismas reglas se aplican en el navegador con `data-validar` (`common.js`).
- **Límite de intentos por IP:** login, recuperación de contraseña y API pública (`WEB_LIMITE_PAGOS`, `WEB_LIMITE_FALLOS`).
- **HTML escapado** en todas las vistas (`escaparHTML`).
- **Cabeceras de seguridad** (`helmet`): X-Frame-Options, nosniff, HSTS, Referrer-Policy y COOP compatible con Mercado Pago.
- **Content-Security-Policy** en el sistema interno (`app.js`): solo scripts propios y de los CDN, sin código en línea. Los botones usan `data-on-click="funcion"` + `data-args` (manejador central en `common.js`, `accionArgs()` en plantillas); aunque se colara HTML malicioso, el navegador no lo ejecuta. La página web (`paginaweb/`) tiene su propia política: permite Mercado Pago (SDK, campos seguros, huella antifraude) y los mapas, y bloquea los atributos de evento (`script-src-attr 'none'`); sus botones usan `data-web="accion"`.
- **Registro de errores** (`utils/registroErrores.js`): errores inesperados del API y del proceso en `logs/errores-AAAA-MM-DD.log` (30 días, `LOG_DIR`/`LOG_DIAS`); nunca se registran contraseñas ni cuerpos de peticiones.
- **Bitácora / Auditoría:** cada acción relevante guarda usuario, módulo, entidad, detalle antes/después e IP.

## 3. Protección de datos personales (Ley 29733)

| Regla | Implementación |
|---|---|
| Consentimiento expreso para biometría | `consentimientoService.js`; tabla `consentimientos_biometricos` (versión del texto, usuario, IP). |
| Menores de 18 | Exige padre/madre/tutor (nombre, DNI, parentesco); figura en el PDF de la declaración. |
| Voluntario | Sin autorización se inscribe igual; asistencia manual. |
| Revocación | Borra patrones faciales y huellas en una transacción. |
| Minimización | Eliminar a una clienta borra su biometría. Los patrones nunca viajan al navegador. |
| Galería facial | Solo incluye clientas con `consentimiento_biometrico = 1`. |
| Verificación de correo | Código de 6 dígitos (hash SHA-256), 15 min, 5 intentos, 1 por minuto; token de 60 min. |

## 4. Pagos en línea (solo en la página web)

Decisión del negocio: el sistema interno cobra **solo presencial**; los cobros en línea están en la página web.

- **Adaptadores** (`services/pasarela/`): `mercadopago.js` (Checkout API, `/v1/payments`, tarjeta con campos seguros `cardForm` y Yape con `mp.yape`) y `simulador.js` (tarjetas de prueba). Se elige con `PASARELA` en `.env`.
- **Orquestación** (`pagoOnlineService.js`): cobrar → registrar (membresía/pago/venta) → si el registro falla, **reembolso automático**. Clave de idempotencia por intento (`X-Idempotency-Key` en Mercado Pago); reenviar un intento aprobado devuelve el mismo resultado.
- **API pública** (`routes/publicoRoutes.js`, `services/webService.js`): planes, productos, sedes, entrenadoras, verificación de correo, inscripción, renovación (DNI + celular o correo registrados, mismo mensaje si no coincide para no revelar socias) y pedidos.
- **Pagos en revisión** (`pagosPendientesService.js`): quedan *Pendiente* con los datos de la compra, sin registrar nada. Se resuelven con el aviso de Mercado Pago (`POST /api/publico/webhooks/mercadopago`, firma `x-signature` con `MP_WEBHOOK_SECRET`) o con la revisión automática cada 10 minutos. Siempre se consulta el estado a Mercado Pago: aprobado → se registra (si el precio cambió, se reembolsa); rechazado → Rechazado; sin resolver en `PAGO_PENDIENTE_HORAS` (48) → se cancela. Un pago aprobado que el sistema dio por rechazado se reembolsa solo.
- **Anulación:** en *Pagos* reembolsa en la pasarela. **Auditoría → Verificar** compara monto y estado con la pasarela.
- **Credenciales:** de **prueba** (`TEST-…`, aplicación de tipo *API de Pagos*). Nota: credenciales de una aplicación Checkout Pro/Orders o de un usuario `TESTUSER` sin activar devuelven *"Unauthorized use of live credentials"*.

## 5. Ofertas

`precio_oferta` + `oferta_hasta` en `membresias` y `productos`. Regla única `precioVigente()` (`utils/constantes.js`): se cobra la oferta si existe, es menor que el precio y no venció. Se aplica en Inscripción, Renovación, ventas, la tienda web y la renovación web.

## 6. Correos

`emailService.js` (envío común con plantilla) y `correosService.js` (en segundo plano: un fallo no afecta el pago):
bienvenida (inscripción), comprobante de renovación, pedido web confirmado, recordatorio de pedido (3 días), aviso de vencimiento, código de verificación y recuperación de contraseña.
`CORREO_SIMULADO=1` (solo pruebas) guarda los correos en memoria en lugar de enviarlos.

## 7. Tareas programadas

**Dentro del servidor (cada hora):** marcar membresías vencidas, cerrar congelamientos terminados, limpiar códigos de recuperación y verificaciones antiguas, avisos de vencimiento y recordatorios de pedidos sin recoger (estos dos se desactivan con `AVISOS_AUTOMATICOS=false`).

**Windows:** tarea *GIRLFIT Respaldo BD*, diaria a las 23:30 (se ejecuta al encender si la PC estaba apagada): `backend/tools/respaldo-bd.js` → `backups/girlfit_db_auto_*.sql`, verificado y conservando los últimos 14 (`BACKUP_CONSERVAR`).

## 8. Base de datos

Esquema completo y datos de configuración: `documentacion/database.sql` (solo para instalación nueva).
Cambios aplicados en orden en `documentacion/migraciones/` (siempre con `mysql --default-character-set=utf8mb4` y respaldo previo en `backups/`).

Cada membresía vendida (`clientes_membresias`) guarda `catalogo_id` → `membresias.id` y el nombre que tenía al venderse (`tipo`, historial).

Tablas principales: `clientes`, `clientes_membresias`, `membresias` (catálogo de planes), `pagos`, `ventas`, `ventas_detalle`, `productos`, `asistencias`, `patrones_faciales`, `credenciales_huella_clientes`, `consentimientos_biometricos`, `verificaciones_correo`, `transacciones_pasarela`, `congelamientos`, `avisos_vencimiento`, `cierres_caja`, `sedes`, `entrenadoras`, `usuarios`, `perfiles`, `opciones`, `perfil_opciones`, `bitacora`, `codigos_recuperacion`, `rutinas`, `sessions`.

## 9. Reconocimiento facial

Sin cambios de diseño respecto al informe del 08/10 (secciones 5 y 5b de `historial/INFORME_TECNICO_2026-10-08.md`): motor intercambiable en `services/facial/`, configuración "híbrido @640", umbral 0.40, confirmación en 2 de 3 cuadros.
**Licencia:** los modelos InsightFace son de uso **no comercial**; antes de alquilar el sistema hay que licenciarlos o migrar a YuNet + SFace.

## 10. Pruebas

| Tipo | Cómo | Resultado |
|---|---|---|
| Automáticas | `npm test` (node:test) sobre `girlfit_test`, recreada desde `database.sql`; pasarela simulada y correo simulado | **110/110** |
| En el navegador | `npm run test:e2e` (Edge o Chrome sin ventana con puppeteer-core, misma BD de prueba). Ruta del navegador: variable `NAVEGADOR` | **11/11**: 19 pantallas sin errores ni botones rotos, CSP, paginación y búsqueda, menú por permisos, validaciones, vista celular, inscripción de menor, web (membresías, sedes, inscripción y tienda con verificación de correo y pago) |
| Pasarela real | Sandbox de Mercado Pago: tarjeta aprobada/rechazada, Yape, verificación y reembolso | Correcto |

Archivos de prueba: `backend/test/{acceso,auditoria,consentimiento,correos,dinero,mercadopago,negocio,ofertas,pasarela,sitio,validaciones}.test.js` y `backend/test/e2e/{sistema,web}.e2e.test.js`. Las pruebas usan permisos fijos para la Recepcionista, independientes de los configurados en el sistema real.

## 11. Configuración (`backend/.env`)

Ver `backend/.env.example`. Obligatorias: `DB_*`, `SESSION_SECRET`. Opcionales: `GMAIL_USER`/`GMAIL_APP_PASSWORD`, `DECOLECTA_TOKEN` (DNI), `PASARELA` + `MP_PUBLIC_KEY`/`MP_ACCESS_TOKEN`, `FACIAL_*`, `AVISO_*`, `WEB_LIMITE_*`, `BACKUP_*`.

## 12. Pendiente para producción

1. **HTTPS** (obligatorio para la cámara fuera de `localhost` y para Mercado Pago en producción).
2. Credenciales de **producción** de Mercado Pago y registrar la URL del aviso (webhook) en su panel con `MP_WEBHOOK_SECRET` (requiere HTTPS público; mientras tanto la revisión cada 10 minutos cubre los pagos en revisión).
3. **Licencia** de los modelos faciales o migración a YuNet + SFace.
4. Multi-sede real (stock, caja y asistencias por sede) y comprobantes electrónicos SUNAT.
