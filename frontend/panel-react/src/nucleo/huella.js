// Huella con el lector del equipo (WebAuthn: Windows Hello u otro lector compatible). El navegador nunca ve la
// huella: el lector la compara y entrega una llave, que el servidor verifica y guarda.
// Lo usan Inscripción (url '/api/inscripcion/huella') y Clientes ('/api/clientes/:id/huellas').
import { api } from './api';

export function base64urlABytes(texto) {
  const relleno = '='.repeat((4 - texto.length % 4) % 4);
  const crudo = window.atob((texto + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(crudo, c => c.charCodeAt(0));
}
export function bytesABase64url(datos) {
  const bytes = new Uint8Array(datos);
  let texto = '';
  for (let i = 0; i < bytes.byteLength; i++) texto += String.fromCharCode(bytes[i]);
  return window.btoa(texto).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// 1) el servidor da las opciones  2) el lector pide el dedo  3) el servidor verifica y guarda (o deja en la sesión)
export async function registrarHuella(url, cuerpo = {}) {
  if (!window.PublicKeyCredential) throw new Error('Este navegador no permite usar el lector de huellas.');
  const o = await api(`${url}/opciones`, { metodo: 'POST', cuerpo });
  const cred = await navigator.credentials.create({
    publicKey: {
      ...o,
      challenge: base64urlABytes(o.challenge),
      user: { ...o.user, id: base64urlABytes(o.user.id) },
      excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: base64urlABytes(c.id) }))
    }
  });
  return api(url, {
    metodo: 'POST',
    cuerpo: {
      id: cred.id, rawId: bytesABase64url(cred.rawId), type: cred.type,
      authenticatorAttachment: cred.authenticatorAttachment, clientExtensionResults: cred.getClientExtensionResults(),
      response: {
        clientDataJSON: bytesABase64url(cred.response.clientDataJSON),
        attestationObject: bytesABase64url(cred.response.attestationObject),
        transports: cred.response.getTransports ? cred.response.getTransports() : []
      }
    }
  });
}

// Mensaje claro para la recepción según lo que respondió el lector
export function mensajeErrorHuella(e) {
  if (e && e.name === 'NotAllowedError') return 'Se canceló la lectura o se agotó el tiempo. Vuelve a intentarlo.';
  if (e && e.name === 'NotSupportedError') return 'Este equipo no tiene un lector de huellas compatible.';
  if (e && e.name === 'SecurityError') return 'El lector solo funciona abriendo el sistema desde esta laptop (localhost) o con HTTPS.';
  return (e && e.message) || 'No se pudo registrar la huella.';
}
