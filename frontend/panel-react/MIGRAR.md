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

# Reglas de usabilidad (auditoría del 21/10/2026)

Pensado para personal de recepción no técnico. Modelos aprobados: `Caja.jsx` y `Reportes.jsx`.

1. **Encabezado**: `<Pagina titulo icono ayuda="una línea que explica para qué sirve" acciones={...}>`. La campana y
   el avatar quedan siempre arriba a la derecha; los botones del módulo van en `acciones` (fila de abajo), con
   **un solo botón principal** (`btn btn-gym fw-bold`, ícono + texto) al final. Nunca `text-white` en `btn-gym`.
2. **Acciones por fila**: `<AccionesFila acciones={[máx. 2 con texto]} menu={[el resto]} />` (componentes/Ui.jsx).
   Lo destructivo (Anular, Eliminar/Ocultar) va SIEMPRE en el menú con `peligro: true` y confirmación que diga qué
   pasa ("No se borra: queda en el historial"). Si afecta dinero, pedir el motivo con `pedirMotivo()` (avisos.js)
   cuando la API lo acepte. Nada de botones solo-ícono sin texto en la acción principal.
3. **Estados vacíos**: `<EstadoVacio>` o `<FilaVacia columnas={n}>` con ícono, frase amable y el botón de la acción.
4. **Buscador**: `<Buscador placeholder="Buscar por nombre o DNI">` (decir por qué campos busca).
5. **Filtros rápidos**: `<FiltrosRapidos opciones={[{id, texto, n, tipo}]}>` con contador (ej. Por vencer 3).
6. **Estados**: `<Estado tipo="ok|aviso|error|neutro">` con significado fijo: verde bien/vigente/pagado, ámbar
   atención/por vencer, rojo problema/vencida/anulada, gris inactivo. Los métodos de pago no llevan colores fuertes.
   "Anulado" (no "Cancelado") para pagos anulados, con el monto tachado.
7. **Montos**: clase `monto` (negro y negrita), nunca en rosa claro.
8. **Textos**: sin jerga técnica (no "Catálogo", "biometría", "Presentaciones dinámicas", ".env", códigos de API).
   Ayudas de una línea; lo largo, en un `<details>` "¿Qué es esto?".
9. **Formularios**: secciones con título, `*` en lo obligatorio, lo opcional en un `<details>` "Más opciones",
   ejemplos en los placeholder. Al guardar, `toast('… guardado')`.
10. **Celular** (< 576 px): que nada se desborde; ocultar columnas secundarias con `d-none d-md-table-cell`;
    botones de al menos 38 px de alto.
11. **No romper pruebas**: conservar los `id` y textos que usan las pruebas (busca el módulo en
    `backend/test/e2e/*.js`, por ejemplo `grep -n "tabla-sedes\|Nueva sede" backend/test/e2e/*.js`). Si un cambio
    obliga a cambiar una prueba, NO la edites: avísalo en el informe con el selector y el texto nuevo.
