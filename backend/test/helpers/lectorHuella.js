// =============================================
// Lector de huellas de mentira para las pruebas (autenticador WebAuthn por software)
// =============================================
// Responde como Windows Hello u otro lector: crea una llave (P-256), entrega la llave pública al registrar y
// firma al marcar asistencia. Es criptografía real: el servidor la verifica igual que una huella de verdad.
const crypto = require('crypto');
const { isoCBOR } = require('@simplewebauthn/server/helpers');

const b64 = (b) => Buffer.from(b).toString('base64url');
const hashRp = (rpID) => crypto.createHash('sha256').update(rpID).digest();

function crearLector() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const id = crypto.randomBytes(16);
  let contador = 0;
  // Llave pública en formato COSE (ES256)
  const cose = isoCBOR.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, 'base64url')], [-3, Buffer.from(y, 'base64url')]]));

  return {
    id: b64(id),
    // opciones = lo que respondió .../opciones; origin = http://localhost:PUERTO
    registrar(opciones, origin) {
      const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opciones.challenge, origin, crossOrigin: false }));
      const largo = Buffer.alloc(2); largo.writeUInt16BE(id.length);
      // banderas: presencia (0x01) + verificó la huella (0x04) + trae la llave (0x40)
      const authData = Buffer.concat([hashRp(opciones.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), largo, id, Buffer.from(cose)]);
      const atestacion = isoCBOR.encode(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]));
      return { id: b64(id), rawId: b64(id), type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {},
        response: { clientDataJSON: b64(clientData), attestationObject: b64(atestacion), transports: ['internal'] } };
    },
    firmar(opciones, origin) {
      contador++;
      const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: opciones.challenge, origin, crossOrigin: false }));
      const cuenta = Buffer.alloc(4); cuenta.writeUInt32BE(contador);
      const authData = Buffer.concat([hashRp(opciones.rpId), Buffer.from([0x05]), cuenta]);
      const firma = crypto.sign('sha256', Buffer.concat([authData, crypto.createHash('sha256').update(clientData).digest()]), privateKey);
      return { id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {},
        response: { clientDataJSON: b64(clientData), authenticatorData: b64(authData), signature: b64(firma) } };
    }
  };
}

// Registra una huella con el lector de mentira: url = '/api/clientes/5/huellas' o '/api/inscripcion/huella'
async function registrarHuella(sesion, base, url, cuerpoOpciones = {}) {
  const lector = crearLector();
  const o = await sesion.post(`${url}/opciones`, cuerpoOpciones);
  if (o.status !== 200) return { opciones: o, lector };
  const r = await sesion.post(url, lector.registrar(o.datos, base));
  return { opciones: o, respuesta: r, lector };
}

module.exports = { crearLector, registrarHuella };
