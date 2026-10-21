// Librería del escaneo facial (frontend/panel/js/escaneoFacial.js): cámara, captura de cuadros, escaneo guiado y
// máscara. Es la MISMA que usa el panel antiguo; se carga una sola vez como script y se usa con refs de React.
let promesa = null;

export function cargarEscaneo() {
  if (window.EscaneoFacial) return Promise.resolve(window.EscaneoFacial);
  if (!promesa) {
    promesa = new Promise((ok, falla) => {
      const s = document.createElement('script');
      s.src = '/js/escaneoFacial.js?v=20261021r';
      s.onload = () => (window.EscaneoFacial ? ok(window.EscaneoFacial) : falla(new Error('No se pudo cargar el escaneo facial')));
      s.onerror = () => { promesa = null; falla(new Error('No se pudo cargar el escaneo facial')); };
      document.head.appendChild(s);
    });
  }
  return promesa;
}
