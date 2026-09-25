const { 
  generateRegistrationOptions, 
  verifyRegistrationResponse, 
  generateAuthenticationOptions, 
  verifyAuthenticationResponse 
} = require('@simplewebauthn/server');
const { sequelize } = require('../models');

// Reutilizamos la conexión vieja pool para esto, o sequelize.query
// pero la lógica es la misma.

class WebAuthnService {
  constructor() {
    this.rpName = 'GIRL FIT';
    this.rpID = 'localhost'; 
  }
  
  async getOrigin(req) {
    const forwardedHost = req.get('x-forwarded-host');
    const isDevTunnel = forwardedHost && forwardedHost.includes('.devtunnels.ms');
    return isDevTunnel ? `https://${forwardedHost}` : (req.get('origin') || 'http://localhost:3000');
  }

  async generateRegistration(user, req) {
    const userPasskeys = await sequelize.query(
      "SELECT credential_id FROM credenciales_biometricas WHERE usuario_id = ?",
      { replacements: [user.id], type: sequelize.QueryTypes.SELECT }
    );

    const options = await generateRegistrationOptions({
      rpName: this.rpName,
      rpID: this.rpID,
      userID: user.id.toString(),
      userName: user.correo,
      attestationType: 'none',
      excludeCredentials: userPasskeys.map(passkey => ({
        id: Buffer.from(passkey.credential_id, 'base64'),
        type: 'public-key',
      })),
      authenticatorSelection: {
        residentKey: 'discouraged',
        userVerification: 'preferred',
      },
    });

    req.session.currentChallenge = options.challenge;
    return options;
  }

  async verifyRegistration(user, body, expectedChallenge, req) {
    const origin = await this.getOrigin(req);
    const verification = await verifyRegistrationResponse({
      response: body,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: this.rpID,
    });

    if (verification.verified && verification.registrationInfo) {
      const { credentialPublicKey, credentialID, counter } = verification.registrationInfo;
      const publicKeyBase64 = Buffer.from(credentialPublicKey).toString('base64');
      const credentialIDBase64 = Buffer.from(credentialID).toString('base64');

      await sequelize.query(
        "INSERT INTO credenciales_biometricas (usuario_id, credential_id, public_key, counter) VALUES (?, ?, ?, ?)",
        { replacements: [user.id, credentialIDBase64, publicKeyBase64, counter], type: sequelize.QueryTypes.INSERT }
      );
    }
    return verification;
  }

  async generateAuth(correo, req) {
    const [user] = await sequelize.query("SELECT * FROM usuarios WHERE correo = ?", { replacements: [correo], type: sequelize.QueryTypes.SELECT });
    if (!user) throw new Error('Usuario no encontrado');

    const userPasskeys = await sequelize.query(
      "SELECT * FROM credenciales_biometricas WHERE usuario_id = ?",
      { replacements: [user.id], type: sequelize.QueryTypes.SELECT }
    );

    if (!userPasskeys || userPasskeys.length === 0) {
      throw new Error('No hay credenciales biométricas registradas para este usuario.');
    }

    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      allowCredentials: userPasskeys.map(passkey => ({
        id: Buffer.from(passkey.credential_id, 'base64'),
        type: 'public-key',
      })),
      userVerification: 'preferred',
    });

    req.session.currentChallenge = options.challenge;
    return options;
  }

  async verifyAuth(correo, body, expectedChallenge, req) {
    const origin = await this.getOrigin(req);
    const [user] = await sequelize.query("SELECT * FROM usuarios WHERE correo = ?", { replacements: [correo], type: sequelize.QueryTypes.SELECT });
    
    const userPasskeys = await sequelize.query(
      "SELECT * FROM credenciales_biometricas WHERE usuario_id = ?",
      { replacements: [user.id], type: sequelize.QueryTypes.SELECT }
    );

    const bodyCredIDBuffer = Buffer.from(body.id, 'base64');
    let dbPasskey = null;
    
    for (const pk of userPasskeys) {
      const pkBuffer = Buffer.from(pk.credential_id, 'base64');
      if (pkBuffer.equals(bodyCredIDBuffer)) {
        dbPasskey = pk;
        break;
      }
    }

    if (!dbPasskey) throw new Error('Credencial no encontrada en la base de datos');

    const verification = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: this.rpID,
      authenticator: {
        credentialPublicKey: Buffer.from(dbPasskey.public_key, 'base64'),
        credentialID: Buffer.from(dbPasskey.credential_id, 'base64'),
        counter: dbPasskey.counter,
      },
    });

    if (verification.verified) {
      await sequelize.query(
        "UPDATE credenciales_biometricas SET counter = ? WHERE id = ?",
        { replacements: [verification.authenticationInfo.newCounter, dbPasskey.id], type: sequelize.QueryTypes.UPDATE }
      );
      
      // Registrar log ingreso
      await sequelize.query("INSERT INTO log_ingresos (usuario_id) VALUES (?)", { replacements: [user.id], type: sequelize.QueryTypes.INSERT });
    }
    
    return { verified: verification.verified, user };
  }
}
module.exports = new WebAuthnService();