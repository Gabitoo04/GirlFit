# Documentación Oficial del Sistema: GIRL FIT ⚡️

## 1. Resumen Ejecutivo
**GIRL FIT** es un sistema integral de administración web diseñado para gestionar las operaciones diarias de un gimnasio. Permite controlar usuarios, inventario, asignación de roles y rutinas de entrenamiento mediante una interfaz moderna, rápida y unificada.

## 2. Arquitectura del Sistema
El proyecto fue construido bajo un modelo **Cliente-Servidor (API RESTful)**, separando estrictamente la capa de visualización de la capa de datos.

### 2.1. Pila Tecnológica (Tech Stack)
- **Frontend (Capa de Presentación):** 
  - HTML5 y CSS3 para estructura básica.
  - **Bootstrap 5.3** para diseño responsivo (cuadrículas, botones, modales).
  - **Vanilla JavaScript (ES6)** (Librería nativa) y API `fetch` para la comunicación asíncrona.
  - **Chart.js** para renderización de gráficas interactivas.
  - **Font Awesome 6** para iconografía.

- **Backend (Capa Lógica):**
  - **Node.js** como entorno de ejecución.
  - **Express.js** para enrutamiento HTTP de la API REST.

- **Base de Datos (Capa de Persistencia):**
  - **MySQL** gestionada de forma asíncrona con la librería `mysql2/promise`. Se utilizan **consultas parametrizadas** para evitar inyección SQL.

- **Seguridad y Core:**
  - **WebAuthn (FIDO2):** Integración biométrica de vanguardia (Huella / Reconocimiento Facial).
  - **Bcrypt:** Hashing seguro de contraseñas.
  - **Express-Session:** Protección de endpoints, impidiendo el acceso a rutas sin token de sesión válido.
  - **Nodemailer:** Motor para envío de códigos transaccionales (OTP) al correo electrónico.

---

## 3. Módulos del Sistema

El sistema fue escalado partiendo de un flujo lógico de Bizagi, desarrollando módulo por módulo.

### 3.1. Autenticación y Seguridad
- **Login Clásico y Biométrico:** Los usuarios pueden iniciar sesión con credenciales estándar o vinculando sus dispositivos (estilo aplicaciones bancarias o Yape).
- **Recuperación de Contraseña:** Sistema de 3 pasos que envía un código OTP por correo (usando Nodemailer) para restablecer la contraseña de forma segura.

### 3.2. Dashboard Principal
- **Tarjetas de KPI:** Muestran estadísticas en tiempo real (Usuarios Activos, Ingresos Hoy, Perfiles Creados, y Productos Bajos en Stock).
- **Gráficas (Chart.js):** Análisis visual de Ingresos Semanales y Distribución de Perfiles.
- **Bitácora (Activity Log):** Un historial persistente e inteligente de todas las acciones que ocurren en el sistema (Logins, Modificaciones, Eliminaciones, etc.).

### 3.3. Módulo de Usuarios
- **Funcionalidad:** Alta, baja, modificación y lectura de empleados/clientes.
- **Integración:** El campo "Perfil" dejó de ser estático y ahora lee directamente de la tabla de Perfiles, actualizando en cascada los cambios de roles.

### 3.4. Módulo de Perfiles (Roles)
- **Funcionalidad:** Define jerarquías (ej. Admin, Entrenadora).
- **Protección Relacional:** El sistema bloquea la eliminación de un perfil si el servidor detecta que existen usuarios activos que dependen de él.

### 3.5. Módulo de Productos (Inventario)
- **Funcionalidad:** Gestión del catálogo de la tienda o cafetería del gimnasio.
- **Inteligencia Visual:** Las etiquetas de stock reaccionan dinámicamente al valor de inventario:
  - **Verde:** En Stock (> 5 unidades)
  - **Amarillo:** Stock Bajo (1 a 5 unidades)
  - **Rojo:** Agotado (0 unidades)

### 3.6. Módulo de Rutinas
- **Funcionalidad:** Motor de asignación de entrenamiento especializado.
- **Características:** Los usuarios (entrenadores) pueden crear rutinas marcando los **días de la semana** y el **enfoque muscular** (Pecho, Espalda, Glúteo, etc.) mediante casillas de verificación (checkboxes), facilitando la agrupación de ejercicios.

---

## 4. Modificaciones y Mejoras Arquitectónicas Recientes

Durante la etapa de desarrollo se implementaron las siguientes mejoras (Refactors) para subir el sistema a un estándar "Enterprise":

1. **Inteligencia en la Bitácora de Actividades (Diff Tracking):** 
   - *Situación Original:* El log registraba acciones genéricas (Ej: `"Actualizó el producto ID: 1"`).
   - *Mejora:* Se reprogramaron los endpoints `PUT` de todos los módulos. Ahora, el servidor realiza un `SELECT` previo para comparar el estado viejo con el nuevo `req.body`, permitiendo registrar la diferencia exacta.
   - *Resultado actual:* `"Actualizó el perfil Entrenadora (Permisos: Usuarios ➔ Usuarios, Productos)"`

2. **Desacoplamiento de Roles (ENUM a VARCHAR Relacional):**
   - *Situación Original:* Los tipos de perfiles estaban fijados directamente en la base de datos como un `ENUM('Admin', 'Entrenador')`.
   - *Mejora:* Se creó una tabla `perfiles` independiente. Al modificar el nombre de un perfil, el sistema ejecuta un `UPDATE` en cascada sobre todos los usuarios asociados, evitando inconsistencias relacionales.

3. **Corrección de Rutas de Seguridad (CORS / Sincronización):**
   - El proyecto fue extraído del entorno local de OneDrive debido a bloqueos de lectura/escritura asíncrona, moviendo el entorno a la raíz del usuario para optimizar los tiempos del servidor Node.js y compilar las plantillas JS de forma impecable sin interrupciones del antivirus o gestores en la nube.

4. **Implementación de Borrado Lógico (Soft Delete):**
   - *Situación Original:* Los endpoints `DELETE` ejecutaban un borrado físico, perdiendo la trazabilidad de los registros referenciados en la Bitácora.
   - *Mejora:* Se actualizaron todas las tablas (`usuarios`, `perfiles`, `productos`, `rutinas`) para soportar el estado `'Eliminado'`. El servidor ahora ejecuta un `UPDATE` de estado.
   - *Resultado actual:* La información nunca se destruye. La base de datos conserva todo intacto, pero el servidor backend filtra automáticamente los registros con estado 'Eliminado' (`WHERE estado != 'Eliminado'`), logrando que desaparezcan visualmente del Frontend para el usuario común, manteniendo una experiencia limpia sin sacrificar la auditoría.

5. **Refactorización UI/UX (Dashboard y Dark Mode):**
   - *Gráficos (Chart.js):* Se abandonaron los gráficos estáticos gigantes; se implementaron contenedores asimétricos con proporciones fijas (`maintainAspectRatio: false`) y gráficos de líneas suavizadas con gradiente (Income Chart).
   - *Modo Oscuro Integral:* Se forzaron fondos oscuros (`#1e1e1e` y `#2a2a2a`) transparentando tablas y aplicando colores de contraste a los Modales flotantes (`modal-content`) y áreas extendidas (`textarea`).
   - *Interacción y Componentes:* Animaciones Hover en las tarjetas de estadísticas, transformación del logo lateral en botón interactivo y la creación de la clase maestra `.btn-biometria` para asegurar visibilidad en ambos temas.

---
**Fecha de Actualización:** Agosto 2026
**Asistente Técnico:** Inteligencia Artificial Antigravity (Google) - Asistente de Desarrollo de Software para GIRLFIT.
