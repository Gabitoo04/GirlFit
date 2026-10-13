# GIRL FIT — Registro de cambios (versión 3.2)

**Período:** 08/10/2026 – 09/10/2026 · **Rama:** `v3.1-correcciones` → `main`
**Pruebas automáticas:** 101 de la API + 10 en el navegador (todas en verde) · **Migraciones aplicadas:** carpeta `documentacion/migraciones/`

Este documento resume qué cambió respecto a la versión anterior, agrupado por área. El detalle técnico
está en `INFORME_TECNICO_2026-10-09.md` y el uso de cada pantalla en `MANUAL_DE_USO.md`.

---

## 1. Errores corregidos

| Área | Problema | Solución |
|---|---|---|
| Inscripción | Al inscribir no escaneaba el rostro (el motor facial dejó de funcionar). | Nuevo motor facial en el servidor (InsightFace por WebSocket). |
| Membresías | Una clienta eliminada y vuelta a inscribir acumulaba membresías activas en paralelo (una tenía 5). | La nueva membresía empieza al terminar la vigente; eliminar a una clienta cancela sus membresías activas. |
| Fechas | Membresías mostraban un día menos (desfase por zona horaria). | Fechas tratadas como texto `AAAA-MM-DD` en todo el sistema. |
| Pagos | Los pagos se podían borrar y cambiar de monto ya cobrados. | Los pagos se **anulan** con motivo (quedan en el historial); montos cobrados bloqueados. |
| Ventas | El precio lo enviaba el navegador. | El servidor toma precio y stock de la base de datos. |
| Página web | No cargaba su script (ruta equivocada): no se veían los planes; el botón "Inscríbete" llevaba a una página inexistente. | Ruta corregida y planes reales del sistema. |
| Productos | El campo "Precio oferta" no se guardaba (la columna no existía). | Ofertas reales en productos y planes (ver 4.5). |
| Codificación | "Auditoría" y "En línea" se guardaron con tildes dañadas. | Corregido en la BD y en el procedimiento de migraciones (utf8mb4). |
| Celular | Las pantallas se veían como escritorio reducido (faltaba `viewport`). | Vista adaptable: menú lateral como panel ☰. |

## 2. Seguridad

- Sesiones guardadas en MySQL, cookie `HttpOnly`/`SameSite`, sesión nueva al iniciar sesión y `SESSION_SECRET` obligatorio.
- Límite de intentos fallidos por IP (login, recuperación de contraseña, página web pública).
- Recuperación de contraseña con códigos aleatorios seguros, 5 intentos máximo y respuesta que no revela si el correo existe.
- Permisos dinámicos por perfil en **todas** las rutas (`perfiles → perfil_opciones → opciones`).
- Escape de HTML en todas las pantallas (evita inyección de código).
- Manejador central de errores: el navegador nunca recibe detalles internos de la BD.
- Validación de datos en el servidor y en el navegador: DNI (8 dígitos), celular (9 dígitos, empieza en 9), correo con dominio, nombres solo con letras.

## 3. Protección de datos personales (Ley 29733)

- **Consentimiento biométrico** obligatorio antes de registrar rostro o huella, con historial (quién, cuándo, versión del texto).
- **Menores de 18:** autoriza su padre, madre o tutor (nombre, DNI y parentesco), y queda en el PDF firmado.
- La biometría es **voluntaria**: sin autorización se puede inscribir y la asistencia se marca manualmente.
- **Revocar** la autorización borra al instante rostros y huellas; el escáner no reconoce a quien no tenga autorización vigente.
- **Verificación de correo** con código de 6 dígitos (solo se guarda el hash del código).

## 4. Funciones nuevas

### 4.1 Sistema interno
- **Renovación de membresías** en una sola operación (pago + membresía); si renueva antes de vencer no pierde días.
- **Auditoría:** actividad de cada usuario (antes/después de cada cambio, IP, exportable a Excel) y verificación de pagos.
- **Reportes:** ingresos, asistencias, horas de mayor afluencia, por método y por tipo; exportables.
- **Cierre de caja** diario con diferencias explicadas.
- **Congelamiento** de membresías (corre el vencimiento).
- **Avisos de vencimiento** por correo (automáticos y botón "Recordar").
- **Sedes** y **Entrenadoras** (nuevos módulos; se publican en la web).
- **Historial de Ventas:** pedidos de la web "Por recoger" con botón **Entregar** y alerta desde los 7 días.
- Clientes: indicador de **correo verificado** y botón para verificarlo.

