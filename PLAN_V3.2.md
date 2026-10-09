# PLAN DE IMPLEMENTACIÓN V3.2 - GIRL FIT

*Rama: `v3.1-correcciones` · Un commit por fase · Respaldo de la BD antes de cada migración*

Orden pensado para que cada fase se apoye en la anterior: primero la base técnica, luego lo que mueve dinero (renovación y pasarela), después el resto.

---

## Fase 0 — Base técnica común
*Lo usan todas las fases siguientes.*

- **Errores con código propio** (`AppError` con status HTTP) y un **manejador central**: el navegador recibe mensajes claros y nunca el error interno de la BD.
- **404 en JSON** para rutas `/api` inexistentes (hoy devuelven una página HTML).
- **Campos permitidos**: utilidad para que cada formulario guarde solo los campos que corresponden.

**Terminado cuando:** un error de BD en cualquier módulo responde `{"error": "Error interno"}` y queda registrado en la consola del servidor con el detalle.

---

## Fase 1 — Renovación de membresías
*Bug grave: hoy los botones "COMPRAR AHORA" de Pagos asignan el pago al usuario del staff, en dos pasos separados y con la duración adivinada por el nombre del plan.*

- Endpoint `POST /api/membresias/renovar` **transaccional** (pago + membresía en una sola operación, igual que la inscripción).
- Precio y duración **desde el catálogo**, nunca desde el navegador.
- Si la clienta tiene días vigentes, la nueva membresía **empieza cuando termina la actual** (no pierde días).
- Efectivo/Yape en recepción → pago "Pagado" inmediato (lo cobra la recepcionista).
- Frontend: en Pagos, **selector de clienta** (por DNI o nombre) + plan + método. Se elimina el flujo antiguo.
- Bitácora: "Renovó membresía de X".

**Terminado cuando:** renovar a una clienta con 10 días restantes por "Membresía mensual" crea una membresía que empieza el día 11 y dura 30 días, con su pago, en una sola operación.

---

## Fase 2 — Pasarela de pagos (modo prueba)
> **Cambio del 09/10:** Culqi e Izipay solo dan ambiente de pruebas con cuenta en producción. Se implementó una
> pasarela **simulada** intercambiable (`PASARELA=simulador`). Para usar Culqi, Izipay o Mercado Pago se agrega
> su adaptador en `backend/src/services/pasarela/` con la misma interfaz (crearCargo, consultarCargo, reembolsar).

- **La tarjeta nunca toca el servidor:** Culqi Checkout (en el navegador) genera un *token*; el backend cobra con la llave secreta.
- Flujo: pago "Pendiente" → cargo en Culqi → solo si se aprueba: pago "Pagado" + membresía activa. Si se rechaza: pago "Cancelado" con el motivo y la membresía no se crea.
- **Sin cobros dobles:** cada intento lleva un identificador único (idempotencia).
- Disponible en **Renovación** e **Inscripción** como método "Tarjeta / Yape online".
- Si no hay llaves configuradas, la opción online no aparece y todo lo demás sigue funcionando.
- Se guarda el ID del cargo de Culqi en el pago (para conciliar y para devoluciones).

**Pruebas:** Visa `4111 1111 1111 1111` (aprobada), tarjetas de error (fondos insuficientes, robada), Yape de prueba `900 000 001`.

**Terminado cuando:** una tarjeta aprobada crea pago + membresía; una rechazada no crea membresía y muestra el motivo; repetir el envío no cobra dos veces.

---

## Fase 3 — Módulos con fallas (pagos, productos, membresías, rutinas)

- **Campos permitidos** en todos los CRUD: no se puede cambiar el monto ni la clienta de un pago ya cobrado.
- **Pagos: anular en vez de borrar** (estado "Cancelado" + motivo + quién lo anuló). El historial contable no se pierde.
- **Bitácora completa:** ventas, pagos, anulaciones, ediciones y eliminaciones de clientas, productos y membresías.
- **Membresías vencidas:** se actualizan automáticamente a "Vencida" (al arrancar y cada hora).
- Validación de montos y fechas (no negativos, fechas coherentes).

**Terminado cuando:** intentar editar el monto de un pago cobrado responde 400; anular un pago lo deja visible como "Cancelado" en el historial y en la bitácora.

---

## Fase 4 — Seguridad

1. **Recuperación de contraseña:** máximo 5 intentos por código, respuesta genérica (no revela qué correos existen).
2. **Sesión:** se regenera al iniciar sesión; `SESSION_SECRET` obligatorio (sin clave por defecto); cookies `httpOnly` y `sameSite`.
3. **Login:** límite de intentos por IP (además del bloqueo por usuario que ya existe).
4. **HTML escapado** en productos, membresías, pagos, rutinas, usuarios e historial.

