# GIRL FIT — Manual de uso

Para el personal del gimnasio (recepción y administración) y para las clientas que usan la página web.
Cada usuario ve solo los módulos que su **perfil** permite (se configura en *Perfiles*).

---

## Parte A — Sistema interno (recepción y administración)

### A1. Ingresar
1. Abre el sistema (`/login`) e ingresa tu correo y contraseña.
2. ¿Olvidaste la contraseña? *Recuperar* → te llega un código de 6 dígitos al correo.
3. Por seguridad, tras varios intentos fallidos el acceso se bloquea unos minutos.

En celular, el menú se abre con el botón **☰**.

### A2. Inscribir a una clienta nueva (*Inscripción*)
1. Escribe el **DNI** (si está configurada la consulta RENIEC, el nombre se completa solo), celular, correo, dirección y **fecha de nacimiento**.
2. Elige el **plan** (si tiene oferta vigente, el monto ya la incluye) y el método de pago.
3. **Biometría (opcional):**
   - Marca *Autoriza el tratamiento de sus datos biométricos* y lee el texto si la clienta lo pide.
   - Si es **menor de 18**, completa los datos de su padre, madre o tutor (debe estar presente).
   - Recién entonces se habilitan **Registrar Rostro** y **Registrar Huella**.
4. *Procesar Inscripción Completa*. Si no registraste biometría, el sistema te pide confirmar: su asistencia se marcará manualmente.
5. La clienta recibe por correo la bienvenida con sus documentos en PDF.

### A3. Clientes
- Columnas **Facial / Huella / Autorización**: *Vigente*, *Vigente · menor*, *Falta* (tiene biometría sin autorización: el escáner no la reconoce) o *No*.
- Botón 🛡️ **Autorización**: registrar, ver historial o **revocar** (borra al instante rostro y huellas).
- Correo: ✅ verificado, o **Verificar** → se envía un código y la clienta te lo dicta.
- 📷 / huella: agregar patrones (requiere autorización vigente).
- 🗑️ Eliminar: cancela sus membresías activas y borra su biometría (queda registrado en Auditoría).

### A4. Renovar una membresía (*Pagos → Renovar Membresía*)
1. Busca a la clienta por DNI o nombre y elige el plan: verás desde cuándo y hasta cuándo queda vigente (si renueva antes de vencer, no pierde días).
2. Elige el método (Efectivo, Yape, Plin, POS o Transferencia) → *Renovar y cobrar*.
3. Puedes imprimir el comprobante; si la clienta tiene correo, le llega automáticamente.

### A5. Pagos
- Lista de todos los cobros; los **En línea** son de la página web.
- **Anular** (nunca se borra): pide un motivo; cancela la membresía o devuelve el stock, y si fue en línea **reembolsa** el dinero en Mercado Pago.

### A6. Membresías
- Ver, editar y **congelar** membresías (corre el vencimiento).
- **Gestionar planes:** precio, duración, beneficios y **precio de oferta** con fecha de fin (vencida la fecha vuelve solo al precio normal).

### A7. Productos y ventas en recepción (*Productos*)
- Administración: alta/edición con fotos, presentaciones, stock y **precio de oferta + fecha de fin**.
- **Modo Venta:** agrega al carrito, elige la clienta y el método → *Comprar ahora*.

### A8. Pedidos de la página web (*Historial de Ventas*)
- Arriba aparecen los **pedidos web por recoger**.
- Cuando la clienta llega: verifica su **DNI** → *Entregar*.
- A los 3 días sin recoger se le envía un recordatorio automático; desde los **7 días** el pedido se marca en rojo: llámala o anula el pago en *Pagos* (se reembolsa).

### A9. Asistencias
- **Asistencia Facial (en vivo):** reconoce a las clientas con autorización vigente y membresía activa.
- **Asistencias:** registro manual para quien no usa biometría.

### A10. Sedes y Entrenadoras
- **Sedes:** nombre, dirección, horario, teléfono y ubicación (latitud/longitud: en Google Maps, clic derecho sobre el local). Las activas aparecen en *Locales* de la web con su mapa.
- **Entrenadoras:** nombre, especialidad, descripción, sede y foto. Las activas aparecen en *Entrenadoras* de la web.

### A11. Gestión de Tienda (página web)
- Logo de la web y del sistema.
- Enlaces de WhatsApp, Instagram, TikTok, Facebook y el **teléfono y correo de contacto** del pie de la web.

### A12. Reportes, Cierre de Caja y Auditoría
- **Reportes:** ingresos por día/semana/mes, por método y tipo, asistencias y horas de mayor afluencia; botón *Excel*.
- **Cierre de Caja:** al final del día compara lo esperado con lo contado; si hay diferencia pide explicarla.
- **Auditoría → Actividad:** quién hizo qué, cuándo, desde qué IP y qué cambió (antes/después).
- **Auditoría → Verificación de pagos:** cobros por usuario y método; en los pagos en línea, **Verificar** compara con Mercado Pago. Abajo, todos los intentos de cobro en línea (también los rechazados).

### A13. Usuarios y Perfiles (administración)
- **Usuarios:** personal del gimnasio con su perfil.
- **Perfiles:** qué módulos ve cada perfil (los cambios aplican al instante).

---

## Parte B — Página web (clientas)

Dirección: `/paginaweb/pages/index.html`.

### B1. Inscribirme en línea (*Membresías → Inscribirme*)
1. Completa DNI, nombre, celular y correo, y acepta los términos.
2. Te llega un **código de 6 dígitos** al correo: escríbelo para verificarlo.
3. Paga con **tarjeta o Yape**. Al aprobarse verás tu comprobante y fechas, y te llega un correo de bienvenida.
4. En tu primera visita, recepción registra tu rostro (si lo autorizas) para entrar sin carné.

### B2. Renovar (*Membresías → Ya soy socia, renovar*)
1. Escribe tu DNI y el **celular o correo que diste en el gimnasio**.
2. Verás tu fecha de vencimiento: la renovación empieza al día siguiente (no pierdes días).
3. Paga; te llega el comprobante al correo.

### B3. Tienda
1. Agrega productos al carrito (botón rosado flotante) y revisa cantidades.
2. Completa tus datos, verifica tu correo con el código y paga.
3. Recoge tu pedido en recepción presentando tu **DNI**.

---

## Parte C — Modo prueba de pagos

Mientras el sistema está en desarrollo, los pagos usan el **entorno de prueba** de Mercado Pago: no se cobra dinero real y el formulario muestra una etiqueta discreta *"Entorno de pruebas"*. Los datos de prueba **no aparecen en pantalla**: se escriben a mano como cualquier tarjeta (para verlos en el formulario durante el desarrollo: `PAGOS_MOSTRAR_DATOS_PRUEBA=true`).

| Medio | Datos | Resultado |
|---|---|---|
| Visa | `4009 1753 3280 6176`, vence `11/30`, CVV `123`, DNI `12345678`, titular `APRO` | Aprobado |
| (misma tarjeta) | titular `FUND` / `OTHE` | Rechazado (fondos / general) |
| Yape | celular `111111111`, código `123456` | Aprobado |

Para trabajar sin internet: `PASARELA=simulador` en `backend/.env` (tarjeta `4111 1111 1111 1111`, cualquier vencimiento futuro, CVV `123`; Yape `900000001`).