### 4.2 Página web (pública)
- **Membresías** reales del sistema (página *Membresías*, antes *Planes*) con inscripción y renovación en línea.
- **Tienda** con carrito y recojo en recepción.
- **Locales** (con mapa) y **Entrenadoras** administrados desde el sistema.
- Teléfono y correo de contacto editables desde *Gestión de Tienda*.

### 4.3 Pagos en línea (solo en la página web)
- Mercado Pago (Checkout API: tarjeta y Yape) en **modo prueba**, y un simulador para trabajar sin conexión.
- Orden seguro: primero se cobra; si el registro falla, se **reembolsa automáticamente**. Reenviar el mismo pago no cobra dos veces.
- Anular un pago en línea lo reembolsa en Mercado Pago; Auditoría verifica cada cobro contra la pasarela.
- La recepción ya **no** cobra en línea (decisión del negocio): cobra en efectivo, Yape, Plin, POS o transferencia.

### 4.4 Correos
- Comprobante al renovar (recepción y web) y al pagar un pedido web.
- Recordatorio a la clienta si su pedido lleva 3 días sin recogerse.
- Código de verificación de correo.

### 4.5 Ofertas
- **Precio de oferta** y **fecha de fin** en planes y productos. Mientras esté vigente se cobra en recepción y en la web, y se muestra el precio normal tachado.

## 5. Infraestructura

- Respaldo diario automático de la BD (tarea programada de Windows, 23:30, conserva los últimos 14).
- Pruebas automáticas (`npm test`) sobre una base de datos de prueba aparte (nunca la real).
- Datos de demostración reversibles (`npm run demo` / `npm run demo -- --borrar`).
- Un solo `node_modules`, arranque único (`npm run dev`), `.env.example` documentado.

## 5b. Limpieza del backend (arquitectura en capas)

- Las 10 rutas que tenían lógica adentro ahora solo enrutan; la lógica pasó a controladores nuevos (`auditoria`, `reportes`, `caja`, `bitacora`, `consulta`, `configWeb`, `facial`, `huella`, `sitio`, `web`).
- Ningún controlador consulta la base de datos: la recuperación de contraseña, la biometría de clientas, el catálogo de planes y la verificación de correos pasaron a servicios (`recuperacionService`, `biometriaService`, `catalogoService`, `clienteService`).
- Repositorios nuevos para Sedes y Entrenadoras; `clienteRepository` concentra las consultas de clientas.
- Todos los correos salen por `emailService` (había 3 conexiones de correo creadas por separado).
- Nombres de archivo uniformes (camelCase) en controladores, servicios y repositorios.
- Eliminado: rutas de registro WebAuthn sin uso, video de la web sin uso, funciones duplicadas del frontend (`escapeHtml`, `soles`).
- Logos y configuración de la web validados (tipo y tamaño de imagen; solo campos conocidos).

## 5c. Últimos ajustes

- Cada membresía vendida queda **vinculada a su membresía del catálogo** (`clientes_membresias.catalogo_id`); las 7 existentes se vincularon por nombre.
- Página web: la sección *Planes* pasa a llamarse **Membresías** (el enlace antiguo redirige).
- Formulario de pago: ya no muestra las tarjetas de prueba; solo la etiqueta *"Entorno de pruebas"*.
- **Pruebas en el navegador dentro del proyecto:** `npm run test:e2e` (9 escenarios).

## 5d. Pulido final

- **Cabeceras de seguridad** con `helmet` (clickjacking, nosniff, HSTS, referer; sin `X-Powered-By`).
- **Menú lateral único** (`frontend/js/menu.js`): antes estaba copiado en las 19 vistas.
- **Registro de errores en archivo**: `logs/errores-AAAA-MM-DD.log` (30 días), incluye errores del proceso.
- **Índices** para pagos, asistencias, membresías, pedidos web y transacciones (migración `2026-10-09_indices.sql`).
- **Paginación** en Clientes, Pagos y Membresías (25 por página) con búsqueda en el servidor sobre todos los registros.

## 5e. Seguridad y pagos (10/10/2026)