**Terminado cuando:** el 6.º intento de código de recuperación es rechazado aunque sea correcto; un nombre con `<script>` se muestra como texto en todos los módulos.

---

## Fase 5 — Infraestructura

- **Respaldo automático diario** de la BD (script + Programador de tareas de Windows), conservando los últimos 14.
- **`.env.example`** documentado y verificación al arrancar (si falta una variable obligatoria, el servidor lo dice y no arranca).
- **Un solo punto de arranque** (`app.js` y `server.js` hoy arrancan cada uno a su manera).
- **Pruebas automáticas** (`node:test`) de los flujos que mueven dinero: inscripción, renovación, venta, pasarela (con Culqi simulado) y asistencia. Se ejecutan con `npm test` sobre una BD de prueba, nunca sobre la real.

**Terminado cuando:** `npm test` pasa en verde y existe al menos un respaldo automático generado por el Programador de tareas.

---

## Fase 6 — Módulo de Auditoría
*Se apoya en la bitácora completa (Fase 3) y en los intentos de cobro de la pasarela (Fase 2).*

- **Bitácora enriquecida** (migración): módulo, acción, registro afectado (tabla + id), valores antes/después en los cambios importantes, IP y usuario.
- **Pestaña "Actividad de usuarios":** quién hizo qué y cuándo, con filtros por usuario, módulo, acción y rango de fechas; exportable a CSV/Excel.
- **Pestaña "Verificación de pagos":**
  - Todos los intentos de cobro (presenciales y por Culqi) con su estado: **realizado, rechazado (con motivo), pendiente o anulado**.
  - Para Culqi: ID del cargo y botón **"Verificar en Culqi"** que consulta el estado real en la pasarela (detecta diferencias entre lo que dice el sistema y lo que cobró Culqi).
  - Pagos anulados: quién, cuándo y por qué.
  - Totales del día/mes por método y por estado.
- Acceso controlado por perfil (nuevo módulo "auditoria" en Perfiles), por defecto solo Admin.

**Terminado cuando:** anular un pago, editar una clienta o un cobro rechazado en Culqi aparecen en Auditoría con usuario, fecha y detalle; "Verificar en Culqi" muestra el estado real del cargo.

---

## Fase 7 — Funciones de negocio (sin SUNAT)

- **Reportes:** ingresos por día/mes y por método, asistencias por día y hora, membresías por vencer, clientas inactivas. Exportables.
- **Avisos de vencimiento:** correo automático X días antes de que venza la membresía (usa el correo ya configurado).
- **Congelamiento de membresías:** pausar por viaje o lesión; la fecha de vencimiento se corre los días congelados.
- **Cierre de caja diario:** total cobrado por método y por usuario del staff, con diferencias declaradas.

*SUNAT (comprobantes electrónicos) queda para después.*

---

## Lo que necesito de ti

| Cuándo | Qué |
|---|---|
| Si se usa un proveedor real | Conseguir sus llaves de PRUEBA y ponerlas en `backend/.env`. **No las pegues en el chat.** |
| Al terminar cada fase | Probar en el navegador lo indicado en "Terminado cuando". |
| Fase 5 | Aprobar la tarea programada de respaldos en Windows. |

## Estado
| Fase | Estado |
|---|---|
| 0 — Base técnica | ✅ Hecha (commit `d1e2fbe`) |
| 1 — Renovación | ✅ Hecha (commit `b62fee9`) |
| 2 — Pasarela | ✅ Mercado Pago (sandbox) y simulador. Los pagos en línea están en la página web: planes (inscripción/renovación) y tienda con recojo en recepción |
| 3 — Módulos con fallas | ✅ Hecha (18/18 pruebas en BD de prueba) |
| 4 — Seguridad | ✅ Hecha (16/16 pruebas + escape de HTML) |
| 5 — Infraestructura | ✅ Hecha (tarea programada de respaldos registrada el 09/10, diaria 23:30) |
| 6 — Auditoría | ✅ Hecha (26/26 pruebas + prueba visual en Edge; "Verificar en la pasarela" agregado con la Fase 2) |
| 7 — Funciones de negocio | ✅ Hecha (39/39 pruebas + prueba visual en Edge) |

## Después del plan (09/10/2026)
Consentimiento biométrico y menores, validaciones, vista celular, pagos en la página web (planes y tienda), ofertas, verificación de correos, comprobantes por correo, Sedes y Entrenadoras. Ver `documentacion/CAMBIOS_V3.2.md`, `INFORME_TECNICO_2026-10-09.md` y `MANUAL_DE_USO.md`.

## Fuera de este plan (siguiente versión)
Comprobantes electrónicos SUNAT, consentimiento biométrico + HTTPS, multi-sede.
