# Diagramas BPMN por módulo (para Bizagi Modeler)

Un diagrama por módulo del sistema GIRL FIT: qué puede hacer el usuario en esa pantalla y qué hace el sistema por detrás. Están en formato **BPMN 2.0** (`.bpmn`), el estándar que Bizagi importa.

## Cómo abrirlos en Bizagi

1. Abre **Bizagi Modeler**.
2. Menú **Archivo → Importar → BPMN** (en algunas versiones: *Importar → Importar de BPMN 2.0*).
3. Elige el archivo `.bpmn` del módulo.
4. Queda como un diagrama normal de Bizagi: puedes mover formas, cambiar colores y exportarlo a imagen, PDF o Word. Guárdalo con **Guardar como** para tener el `.bpm` de Bizagi.

La carpeta `vistas/` tiene una imagen de cada diagrama para revisarlo rápido sin abrir Bizagi.

## Cómo se leen

- **Carriles:** Usuario (Administrador / Recepción), Sistema GIRL FIT y, según el módulo, Clienta, Servicio de consulta DNI, Mercado Pago y Correo electrónico.
- **Inicio común:** el usuario entra al módulo → el sistema verifica su sesión y el permiso de su perfil → si no lo tiene, lo redirige a su primer módulo permitido.
- **¿Qué acción realiza?:** una rama por cada cosa que se puede hacer en el módulo (crear, editar, congelar, cobrar, anular…).
- **Decisiones:** rombos con *Sí* / *No* (por ejemplo, *¿Datos válidos?*, *¿Es menor de edad?*, *¿Pago aprobado?*). Por el *No* el proceso termina con el mensaje que ve el usuario.
- **Tipos de tarea:** con persona = la hace el usuario o la clienta; con engranaje = la hace el sistema o un servicio; con sobre = envío de correo.

## Módulos

| N.° | Archivo | Módulo |
|---|---|---|
| 01 | `01_Acceso_al_sistema.bpmn` | Inicio de sesión, recuperación de contraseña y cierre de sesión |
| 02 | `02_Dashboard.bpmn` | Dashboard |
| 03 | `03_Inscripcion.bpmn` | Inscripción presencial (apoderado, biometría opcional, términos) |
| 04 | `04_Clientes.bpmn` | Clientes (datos, correo, autorización biométrica, rostro, huella) |
| 05 | `05_Membresias.bpmn` | Membresías (planes, ofertas y congelamiento) |
| 06 | `06_Asistencia_facial.bpmn` | Asistencia facial en vivo |
| 07 | `07_Asistencias.bpmn` | Asistencias (manual y con huella) |
| 08 | `08_Rutinas.bpmn` | Rutinas y su asignación a clientas |
| 09 | `09_Pagos.bpmn` | Pagos (renovación y anulación) |
| 10 | `10_Productos.bpmn` | Productos y venta en recepción |
| 11 | `11_Historial_ventas.bpmn` | Historial de ventas y entrega de pedidos web |
| 12 | `12_Cierre_de_caja.bpmn` | Cierre de caja |
| 13 | `13_Carrusel_inicio.bpmn` | Carrusel del inicio de la web |
| 14 | `14_Gestion_tienda.bpmn` | Gestión de tienda (logos, enlaces y videos) |
| 15 | `15_Sedes.bpmn` | Sedes |
| 16 | `16_Entrenadoras.bpmn` | Entrenadoras |
| 17 | `17_Espacios.bpmn` | Espacios |
| 18 | `18_Reportes.bpmn` | Reportes |
| 19 | `19_Auditoria.bpmn` | Auditoría |
| 20 | `20_Libro_reclamaciones.bpmn` | Libro de Reclamaciones (web y sistema) |
| 21 | `21_Usuarios.bpmn` | Usuarios |
| 22 | `22_Perfiles.bpmn` | Perfiles y permisos |
| 23 | `23_Configuracion.bpmn` | Configuración (apariencia y datos del gimnasio) |
| 24 | `24_Pagina_web_clienta.bpmn` | Página web: inscripción, renovación y compra en línea |

## Volver a generarlos

Si cambia un módulo, edita `fuente/modulos.py` (los pasos de cada acción) y ejecuta:

```
python fuente/generar.py .
```

`fuente/validar.js` abre cada archivo con el visor bpmn-js para comprobar que no tenga errores y vuelve a crear las imágenes de `vistas/`.