- **Content-Security-Policy** en el sistema interno: sin scripts ni `onclick` en línea (109 botones pasados a `data-on-click`); un HTML inyectado ya no se ejecuta. Prueba en el navegador que lo comprueba.
- Corregidos de paso: guardar redes y contacto en **Gestión de Tienda** (llamaba a una función inexistente), el **buscador de Rutinas** (error de sintaxis) y la **nota de venta impresa** (datos sin escapar).
- **Pagos en revisión de Mercado Pago:** ya no se cancelan; se registran solos cuando se aprueban (aviso/webhook o revisión cada 10 min) y la clienta recibe el correo. Migración `2026-10-10_pagos_pendientes.sql`.
- **README.md** de instalación y `npm run crear-admin` (una base nueva no traía usuarios para entrar).
- **Menú lateral con 3 modos** (botones al final del menú, se recuerda): *Fijo*, *Solo íconos* y *Oculto* (no ocupa espacio; aparece al acercar el mouse al borde izquierdo o con ☰). En celular sigue siendo el panel ☰.
- **Página web:** paleta de colores nueva (contraste legible), inicio sin video, "Acceso personal" en el pie, pie corregido y política CSP propia compatible con Mercado Pago.
- **Módulo Espacios** (*Página Web → Espacios*): nombre, descripción, ícono y hasta 6 fotos (se reducen al subirlas; la primera es la portada). La web los muestra con carrusel de fotos. Migración `2026-10-10_espacios.sql` (carga los 4 espacios que tenía la web).
- **URL fija**: la barra del navegador muestra siempre `/dashboard` en el sistema y `/web` en la página web; los módulos se cargan dentro de un marco a pantalla completa (`frontend/marco.html`). F5 vuelve al módulo en el que se estaba y Atrás funciona. Cambio de módulo con transición suave (sin parpadeo) y menú armado al instante con los permisos de la sesión.
- **Validación real de direcciones**: el servidor solo entrega cada pantalla del sistema con sesión y con el permiso de ese módulo (aunque se escriba `/CLIENTES` o `/clientes%2Ehtml`); si no, al login o al primer módulo permitido. Prueba automática que lee todas las rutas GET de la API y comprueba que ninguna responde sin sesión (salvo las públicas de la web).
- **Carrusel del inicio** (*Página Web → Carrusel del inicio*): diapositivas con foto, título, texto, botón y fechas desde/hasta (aparecen y desaparecen solas), con vista previa al editarlas y **encuadre manual** (se arrastra la foto para elegir qué parte se ve; las fotos verticales se encuadran solas hacia arriba). Las **ofertas vigentes** de membresías y productos se agregan solas (interruptor). Sin diapositivas, la portada muestra las fotos de Espacios. Migración `2026-10-12_carrusel_inicio.sql`.
- **Portada** con el carrusel a la izquierda; **beneficios en escalera** (izquierda/derecha, entrando desde su lado al bajar); **entrenadoras** sin fondo, con ventana de información al hacer clic y fotos recortadas (PNG sin fondo) que conservan la transparencia.
- **Página Espacios** a pantalla completa: cada espacio con su foto (o carrusel de fotos) en una mitad y su descripción en la otra, alternando lados; en celular, foto arriba y texto abajo.
- **MySQL más resistente:** registro de InnoDB de 48 MB, respaldo automático que nunca deja archivos vacíos si se corta y `apagar-mysql.bat` para apagarlo de forma segura (el *Stop* de XAMPP lo cierra a la fuerza).
- **Inicio de la web** rediseñado (fondo claro, marca solo en acentos, beneficios, vista previa de espacios, pie gris oscuro) con efectos al hacer scroll y botón "volver arriba".
- **Video del inicio** (*Gestión de Tienda → Video del inicio*): subir videos MP4/WEBM (máx. 40 MB, se verifica que sean video), elegir cuáles se muestran (varios = uno tras otro) y eliminarlos. En la web, botón de pausa; el recuadro se adapta a videos verticales. Sin video elegido se muestra la foto de portada. Los videos se guardan en `paginaweb/assets/videos/` (fuera de Git).
- Corregido: el formulario de redes y contacto de *Gestión de Tienda* no tenía botón Guardar ni sus etiquetas de cierre, y guardarlo borraba cualquier otro dato de la configuración web.
- Corregido: *Gestión de Tienda* no recordaba el modo del menú y *Asistencia Facial* no tenía el botón ☰ (la prueba del navegador ahora lo revisa en las 20 pantallas).

## 5f. Librerías al día (12/10/2026)

- `npm audit` queda en **0 vulnerabilidades**. Se actualizaron `nodemailer` 6 → 10, `@simplewebauthn/server` 9 → 14 (la huella usa el nuevo formato `credential`), `bcryptjs` 3, `dotenv` 18 (con `quiet: true`), `express`, `mysql2` y `sharp`.
- `express-mysql-session` y `sequelize` traían copias viejas de `mysql2` y `uuid`; se fuerzan versiones seguras con `overrides` en `package.json`.
- **Dependabot** (`.github/dependabot.yml`): cada lunes revisa las librerías del backend y abre un Pull Request con las versiones nuevas (las menores juntas, las grandes por separado). Nada se instala solo: se prueba y se acepta a mano.

## 5g. Términos legales y Libro de Reclamaciones (12/10/2026)

