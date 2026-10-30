// =============================================
// GIRL FIT - Huella con el lector del equipo (panel antiguo)
// =============================================
// Igual que frontend/panel-react/src/nucleo/huella.js: WebAuthn (Windows Hello u otro lector). El navegador nunca
// ve la huella: el lector la compara y entrega una llave, que el servidor verifica y guarda.
//   GF_registrarHuella('/api/inscripcion/huella', { documento, nombre })   o   GF_registrarHuella('/api/clientes/5/huellas')
(function () {
  function aBytes(texto) {
    const relleno = '='.repeat((4 - texto.length % 4) % 4);
    const crudo = window.atob((texto + relleno).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(crudo, function (c) { return c.charCodeAt(0); });
  }
  function aTexto(datos) {
    const bytes = new Uint8Array(datos);
    let t = '';
    for (let i = 0; i < bytes.byteLength; i++) t += String.fromCharCode(bytes[i]);
    return window.btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  }
  async function pedir(url, cuerpo) {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
    const d = await r.json().catch(function () { return {}; });
    if (!r.ok) { const e = new Error(d.error || 'No se pudo registrar la huella.'); e.estado = r.status; throw e; }
    return d;
  }

  window.GF_registrarHuella = async function (url, cuerpo) {
    if (!window.PublicKeyCredential) throw new Error('Este navegador no permite usar el lector de huellas.');
    const o = await pedir(url + '/opciones', cuerpo);
    const cred = await navigator.credentials.create({
      publicKey: Object.assign({}, o, {
        challenge: aBytes(o.challenge),
        user: Object.assign({}, o.user, { id: aBytes(o.user.id) }),
        excludeCredentials: (o.excludeCredentials || []).map(function (c) { return Object.assign({}, c, { id: aBytes(c.id) }); })
      })
    });
    return pedir(url, {
      id: cred.id, rawId: aTexto(cred.rawId), type: cred.type,
      authenticatorAttachment: cred.authenticatorAttachment, clientExtensionResults: cred.getClientExtensionResults(),
      response: {
        clientDataJSON: aTexto(cred.response.clientDataJSON),
        attestationObject: aTexto(cred.response.attestationObject),
        transports: cred.response.getTransports ? cred.response.getTransports() : []
      }
    });
  };

  window.GF_mensajeErrorHuella = function (e) {
    if (e && e.name === 'NotAllowedError') return 'Se canceló la lectura o se agotó el tiempo. Vuelve a intentarlo.';
    if (e && e.name === 'NotSupportedError') return 'Este equipo no tiene un lector de huellas compatible.';
    if (e && e.name === 'SecurityError') return 'El lector solo funciona abriendo el sistema desde esta laptop (localhost) o con HTTPS.';
    return (e && e.message) || 'No se pudo registrar la huella.';
  };
})();
