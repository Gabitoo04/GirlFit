const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const {
    generateRegistrationOptions,
    verifyRegistrationResponse,
    generateAuthenticationOptions,
    verifyAuthenticationResponse
} = require('@simplewebauthn/server');

const { requireOpcion } = require('../middlewares/authMiddleware');

const rpName = 'GIRLFIT Biometría Clientes';

// El dominio se toma de la petición: funciona en localhost, por IP o por túnel
const getRpID = (req) => req.hostname;
const getOrigin = (req) => `${req.protocol}://${req.get('host')}`;

// Registrar huellas: módulo Clientes. Leer huella para asistencia: módulo Asistencias.
router.use(['/register-options', '/register-verify'], requireOpcion('clientes'));
router.use(['/login-options', '/login-verify'], requireOpcion('asistencias'));

// Utility to convert ArrayBuffer to Base64URL
function bufferToBase64URL(buffer) {
    const bytes = new Uint8Array(buffer);
    let str = '';
    for (const charCode of bytes) {
        str += String.fromCharCode(charCode);
    }
    const base64String = btoa(str);
    return base64String.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}


// ==========================================
// REGISTRO DE HUELLA PARA CLIENTE
// ==========================================
router.post('/register-options', async (req, res, next) => {
    try {
        const { cliente_id } = req.body;
        if (!cliente_id) return res.status(400).json({ error: 'Falta cliente_id' });

        const [clientes] = await pool.execute('SELECT * FROM clientes WHERE id = ?', [cliente_id]);
        if (clientes.length === 0) return res.status(404).json({ error: 'Cliente no encontrado' });
        await require('../services/consentimientoService').exigirVigente(cliente_id); // dato biométrico: requiere consentimiento
        
        const cliente = clientes[0];

        // Ensure userHandle is exactly 64 bytes (string padded)
        const userHandleStr = String(cliente.id).padStart(64, '0');
        const userHandle = Uint8Array.from(userHandleStr, c => c.charCodeAt(0));

        const options = await generateRegistrationOptions({
            rpName,
            rpID: getRpID(req),
            userID: userHandle,
            userName: cliente.correo || `cliente${cliente.id}@girlfit.com`,
            userDisplayName: cliente.nombre,
            attestationType: 'none',
            authenticatorSelection: {
                residentKey: 'required',
                userVerification: 'preferred',
            }
        });

        req.session.webauthnRegistro = { cliente_id: String(cliente_id), challenge: options.challenge };
        res.json(options);
    } catch (e) {
        next(e);
    }
});

router.post('/register-verify', async (req, res, next) => {
    try {
        const { cliente_id, body } = req.body;
        const pendiente = req.session.webauthnRegistro;
        req.session.webauthnRegistro = undefined; // Un solo uso
        if (!pendiente || pendiente.cliente_id !== String(cliente_id)) return res.status(400).json({ error: 'Challenge no encontrado' });

        const verification = await verifyRegistrationResponse({
            response: body,
            expectedChallenge: pendiente.challenge,
            expectedOrigin: getOrigin(req),
            expectedRPID: getRpID(req),
        });

        if (verification.verified && verification.registrationInfo) {
            const { credentialID, credentialPublicKey, counter } = verification.registrationInfo;

            const credentialIDBase64 = bufferToBase64URL(credentialID);
            const publicKeyBase64 = bufferToBase64URL(credentialPublicKey);

            await pool.execute(
                'INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, counter, transports) VALUES (?, ?, ?, ?, ?)',
                [cliente_id, credentialIDBase64, publicKeyBase64, counter, 'internal']
            );

            res.json({ success: true });
        } else {
            res.json({ success: false, error: 'Verificación fallida' });
        }
    } catch (e) {
        next(e);
    }
});

// ==========================================
// ASISTENCIA (VERIFICACIÓN)
// ==========================================
router.post('/login-options', async (req, res, next) => {
    try {
        const options = await generateAuthenticationOptions({
            rpID: getRpID(req),
            userVerification: 'preferred',
        });

        req.session.webauthnLogin = options.challenge;
        res.json(options);
    } catch (e) {
        next(e);
    }
});

router.post('/login-verify', async (req, res, next) => {
    try {
        const body = req.body;
        const expectedChallenge = req.session.webauthnLogin;
        req.session.webauthnLogin = undefined; // Un solo uso

        if (!expectedChallenge) return res.status(400).json({ error: 'Challenge no encontrado' });

        // We don't know the client ID yet. But the credential ID is passed in body.id
        // Look up the credential in DB
        const [creds] = await pool.execute(
            'SELECT * FROM credenciales_huella_clientes WHERE credential_id = ? AND cliente_id IS NOT NULL',
            [body.id]
        );

        if (creds.length === 0) {
            return res.status(404).json({ error: 'Credencial no registrada en el sistema' });
        }

        const cred = creds[0];
        
        // Helper from base64url to Uint8Array
        function base64urlToBuffer(base64url) {
            const padding = '='.repeat((4 - base64url.length % 4) % 4);
            const base64 = (base64url + padding).replace(/\-/g, '+').replace(/_/g, '/');
            const rawData = atob(base64);
            const outputArray = new Uint8Array(rawData.length);
            for (let i = 0; i < rawData.length; ++i) {
                outputArray[i] = rawData.charCodeAt(i);
            }
            return outputArray;
        }

        const authenticator = {
            credentialID: base64urlToBuffer(cred.credential_id),
            credentialPublicKey: base64urlToBuffer(cred.public_key),
            counter: cred.counter,
        };

        const verification = await verifyAuthenticationResponse({
            response: body,
            expectedChallenge,
            expectedOrigin: getOrigin(req),
            expectedRPID: getRpID(req),
            authenticator,
        });

        if (verification.verified) {
            // Update counter
            await pool.execute('UPDATE credenciales_huella_clientes SET counter = ? WHERE id = ?', [
                verification.authenticationInfo.newCounter,
                cred.id
            ]);
            
            // Return the identified client
            const [clientes] = await pool.execute("SELECT nombre FROM clientes WHERE id = ? AND estado <> 'Eliminado' AND consentimiento_biometrico = 1", [cred.cliente_id]);
            if (clientes.length === 0) return res.status(404).json({ error: 'Cliente no encontrado o eliminado' });

            res.json({ success: true, cliente_id: cred.cliente_id, nombre: clientes[0].nombre });
        } else {
            res.json({ success: false, error: 'Fallo al verificar la huella' });
        }
    } catch (e) {
        next(e);
    }
});

module.exports = router;
