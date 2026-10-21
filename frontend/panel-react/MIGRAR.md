# Cómo pasar un módulo del panel antiguo a React

Módulo modelo: `src/modulos/Sedes.jsx` (leerlo completo antes de empezar). Piezas comunes: ver README.md.

## Qué leer del módulo antiguo
- `frontend/panel/views/<modulo>.html`: lo que está dentro de `<div class="content ...">` (la fila del título, el
  contenido y las ventanas `.modal`). Lo de arriba (menú, avatar, campana) ya lo pone `<Pagina>`.
- `frontend/panel/js/<modulo>.js` y cualquier otro script propio que cargue esa vista (no tema/common/menu/auth).
- Las funciones de `frontend/panel/js/common.js` que use (ver su equivalente en README.md).

## Reglas (obligatorias)
1. **Mismo resultado para la usuaria**: mismos textos, títulos, íconos, botones, columnas, mensajes de error y de
   éxito, mismas clases de Bootstrap y del panel (`table-container`, `btn-gym`, `rep-card`...). Conservar los `id`
   de las tablas y contenedores principales (por ejemplo `tabla-sedes`): las pruebas los usan.
2. **Misma API**: mismas rutas, métodos y cuerpos que el módulo antiguo. No tocar `backend/`.
3. **Sin HTML a mano**: nada de `innerHTML` ni `dangerouslySetInnerHTML`. En los avisos de SweetAlert con `html:`,
   todo dato de la base va con `escaparHTML()`.
4. **Campos**: `<Campo>`, `<CampoNumero>`, `<Selector>` (componentes/Campos.jsx). `data-validar="x"` -> `validar="x"`;
   `data-solo="x"` -> `solo="x"`; `type="number"` con `step="0.01"` -> `<CampoNumero decimales={2}>`;
   `data-negativos` -> `negativos`; `required` -> `obligatorio`. Nombres y apellidos: `<CamposNombre>`.
5. **Ventanas**: `Modal` de `react-bootstrap` (como Sedes). Confirmaciones y avisos: `nucleo/avisos.js`.
6. **Tiempo real**: si el módulo antiguo escucha `io('/web')`, usar `useTiempoReal([...mismas áreas], cargar)`.
   Áreas que emite el servidor: ver `backend/src/sockets/web.js` y las llamadas a `avisar(...)`/`avisarWeb(...)` en
   `backend/src/services`. Si el servidor emite un área que corresponde a los datos del módulo, escucharla aunque el
   módulo antiguo no lo hiciera (en el sistema todo cambio se ve al instante, sin F5).
7. **Eliminar** = borrado lógico en el servidor (ya lo hace la API). No cambiar eso.
8. **Perfiles**: donde el módulo antiguo mira `window.userSessionProfile` o el perfil, usar `sesion.perfil`
   (`'Admin'`, `'Recepcionista'`, ...) y `sesion.opciones` (null = Admin, ve todo).
9. **Ir a otro módulo**: `ir('/membresias?cliente=5')` (nunca `window.location`). Abrir PDF o descargas: igual que antes.
10. **No editar** archivos compartidos (`src/nucleo/*`, `src/componentes/*`, `src/nucleo/modulos.js`), ni el panel
    antiguo, ni `backend/`. Si falta una pieza común, hacerla dentro del archivo del módulo y avisarlo en el informe.
11. Comentarios en español, cortos y simples, como en Sedes.jsx. Sin TypeScript. Sin dependencias nuevas.
12. Exportar por defecto el componente: `export default function Nombre({ sesion, ir, ruta })`. `ruta` trae la
    dirección completa (por ejemplo `/membresias?cliente=5`) si el módulo antiguo leía parámetros de la URL.

## Comprobar
Desde `frontend/panel-react`: `npx oxlint src/modulos/<Nombre>.jsx` (revisa la
sintaxis, variables sin definir y sin usar). Debe terminar sin errores. Luego releer el archivo comparándolo con el
módulo antiguo, función por función, para no perder ningún botón, columna, validación ni mensaje.
No correr pruebas, no encender servidores, no hacer commits: el registro en `modulos.js`, la compilación final y
las pruebas en el navegador las hace quien coordina.
