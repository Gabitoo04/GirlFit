// Formulario de pago de la app del celular (pago.html). En un archivo aparte y no en un <script> en línea: la política
// CSP de la web no permite código en línea (si alguien lograra inyectar HTML, el navegador no lo ejecuta).
window.escaparHTML = function (t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
};

(async function () {
  var enviar = function (r) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(r));
  };
  var d = window.GF_PAGO;
  // Qué se paga: el pedido de la Tienda (por defecto) o la renovación de la membresía. Solo estas dos direcciones.
  var URLS = ['/api/publico/mi-cuenta/tienda/pedido', '/api/publico/mi-cuenta/renovar'];
  if (!d || !d.token) { enviar({ ok: false, datos: { error: 'No se pudo abrir el pago. Vuelve a intentarlo.' } }); return; }
  try {
    var r = await PagoOnline.pagar({
      url: URLS.indexOf(d.url) >= 0 ? d.url : URLS[0], cuerpo: d.cuerpo, monto: d.monto, concepto: d.concepto, email: d.email,
      cabeceras: { Authorization: 'Bearer ' + d.token }
    });
    enviar(r ? r : { cancelado: true });
  } catch (e) {
    enviar({ ok: false, datos: { error: e.message || 'No se pudo completar el pago.' } });
  }
})();
