// Escaneo facial (cámara, captura de cuadros, escaneo guiado y máscara): está en escaneoFacialLib.js y se carga
// solo al abrir un módulo que usa la cámara (Inscripción, Clientes o Asistencia facial).
let promesa = null;

export function cargarEscaneo() {
  if (!promesa) promesa = import('./escaneoFacialLib.js').then(m => m.default).catch((e) => { promesa = null; throw e; });
  return promesa;
}