- **Textos legales en un solo lugar** (`backend/src/services/legalService.js`): Términos y condiciones, Política de privacidad y Declaración de salud. Los usan la web y los PDF de bienvenida. Datos del negocio (razón social, RUC, dirección) **de ejemplo**, a reemplazar por los reales.
- Corregidas las cláusulas abusivas (Ley 29571 art. 50; Código Civil art. 1328): ya no se "libera" al gimnasio de toda responsabilidad por lesiones ni por objetos perdidos. Se agregan precios con IGV, no renovación automática, congelamiento, devoluciones, cambios de tarifa, menores, datos personales (ARCO, Mercado Pago) y reclamos.
- **Páginas nuevas en la web**: `terminos.html`, `privacidad.html` y `reclamaciones.html`, enlazadas en el pie de todas las páginas. El checkbox de inscripción en línea enlaza a los términos (antes llegaban recién por correo).
- **Libro de Reclamaciones virtual** (D.S. 011-2011-PCM): la consumidora llena la hoja, recibe por correo la copia con código correlativo `LR-AAAA-000001` y la fecha límite (15 días hábiles). El personal responde desde el módulo **Libro de Reclamaciones** (permiso `reclamaciones`); la respuesta llega por correo y queda en la bitácora. Máximo 5 hojas por hora por conexión.
- Cada clienta guarda **qué versión de los términos aceptó y cuándo** (`clientes.terminos_version`, `terminos_aceptados_en`).
- Migración: `documentacion/migraciones/2026-10-12_legal_reclamaciones.sql`. Pruebas: `test/legal.test.js`.

## 5h. Relaciones nuevas, contrato y datos del negocio (12/10/2026)

- **Rutinas asignadas a clientas** (`cliente_rutinas`): en Rutinas, botón *Asignar* (busca por nombre o DNI) y contador de clientas por rutina. Una clienta tiene una rutina activa; la anterior pasa a su historial. La clienta recibe la rutina por correo y en Clientes se ve su rutina actual.
- **Espacios por sede** (`espacios.sede_id`) y **reclamos vinculados a la socia** (`libro_reclamaciones.cliente_id`, por DNI).
- **Datos del Gimnasio** en Configuración (razón social, RUC, dirección, teléfono, correo; `config_web.json -> empresa`): se usan en términos, privacidad, PDF y Libro de Reclamaciones.
- **Términos obligatorios en recepción** (casilla) y **fecha de nacimiento obligatoria**. Toda menor necesita a su padre, madre o tutor (queda en `clientes.apoderado_*`), autorice o no la biometría, que sigue siendo opcional. En la web las menores no pueden inscribirse ni pagar: se les indica ir a la sede.
- Migraciones: `2026-10-12_relaciones.sql` y `2026-10-12_apoderado_clientes.sql`. Pruebas: `test/relaciones.test.js` y nuevas en `test/legal.test.js`.

## 6. Base de datos — tablas y columnas nuevas

| Tabla / columna | Para qué |
|---|---|
| `sessions` | Sesiones de usuario persistentes. |
| `transacciones_pasarela` | Cada intento de cobro en línea (aprobado, rechazado o reembolsado). |
| `consentimientos_biometricos` | Historial de autorizaciones y revocaciones. |
| `verificaciones_correo` | Códigos de verificación (hash). |
| `congelamientos`, `avisos_vencimiento`, `cierres_caja` | Funciones de negocio de la Fase 7. |
| `sedes`, `entrenadoras` | Contenido de la página web. |
| `pagos.canal`, `pagos.registrado_por`, `pagos.anulado_*` | Origen del cobro y trazabilidad. |
| `clientes.fecha_nacimiento`, `consentimiento_biometrico`, `correo_verificado` | Protección de datos. |
| `ventas.entrega`, `entregado_*`, `recordatorio_en` | Pedidos web para recoger. |
| `membresias.precio_oferta/oferta_hasta`, `productos.precio_oferta/oferta_hasta` | Ofertas. |
| `clientes_membresias.catalogo_id` | Vínculo de cada membresía vendida con el catálogo. |
| `transacciones_pasarela.estado 'Pendiente'`, `pendiente_tipo/datos`, `resuelto_en` | Pagos en línea en revisión. |
| *Eliminadas:* `log_ingresos`, columnas `two_factor_*` | Funciones abandonadas (login biométrico/2FA). |

## 7. Pendiente (fuera de esta versión)

- HTTPS y credenciales de **producción** de Mercado Pago (más su notificación automática de pagos) antes de cobrar de verdad.
- Licencia comercial de los modelos InsightFace si el sistema se alquila.
- Comprobantes electrónicos SUNAT y operación multi-sede (stock y caja por sede).
