// En el celular las tablas del panel no se deslizan de costado: cada fila se ve como una tarjeta con
// "Columna: valor" (estilos/tema.css, .gf-tabla-movil). Aquí cada celda recibe el título de su columna
// (data-label) tomado del encabezado de la tabla, así ningún módulo tiene que repetirlo a mano.
// Una tabla que deba seguir como tabla en el celular lleva el atributo data-sin-tarjetas.

function etiquetar(tabla) {
  if (tabla.hasAttribute('data-sin-tarjetas') || !tabla.tHead || !tabla.tHead.rows.length) return;
  const titulos = [];
  for (const th of tabla.tHead.rows[tabla.tHead.rows.length - 1].cells) {
    const texto = th.textContent.trim();
    for (let i = 0; i < (th.colSpan || 1); i++) titulos.push(texto);
  }
  if (!titulos.some(Boolean)) return;
  if (!tabla.classList.contains('gf-tabla-movil')) tabla.classList.add('gf-tabla-movil');
  for (const cuerpo of [...tabla.tBodies, ...(tabla.tFoot ? [tabla.tFoot] : [])]) {
    for (const fila of cuerpo.rows) {
      let columna = 0;
      for (const celda of fila.cells) {
        // Una celda que ocupa varias columnas ("No hay datos", totales) va a lo ancho, sin título
        const titulo = (celda.colSpan || 1) > 1 ? '' : (titulos[columna] || '');
        if (celda.getAttribute('data-label') !== titulo) celda.setAttribute('data-label', titulo);
        columna += celda.colSpan || 1;
      }
    }
  }
}

export function instalarTablasMovil() {
  let pendiente = false;
  const revisar = () => { pendiente = false; document.querySelectorAll('table').forEach(etiquetar); };
  // Solo cambios de contenido (no de atributos): poner data-label no vuelve a disparar al observador
  new MutationObserver(() => { if (!pendiente) { pendiente = true; requestAnimationFrame(revisar); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  revisar();
}
