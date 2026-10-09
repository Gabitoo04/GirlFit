# PLAN DE IMPLEMENTACIÓN V3.1 - GIRL FIT

*ESTADO: En revisión (Ningún código ha sido modificado aún).*

## 1. Módulo Dashboard y Login
* **Recuperación de contraseña:** Se implementará la lógica real en el backend con `Nodemailer` para que el botón de "olvidar contraseña" envíe el código de 6 dígitos al correo del usuario.
* **Bitácora (Dashboard):** Se modificará la consulta SQL para que el widget del Dashboard solo muestre las actividades de las **últimas 24 horas**.
* **Nuevo Módulo de Actividad:** Se creará una nueva pantalla (`actividad.html`) en el menú lateral. Aquí se guardará el historial completo de actividades ordenado por fechas y con filtros (similar al historial de ventas).

## 2. Módulo de Asistencia Facial (Live)
* **Error "Cámara Desactivada":** Se limpiará el `canvas` (el recuadro rojo de "Desconocido") automáticamente apenas se desactive la cámara.
* **Etiqueta "GA":** Se modificará el diseño visual de las iniciales para que no genere confusión, cambiándolo por un icono de usuario o un avatar más amigable.
* **Detección de perfil/costado:** Se sincronizarán los porcentajes de confianza entre el log y el video. Se ajustará la tolerancia de la IA para que sea más flexible al reconocer el rostro de costado (considerando el uso de lentes/gorra).

## 3. Módulo de Usuarios (Staff)
* **Nuevos Campos:** Se agregarán `DNI` y `Celular` a la base de datos, al formulario modal (con validación para solo números) y a la tabla visual.
* **Buscador:** El filtro de búsqueda se actualizará para que permita buscar usuarios mediante su DNI.

## 4. Módulo de Clientes
* **Eliminar botón "Nuevo Cliente":** Se ocultará/eliminará, ya que el flujo oficial de creación será exclusivamente desde "Inscripción".
* **Cabecera de Tabla:** Se añadirá la columna **"Biometría"** para saber de un vistazo si el cliente se registró con Huella, Facial o Ninguno.
* **Modal Facial:** 
  * Se moverá el texto indicador ("0% - Mire a la izquierda") hacia un costado para que no bloquee la vista del rostro.
  * Se solucionará el problema de la pantalla negra al iniciar el escaneo.

## 5. Módulo Inscripción
* **API DNI:** Se cambiará o respaldará el proveedor de la API de RENIEC para evitar que el sistema se cuelgue.
* **Biometría Integrada:** Se regresará la vista de "pantalla dividida" para registrar el rostro directamente desde la inscripción.
* **Huella Digital:** Se agregará un botón para permitir el registro por huella dactilar (WebAuthn) como alternativa al reconocimiento facial.
* **Planes y Precios Automáticos:** El desplegable de membresías cargará la lista real del sistema. Al seleccionar una, el "Monto a Pagar" se llenará automáticamente y se bloqueará para que no pueda ser editado manualmente.

## 6. Módulo Asistencias (Manual/Huellas)
* **Botón Huella:** Se reemplazará la interfaz actual por un botón destacado de **"Escanear Huella"**.
* **Lógica Automática:** Al escanear la huella, el sistema buscará automáticamente en la tabla de clientes y registrará la asistencia con un mensaje en color verde de "Ingreso Exitoso".

## 7. Módulo Perfiles (Seguridad)
* **Botón Cerrar Sesión:** Se corregirá el bug visual que oculta el botón de cerrar sesión a los roles limitados (como Recepción).
* **Protección de Rutas:** Se agregará validación estricta. Si un rol intenta acceder mediante la URL a un módulo no permitido (ej. Administrar Productos), el sistema lo redirigirá a su pantalla de inicio de forma segura.

## 8. Módulo Gestión de Tienda
* **Subida de Imágenes:** Se solucionará el error al procesar las fotos.
* **Restricción de formato:** Se obligará al sistema a aceptar únicamente archivos de imagen `.jpg` y `.png`.
* **Visualización:** Se asegurará de que el botón de carga de imagen y la vista previa funcionen correctamente.

## 9. Módulo Membresías / Gestor de Planes
* **Calendario Automático:** El campo "Duración días" será reemplazado por un selector de fechas. Al indicar la fecha de inicio, el sistema proyectará automáticamente el vencimiento basándose en los meses reales del calendario.
* **Sincronización:** Los "Tipos" de planes estarán completamente vinculados con el módulo de Inscripción.

## 10. Módulo Pagos
* Se mantendrá tal cual (sin cambios).

## 11. Módulo Historial Ventas
* **Integración DNI:** Se conectará la tabla de ventas con la de clientes para incluir una nueva columna con el DNI del comprador.
* **Buscador:** Se implementará la búsqueda de ventas por DNI.

## 12. Módulo Productos
* **Corrección de Imágenes:** Se arreglará el guardado de imágenes para que dejen de salir con el ícono gris por defecto en la tabla.
* **Restricción JPG/PNG:** Solo se aceptarán fotos reales.
* **Galería de Presentaciones:** Se preparará el sistema para aceptar múltiples fotos por producto.
* **Modal de Detalles:** Al hacer clic en la imagen miniatura de la tabla, se abrirá un modal mostrando: la foto principal, galería de presentaciones, precio unitario, nombre completo y precios por presentación.
0
## 13. Módulo Rutinas
* Queda pendiente para una revisión posterior, una vez completados los puntos anteriores.
