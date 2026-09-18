// =============================================
// GIRL FIT - Servidor Express (API Completa)
// =============================================
const express = require('express');
const path = require('path');
const fs = require('fs');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const { pool, testConnection } = require('./src/config/db');
// ID de confianza (RP ID) - en producción debe ser tu dominio real
const rpName = 'GIRL FIT';
const PORT = 3000;

const app = express();
app.set('trust proxy', 1); // Confiar en túneles (DevTunnels, Ngrok)

// Función auxiliar para registrar en bitácora
async function registrarBitacora(usuario_id, accion, descripcion) {
  try {
    await pool.execute(
      'INSERT INTO bitacora (usuario_id, accion, descripcion) VALUES (?, ?, ?)',
      [usuario_id || null, accion, descripcion]
    );
  } catch (error) {
    console.error('Error registrando en bitácora:', error);
  }
}

// =============================================
// MIDDLEWARE
// =============================================
app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ limit: "200mb", extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET || 'girlfit_secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 2 } // 2 horas
}));

// =============================================
// CONFIGURACIÓN DE NODEMAILER (Gmail)
// =============================================
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD
  }
});

// =============================================
// MIDDLEWARE DE PROTECCIÓN DE RUTAS
// =============================================
const publicPages = ['/login.html', '/recuperar.html', '/registro.html', '/', '/favicon.ico'];
const publicPaths = ['/css', '/js', '/img', '/css', '/js', '/img', '/api'];

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  // Permitir archivos estáticos, APIs y páginas públicas
  const isPublicPage = publicPages.includes(req.path);
  const isPublicPath = publicPaths.some(p => req.path.startsWith(p));

  if (isPublicPage || isPublicPath) {
    return next();
  }

  // Si es un HTML y no hay sesión, redirigir al login
  if (req.path.endsWith('.html') && !req.session.userId) {
    return res.redirect('/login.html');
  }

  next();
});

// Archivos estáticos
app.use(express.static(path.join(__dirname, '../frontend/views')));
app.use('/css', express.static(path.join(__dirname, '../frontend/css')));
app.use('/js', express.static(path.join(__dirname, '../frontend/js')));
app.use('/img', express.static(path.join(__dirname, '../frontend/img')));
app.use('/paginaweb', express.static(path.join(__dirname, '../paginaweb')));

// Ruta raíz → Login
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views', 'login.html'));
});


// =============================================
// MIDDLEWARE: VERIFICACIÓN DE ROL
// =============================================
function requireRole(...roles) {
  return (req, res, next) => {
    // // // bypassed
    if (roles.length > 0 && !roles.includes(req.session.userPerfil)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción' });
    }
    next();
  };
}


// =============================================
// MIDDLEWARE: VERIFICACIÓN DE ROL
// =============================================
function requireRole(...roles) {
  return (req, res, next) => {
    // bypassed
    if (roles.length > 0 && !roles.includes(req.session.userPerfil)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción' });
    }
    next();
  };
}

// =============================================
// API: LOGIN
// =============================================
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Correo y contraseña son obligatorios' });
    }

    // Buscar usuario por correo O nombre
    const [rows] = await pool.execute(
      'SELECT * FROM usuarios WHERE correo = ? OR nombre = ?',
      [email, email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Usuario o correo no encontrado' });
    }

    const user = rows[0];

    // Verificar que el usuario esté activo
    if (user.estado !== 'Activo') {
      return res.status(403).json({ error: 'Tu cuenta está inactiva. Contacta al administrador.' });
    }

    // Verificar contraseña
    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Contraseña incorrecta' });
    }

    // Registrar ingreso en log_ingresos
    await pool.execute(
      'INSERT INTO log_ingresos (usuario_id, fecha_ingreso) VALUES (?, NOW())',
      [user.id]
    );

    // Crear sesión
    req.session.userId = user.id;
    req.session.userName = user.nombre;
    req.session.userEmail = user.correo;
    req.session.userPerfil = user.perfil;

    res.json({
      success: true,
      message: 'Login exitoso',
      user: {
        id: user.id,
        nombre: user.nombre,
        correo: user.correo,
        perfil: user.perfil
      }
    });

    // Bitácora
    await registrarBitacora(user.id, 'LOGIN', `El usuario ${user.nombre} inició sesión con contraseña.`);

  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// =============================================

// Función auxiliar para calcular rpID y origin dinámicamente
function getWebAuthnConfig(req) {
  // 1. Obtener rpID real
  const forwardedHost = req.header('x-forwarded-host');
  let rpID = req.hostname;
  
  if (forwardedHost) {
    rpID = forwardedHost.split(':')[0];
  } else if (req.header('host')) {
    rpID = req.header('host').split(':')[0];
  }
  
  // 2. Determinar protocolo real
  let proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  if (rpID.includes('devtunnels.ms') || rpID.includes('ngrok-free.app')) {
      proto = 'https';
  }
  
  // 3. Determinar origen exacto ignorando la cabecera Origin reescrita por DevTunnels
  let origin;
  if (rpID === 'localhost' || rpID === '127.0.0.1') {
      origin = proto + '://' + rpID + ':3000';
  } else {
      origin = proto + '://' + rpID;
  }
  
  return { rpID, origin };
}

// API: WEBAUTHN (BIOMETRÍA)
// =============================================

// 1. Iniciar registro de dispositivo (Huella/Rostro)
app.get('/api/webauthn/registro/opciones', async (req, res) => {
  // bypassed
  
  try {
    const [users] = await pool.execute('SELECT * FROM usuarios WHERE id = ?', [req.session.userId]);
    const user = users[0];

    const [creds] = await pool.execute('SELECT credential_id, transports FROM credenciales_biometricas WHERE usuario_id = ?', [user.id]);
    
    const { rpID } = getWebAuthnConfig(req);
      const options = await generateRegistrationOptions({
        rpName,
        rpID,
      userID: user.id.toString(),
      userName: user.correo,
      userDisplayName: user.nombre,
      attestationType: 'none',
      excludeCredentials: creds.map(cred => ({
        id: Buffer.from(cred.credential_id, 'base64'),
        type: 'public-key',
        transports: cred.transports ? cred.transports.split(',') : ['internal'],
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    req.session.currentChallenge = options.challenge;
    res.json(options);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al generar opciones' });
  }
});

// 2. Verificar registro
app.post('/api/webauthn/registro/verificar', async (req, res) => {
  // bypassed

  try {
    const body = req.body;
    const expectedChallenge = req.session.currentChallenge;

    let verification;
    try {
      const { rpID, origin } = getWebAuthnConfig(req);
        verification = await verifyRegistrationResponse({
          response: body,
          expectedChallenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
        });
    } catch (error) {
      console.error(error);
      return res.status(400).json({ error: error.message });
    }

    const { verified, registrationInfo } = verification;
    
    if (verified && registrationInfo) {
      const { credentialID, credentialPublicKey, counter } = registrationInfo;
      const base64CredentialID = Buffer.from(credentialID).toString('base64');
      const base64PublicKey = Buffer.from(credentialPublicKey).toString('base64');

      await pool.execute(
        'INSERT INTO credenciales_biometricas (usuario_id, credential_id, public_key, counter) VALUES (?, ?, ?, ?)',
        [req.session.userId, base64CredentialID, base64PublicKey, counter]
      );
      
      req.session.currentChallenge = undefined;
      return res.json({ success: true, verified });
    }
    res.status(400).json({ error: 'Verificación fallida' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// 3. Iniciar Login Biométrico (Pide correo primero)
app.post('/api/webauthn/login/opciones', async (req, res) => {
  const { correo } = req.body;
  if (!correo) return res.status(400).json({ error: 'Correo es requerido para login biométrico' });

  try {
    const [users] = await pool.execute('SELECT id FROM usuarios WHERE correo = ?', [correo]);
    if (users.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    const user = users[0];

    const [creds] = await pool.execute('SELECT credential_id, transports FROM credenciales_biometricas WHERE usuario_id = ?', [user.id]);
    
    if (creds.length === 0) {
      return res.status(400).json({ error: 'No tienes biometría vinculada. Ingresa con contraseña y vincúlala en el dashboard.' });
    }

    const { rpID } = getWebAuthnConfig(req);
      const options = await generateAuthenticationOptions({
        rpID,
      allowCredentials: creds.map(cred => ({
        id: Buffer.from(cred.credential_id, 'base64'),
        type: 'public-key',
        transports: cred.transports ? cred.transports.split(',') : ['internal'],
      })),
      userVerification: 'preferred',
    });

    // Guardamos challenge y userId temporal en sesión
    req.session.currentChallenge = options.challenge;
    req.session.pendingAuthUserId = user.id;

    res.json(options);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error generando opciones de login', detail: error.message, stack: error.stack });
  }
});

// 4. Verificar Login Biométrico
app.post('/api/webauthn/login/verificar', async (req, res) => {
  try {
    const body = req.body;
    const expectedChallenge = req.session.currentChallenge;
    const pendingUserId = req.session.pendingAuthUserId;

    if (!expectedChallenge || !pendingUserId) {
      return res.status(400).json({ error: 'Falta challenge o usuario pendiente' });
    }

    // Traer todas las credenciales del usuario
    const [creds] = await pool.execute('SELECT * FROM credenciales_biometricas WHERE usuario_id = ?', [pendingUserId]);
      
    // Encontrar la credencial correcta comparando los buffers (para evitar error entre Base64 y Base64URL)
    const authenticator = creds.find(c => {
      const dbBuffer = Buffer.from(c.credential_id, 'base64');
      const bodyBuffer = Buffer.from(body.id, 'base64url');
      return dbBuffer.equals(bodyBuffer);
    });

    if (!authenticator) return res.status(400).json({ error: 'Credencial no encontrada' });

    let verification;
    try {
      const { rpID, origin } = getWebAuthnConfig(req);
      verification = await verifyAuthenticationResponse({
        response: body,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        authenticator: {
          credentialID: Buffer.from(authenticator.credential_id, 'base64'),
          credentialPublicKey: Buffer.from(authenticator.public_key, 'base64'),
          counter: authenticator.counter,
        },
      });
    } catch (error) {
      console.error(error);
      return res.status(400).json({ error: error.message });
    }

    const { verified, authenticationInfo } = verification;

    if (verified) {
      // Actualizar contador
      await pool.execute('UPDATE credenciales_biometricas SET counter = ? WHERE id = ?', [authenticationInfo.newCounter, authenticator.id]);
      
      // Iniciar sesión real
      const [users] = await pool.execute('SELECT * FROM usuarios WHERE id = ?', [pendingUserId]);
      const user = users[0];
      
      req.session.userId = user.id;
      req.session.userName = user.nombre;
      req.session.userEmail = user.correo;
      req.session.userPerfil = user.perfil;
      req.session.currentChallenge = undefined;
      req.session.pendingAuthUserId = undefined;

      // Registrar el ingreso (igual que el login normal)
      await pool.execute('INSERT INTO log_ingresos (usuario_id) VALUES (?)', [user.id]);
      
      // Bitácora
      await registrarBitacora(user.id, 'LOGIN', `El usuario ${user.nombre} inició sesión con biometría.`);

      return res.json({ success: true, message: 'Autenticación biométrica exitosa', user: { nombre: user.nombre, perfil: user.perfil }});
    }
    
    res.status(400).json({ error: 'No verificado' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

// =============================================
// API: REGISTRO
// =============================================
app.post('/api/registro', async (req, res) => {
  try {
    const { nombre, correo, password, perfil } = req.body;

    if (!nombre || !correo || !password) {
      return res.status(400).json({ error: 'Nombre, correo y contraseña son obligatorios' });
    }

    if (password.length < 6 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres, una mayúscula y un número' });
    }

    // Verificar que el correo no esté registrado
    const [existing] = await pool.execute(
      'SELECT id FROM usuarios WHERE correo = ?',
      [correo]
    );

    if (existing.length > 0) {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese correo' });
    }

    // Hashear contraseña
    const passwordHash = await bcrypt.hash(password, 10);

    // Insertar usuario
    const validPerfil = ['Cliente', 'Entrenadora'].includes(perfil) ? perfil : 'Cliente';
    await pool.execute(
      'INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES (?, ?, ?, ?, "Activo")',
      [nombre, correo, passwordHash, validPerfil]
    );

    console.log(`🆕 Nuevo usuario registrado: ${correo} (${validPerfil})`);
    
    // Obtener ID insertado
    const [lastInsert] = await pool.execute('SELECT LAST_INSERT_ID() as id');
    const newId = lastInsert[0].id;
    await registrarBitacora(newId, 'REGISTRO', `Nuevo usuario registrado en el sistema: ${nombre} (${validPerfil}).`);

    res.json({ success: true, message: 'Cuenta creada exitosamente' });

  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// =============================================
// API: LOGOUT
// =============================================
app.post('/api/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Error al cerrar sesión' });
    }
    res.json({ success: true, message: 'Sesión cerrada' });
  });
});

// =============================================
// API: SOLICITAR CÓDIGO DE RECUPERACIÓN
// =============================================
app.post('/api/recuperar', async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'El correo es obligatorio' });
    }

    // Buscar usuario
    const [rows] = await pool.execute(
      'SELECT * FROM usuarios WHERE correo = ?',
      [email]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'No existe una cuenta con ese correo' });
    }

    const user = rows[0];

    // Generar código de 6 dígitos
    const codigo = Math.floor(100000 + Math.random() * 900000).toString();

    // Invalidar códigos anteriores del mismo usuario
    await pool.execute(
      'UPDATE codigos_recuperacion SET usado = 1 WHERE usuario_id = ? AND usado = 0',
      [user.id]
    );

    // Guardar código en BD (expira en 15 minutos)
    await pool.execute(
      'INSERT INTO codigos_recuperacion (usuario_id, codigo, expira_en) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))',
      [user.id, codigo]
    );

    // Enviar correo real con Nodemailer
    const mailOptions = {
      from: `"GIRL FIT 💪" <${process.env.GMAIL_USER}>`,
      to: email,
      subject: '🔐 Código de Recuperación - GIRL FIT',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 30px; background: #fff; border-radius: 15px; border: 2px solid #f192b9;">
          <div style="text-align: center; margin-bottom: 20px;">
            <h1 style="color: #434547; margin: 0;">GIRL FIT</h1>
            <p style="color: #f192b9; font-size: 14px; margin: 5px 0 0 0;">Sistema de Gestión</p>
          </div>
          <hr style="border: 1px solid #ebe5d9;">
          <h2 style="color: #434547; text-align: center;">Recuperación de Contraseña</h2>
          <p style="color: #666; text-align: center;">Hola <strong>${user.nombre}</strong>, recibimos una solicitud para restablecer tu contraseña.</p>
          <div style="background: #f192b9; color: #434547; text-align: center; padding: 20px; border-radius: 10px; margin: 20px 0;">
            <p style="margin: 0; font-size: 14px; font-weight: bold;">Tu código de verificación es:</p>
            <h1 style="margin: 10px 0 0 0; font-size: 42px; letter-spacing: 8px;">${codigo}</h1>
          </div>
          <p style="color: #999; font-size: 12px; text-align: center;">Este código expira en <strong>15 minutos</strong>.<br>Si no solicitaste este cambio, ignora este correo.</p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    console.log(`📧 Código de recuperación enviado a: ${email}`);

    res.json({
      success: true,
      message: 'Se ha enviado un código de verificación a tu correo'
    });

  } catch (error) {
    console.error('Error al enviar código:', error);
    if (error.code === 'EAUTH') {
      return res.status(500).json({
        error: 'Error de autenticación del correo. Verifica GMAIL_USER y GMAIL_APP_PASSWORD en el archivo .env'
      });
    }
    res.status(500).json({ error: 'Error al enviar el correo. Intenta de nuevo.' });
  }
});

// =============================================
// API: VERIFICAR CÓDIGO
// =============================================
app.post('/api/verificar-codigo', async (req, res) => {
  try {
    const { email, codigo } = req.body;

    if (!email || !codigo) {
      return res.status(400).json({ error: 'Correo y código son obligatorios' });
    }

    // Buscar código válido (no usado y no expirado)
    const [rows] = await pool.execute(
      `SELECT cr.*, u.correo FROM codigos_recuperacion cr
       JOIN usuarios u ON cr.usuario_id = u.id
       WHERE u.correo = ? AND cr.codigo = ? AND cr.usado = 0 AND cr.expira_en > NOW()
       ORDER BY cr.creado_en DESC LIMIT 1`,
      [email, codigo]
    );

    if (rows.length === 0) {
      return res.status(400).json({ error: 'Código inválido o expirado. Solicita uno nuevo.' });
    }

    res.json({ success: true, message: 'Código verificado correctamente' });

  } catch (error) {
    console.error('Error al verificar código:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// =============================================
// API: RESTABLECER CONTRASEÑA
// =============================================
app.post('/api/reset-password', async (req, res) => {
  try {
    const { email, codigo, newPassword } = req.body;

    if (!email || !codigo || !newPassword) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
    }

    // Verificar código una vez más
    const [rows] = await pool.execute(
      `SELECT cr.*, u.id as uid FROM codigos_recuperacion cr
       JOIN usuarios u ON cr.usuario_id = u.id
       WHERE u.correo = ? AND cr.codigo = ? AND cr.usado = 0 AND cr.expira_en > NOW()
       ORDER BY cr.creado_en DESC LIMIT 1`,
      [email, codigo]
    );

    if (rows.length === 0) {
      return res.status(400).json({ error: 'Código inválido o expirado' });
    }

    // Hashear nueva contraseña
    const newHash = await bcrypt.hash(newPassword, 10);

    // Actualizar contraseña
    await pool.execute(
      'UPDATE usuarios SET password_hash = ? WHERE id = ?',
      [newHash, rows[0].uid]
    );

    // Marcar código como usado
    await pool.execute(
      'UPDATE codigos_recuperacion SET usado = 1 WHERE id = ?',
      [rows[0].id]
    );

    console.log(`✅ Contraseña actualizada para: ${email}`);
    
    // Bitácora
    await registrarBitacora(rows[0].uid, 'RECUPERACION', 'El usuario restableció su contraseña.');

    res.json({ success: true, message: 'Contraseña actualizada exitosamente' });

  } catch (error) {
    console.error('Error al restablecer contraseña:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// =============================================
// API: BITÁCORA (ACTIVIDAD RECIENTE)
// =============================================
app.get('/api/bitacora/reciente', async (req, res) => {
  // bypassed
  
  try {
    const [actividades] = await pool.execute(`
      SELECT b.id, b.accion, b.descripcion, b.fecha, u.nombre as usuario
      FROM bitacora b
      LEFT JOIN usuarios u ON b.usuario_id = u.id
      ORDER BY b.fecha DESC
      LIMIT 5
    `);
    res.json(actividades);
  } catch (error) {
    console.error('Error obteniendo bitácora:', error);
    res.status(500).json({ error: 'Error interno' });
  }
});

// =============================================
// API: MÓDULO DE USUARIOS (CRUD)
// =============================================

// 1. Obtener todos los usuarios
app.get('/api/usuarios', async (req, res) => {
  // bypassed
  try {
    const [usuarios] = await pool.execute(
      'SELECT id, nombre, correo, perfil, estado, fecha_registro FROM usuarios WHERE estado != \'Eliminado\' ORDER BY id DESC'
    );
    res.json(usuarios);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo usuarios' });
  }
});

// 2. Crear usuario (Admin)
app.post('/api/usuarios', async (req, res) => {
  // bypassed
  try {
    const { nombre, correo, password, perfil, estado } = req.body;
    
    // Verificar si existe
    const [existing] = await pool.execute('SELECT id FROM usuarios WHERE correo = ?', [correo]);
    if (existing.length > 0) return res.status(400).json({ error: 'El correo ya está en uso' });

    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
      'INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES (?, ?, ?, ?, ?)',
      [nombre, correo, hash, perfil, estado]
    );

    await registrarBitacora(req.session.userId, 'CREACION', `Creó al usuario: ${nombre}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando usuario' });
  }
});

// 3. Actualizar usuario
app.put('/api/usuarios/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    const { nombre, correo, perfil, estado, password } = req.body;
    const nombreRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/;
    if (!nombreRegex.test(nombre)) {
      return res.status(400).json({ error: 'El nombre solo puede contener letras y espacios' });
    }


    // Obtener datos antiguos para la bitácora
    const [oldRows] = await pool.execute('SELECT * FROM usuarios WHERE id=?', [id]);
    const old = oldRows[0];
    let cambios = [];
    if (old && old.nombre != nombre) cambios.push(`Nombre: ${old.nombre} ➔ ${nombre}`);
    if (old && old.correo != correo) cambios.push(`Correo: ${old.correo} ➔ ${correo}`);
    if (old && old.perfil != perfil) cambios.push(`Perfil: ${old.perfil} ➔ ${perfil}`);
    if (old && old.estado != estado) cambios.push(`Estado: ${old.estado} ➔ ${estado}`);

    if (password && password.trim() !== '') {
      const hash = await bcrypt.hash(password, 10);
      await pool.execute(
        'UPDATE usuarios SET nombre=?, correo=?, perfil=?, estado=?, password_hash=? WHERE id=?',
        [nombre, correo, perfil, estado, hash, id]
      );
      cambios.push(`Contraseña actualizada`);
    } else {
      await pool.execute(
        'UPDATE usuarios SET nombre=?, correo=?, perfil=?, estado=? WHERE id=?',
        [nombre, correo, perfil, estado, id]
      );
    }

    let detalle = cambios.length > 0 ? ` (${cambios.join(', ')})` : '';
    await registrarBitacora(req.session.userId, 'MODIFICACION', `Actualizó el usuario ${nombre}${detalle}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando usuario' });
  }
});

// 4. Eliminar (Desactivar/Borrar) usuario
app.delete('/api/usuarios/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    
    // Podríamos hacer un UPDATE estado='Inactivo' o un DELETE real.
    // Haremos un DELETE real aprovechando ON DELETE SET NULL de la BD.
    await pool.execute('UPDATE usuarios SET estado=\'Eliminado\' WHERE id=?', [id]);
    
    const [delU] = await pool.execute('SELECT nombre FROM usuarios WHERE id=?',[id]);
const nomDel = delU[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó permanentemente al usuario: ${nomDel}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando usuario. Puede que tenga registros atados.' });
  }
});

// =============================================
// API: MÓDULO DE PERFILES (CRUD)
// =============================================

// 1. Obtener todos los perfiles
app.get('/api/perfiles', async (req, res) => {
  // bypassed
  try {
    const [perfiles] = await pool.execute(`
      SELECT p.id, p.nombre, p.permisos, p.estado, p.modulos, COUNT(u.id) as usuarios_asignados 
      FROM perfiles p LEFT JOIN usuarios u ON p.nombre = u.perfil WHERE p.estado != 'Eliminado' GROUP BY p.id ORDER BY p.id ASC
    `);
    res.json(perfiles);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo perfiles' });
  }
});

// 2. Crear perfil
app.post('/api/perfiles', async (req, res) => {
  // bypassed
  try {
    const { nombre, permisos, estado, modulos } = req.body;
    
    const [existing] = await pool.execute('SELECT id FROM perfiles WHERE nombre = ?', [nombre]);
    if (existing.length > 0) return res.status(400).json({ error: 'El nombre de perfil ya existe' });

    await pool.execute('INSERT INTO perfiles (nombre, permisos, estado, modulos) VALUES (?, ?, ?, ?)', [nombre, permisos, estado, modulos || null]);

    await registrarBitacora(req.session.userId, 'CREACION', `Creó el perfil: ${nombre}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando perfil' });
  }
});

// 3. Actualizar perfil
app.put('/api/perfiles/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    const { nombre, permisos, estado, modulos } = req.body;

    // Obtener datos antiguos
    const [oldRows] = await pool.execute('SELECT * FROM perfiles WHERE id = ?', [id]);
    if (oldRows.length === 0) return res.status(404).json({ error: 'Perfil no encontrado' });
    const old = oldRows[0];
    const oldNombre = old.nombre;

    let cambios = [];
    if (old.nombre != nombre) cambios.push(`Nombre: ${old.nombre} ➔ ${nombre}`);
    if (old.permisos != permisos) cambios.push(`Permisos: ${old.permisos} ➔ ${permisos}`);
    if (old.estado != estado) cambios.push(`Estado: ${old.estado} ➔ ${estado}`);

    await pool.execute(
      'UPDATE perfiles SET nombre=?, permisos=?, estado=?, modulos=? WHERE id=?',
        [nombre, permisos, estado, modulos || null, id]
    );

    // Si el nombre cambió, actualizar los usuarios que tenían el rol anterior
    if (oldNombre !== nombre) {
      await pool.execute('UPDATE usuarios SET perfil = ? WHERE perfil = ?', [nombre, oldNombre]);
    }

    let detalle = cambios.length > 0 ? ` (${cambios.join(', ')})` : '';
    await registrarBitacora(req.session.userId, 'MODIFICACION', `Actualizó el perfil ${nombre}${detalle}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando perfil' });
  }
});

// 4. Eliminar perfil
app.delete('/api/perfiles/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    
    const [profile] = await pool.execute('SELECT nombre FROM perfiles WHERE id = ?', [id]);
    if (profile.length === 0) return res.status(404).json({ error: 'Perfil no encontrado' });
    
    await pool.execute('UPDATE perfiles SET estado=\'Eliminado\' WHERE id=?', [id]);
    
    await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó el perfil: ${profile[0].nombre}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando perfil' });
  }
});
// =============================================
// API: MÓDULO DE PRODUCTOS (CRUD)
// =============================================

// 1. Obtener productos
app.get('/api/productos', async (req, res) => {
  // bypassed
  try {
    const [productos] = await pool.execute("SELECT * FROM productos WHERE estado != 'Eliminado' ORDER BY id DESC");
    
    for (let p of productos) {
      const [imgs] = await pool.execute('SELECT imagen_b64 FROM producto_imagenes WHERE producto_id = ? ORDER BY es_principal DESC, id ASC', [p.id]);
      p.imagenes = imgs.map(img => img.imagen_b64);
      p.imagen = p.imagenes[0] || null; 
    }
    
    res.json(productos);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error obteniendo productos' });
  }
});
// 2. Crear producto
app.post('/api/productos', async (req, res) => {
  // bypassed
  try {
    const { nombre, categoria, presentacion, precio, precio_oferta, stock, estado, imagenes } = req.body;
    const [result] = await pool.execute(
      'INSERT INTO productos (nombre, presentacion, precio_oferta, categoria, precio, stock, estado) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [nombre, presentacion, precio_oferta || null, categoria, precio, stock, estado]
    );
    const prodId = result.insertId;
    
    if (imagenes && imagenes.length > 0) {
      for (let i = 0; i < imagenes.length; i++) {
        await pool.execute(
          'INSERT INTO producto_imagenes (producto_id, imagen_b64, es_principal) VALUES (?, ?, ?)',
          [prodId, imagenes[i], i === 0 ? 1 : 0]
        );
      }
    }
    
    const [nomU] = await pool.execute('SELECT nombre FROM usuarios WHERE id=?',[req.session.userId]);
    const uNombre = nomU[0]?.nombre || 'desconocido';
    await pool.execute('INSERT INTO bitacora (usuario_id, accion, descripcion) VALUES (?, ?, ?)', [req.session.userId, 'CREACION', 'Creó el producto: ' + nombre]);
    
    res.json({ success: true, id: prodId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error creando producto' });
  }
});

// 3. Actualizar producto
app.put('/api/productos/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    const { nombre, categoria, presentacion, precio, precio_oferta, stock, estado, imagenes } = req.body;
    
    await pool.execute(
      'UPDATE productos SET nombre=?, presentacion=?, precio_oferta=?, categoria=?, precio=?, stock=?, estado=? WHERE id=?',
      [nombre, presentacion, precio_oferta || null, categoria, precio, stock, estado, id]
    );
    
    if (imagenes) {
      await pool.execute('DELETE FROM producto_imagenes WHERE producto_id = ?', [id]);
      if (imagenes.length > 0) {
        for (let i = 0; i < imagenes.length; i++) {
          await pool.execute(
            'INSERT INTO producto_imagenes (producto_id, imagen_b64, es_principal) VALUES (?, ?, ?)',
            [id, imagenes[i], i === 0 ? 1 : 0]
          );
        }
      }
    }
    
    await pool.execute('INSERT INTO bitacora (usuario_id, accion, descripcion) VALUES (?, ?, ?)', [req.session.userId, 'MODIFICACION', 'Actualizó el producto ' + nombre]);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error actualizando producto' });
  }
});

// 4. Eliminar producto
app.delete('/api/productos/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    await pool.execute('UPDATE productos SET estado=\'Eliminado\' WHERE id=?', [id]);
    const [pDel] = await pool.execute('SELECT nombre FROM productos WHERE id=?',[id]);
const pNombre = pDel[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó el producto: ${pNombre}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando producto' });
  }
});

// =============================================
// API: MÓDULO DE RUTINAS (CRUD)
// =============================================

// 1. Obtener rutinas
app.get('/api/rutinas', async (req, res) => {
  // bypassed
  try {
    const [rutinas] = await pool.execute('SELECT * FROM rutinas WHERE estado != \'Eliminada\' ORDER BY id DESC');
    res.json(rutinas);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo rutinas' });
  }
});

// 2. Crear rutina
app.post('/api/rutinas', async (req, res) => {
  // bypassed
  try {
    const { nombre, dias_semana, grupos_musculares, ejercicios, estado } = req.body;
    await pool.execute(
      'INSERT INTO rutinas (nombre, dias_semana, grupos_musculares, ejercicios, estado) VALUES (?, ?, ?, ?, ?)',
      [nombre, dias_semana, grupos_musculares, ejercicios, estado]
    );
    await registrarBitacora(req.session.userId, 'CREACION', `Creó la rutina: ${nombre}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando rutina' });
  }
});

// 3. Actualizar rutina
app.put('/api/rutinas/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    const { nombre, dias_semana, grupos_musculares, ejercicios, estado } = req.body;
    // Obtener datos antiguos
    const [oldRows] = await pool.execute('SELECT * FROM rutinas WHERE id = ?', [id]);
    const old = oldRows[0];
    let cambios = [];
    if (old && old.nombre != nombre) cambios.push(`Nombre: ${old.nombre} ➔ ${nombre}`);
    if (old && old.dias_semana != dias_semana) cambios.push(`Días: ${old.dias_semana} ➔ ${dias_semana}`);
    if (old && old.grupos_musculares != grupos_musculares) cambios.push(`Músculos: ${old.grupos_musculares} ➔ ${grupos_musculares}`);
    if (old && old.estado != estado) cambios.push(`Estado: ${old.estado} ➔ ${estado}`);

    await pool.execute(
      'UPDATE rutinas SET nombre=?, dias_semana=?, grupos_musculares=?, ejercicios=?, estado=? WHERE id=?',
      [nombre, dias_semana, grupos_musculares, ejercicios, estado, id]
    );

    let detalle = cambios.length > 0 ? ` (${cambios.join(', ')})` : '';
    await registrarBitacora(req.session.userId, 'MODIFICACION', `Actualizó la rutina ${nombre}${detalle}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando rutina' });
  }
});

// 4. Eliminar rutina
app.delete('/api/rutinas/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    await pool.execute('UPDATE rutinas SET estado=\'Eliminada\' WHERE id=?', [id]);
    await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó la rutina ID: ${id}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando rutina' });
  }
});


// =============================================
// API: MÓDULO DE MEMBRESÍAS (CRUD)
// =============================================

app.get('/api/membresias', async (req, res) => {
  // bypassed
  try {
    let query = `
      SELECT m.*, u.nombre as usuario_nombre, u.correo as usuario_correo
      FROM membresias m
      JOIN usuarios u ON m.usuario_id = u.id
    `;
    let params = [];
    if ((req.session.userPerfil === 'Usuario' || req.session.userPerfil === 'Cliente')) {
      query += ' WHERE m.usuario_id = ?';
      params.push(req.session.userId);
    }
    query += ' ORDER BY m.id DESC';
    
    const [membresias] = await pool.execute(query, params);
    res.json(membresias);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo membresías' });
  }
});

app.post('/api/membresias', requireRole('Admin', 'Recepcionista', 'Cliente', 'Usuario'), async (req, res) => {
  try {
    const { usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones } = req.body;
    await pool.execute(
      'INSERT INTO membresias (usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones || null]
    );
    const [nomU] = await pool.execute('SELECT nombre FROM usuarios WHERE id=?',[usuario_id]);
const uNombre = nomU[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'CREACION', `Asignó plan ${tipo} al usuario: ${uNombre}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando membresía' });
  }
});

app.put('/api/membresias/:id', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { id } = req.params;
    const { tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones } = req.body;
    await pool.execute(
      'UPDATE membresias SET tipo=?, precio=?, fecha_inicio=?, fecha_vencimiento=?, estado=?, observaciones=? WHERE id=?',
      [tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones || null, id]
    );
    const [uMemM] = await pool.execute('SELECT u.nombre FROM membresias m JOIN usuarios u ON m.usuario_id = u.id WHERE m.id=?', [id]);
const uNombreMemM = uMemM[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'MODIFICACION', `Actualizó la membresía de ${uNombreMemM}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando membresía' });
  }
});

app.delete('/api/membresias/:id', requireRole('Admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.execute('DELETE FROM membresias WHERE id=?', [id]);
    const [uMem] = await pool.execute('SELECT u.nombre FROM membresias m JOIN usuarios u ON m.usuario_id = u.id WHERE m.id=?', [id]);
const uNombreMem = uMem[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó la membresía de ${uNombreMem}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando membresía' });
  }
});


app.get('/api/mis-compras', async (req, res) => {
  try {
    if (!req.session || !req.session.userId) return res.status(401).json({ error: 'No autorizado' });
    const [compras] = await pool.execute(
      "SELECT * FROM pagos WHERE usuario_id = ? AND concepto LIKE 'Compra Tienda:%' ORDER BY id DESC",
      [req.session.userId]
    );
    res.json(compras);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo historial' });
  }
});

// =============================================
// API: MÓDULO DE PAGOS (CRUD)
// =============================================


app.get('/api/pagos', async (req, res) => {
  // bypassed
  try {
    const [pagos] = await pool.execute(`
      SELECT p.*, u.nombre as usuario_nombre
      FROM pagos p
      JOIN usuarios u ON p.usuario_id = u.id
      ORDER BY p.id DESC
    `);
    res.json(pagos);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo pagos' });
  }
});

app.post('/api/pagos', requireRole('Admin', 'Recepcionista', 'Cliente', 'Usuario'), async (req, res) => {
  try {
    const { usuario_id, membresia_id, concepto, monto, metodo_pago, estado, comprobante } = req.body;
    await pool.execute(
      'INSERT INTO pagos (usuario_id, membresia_id, concepto, monto, metodo_pago, estado, comprobante) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [usuario_id, membresia_id || null, concepto, monto, metodo_pago, estado, comprobante || null]
    );
    await registrarBitacora(req.session.userId, 'CREACION', `Registró pago de S/. ${monto} - ${concepto}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando pago' });
  }
});

app.put('/api/pagos/:id', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { id } = req.params;
    const { concepto, monto, metodo_pago, estado, comprobante } = req.body;
    await pool.execute(
      'UPDATE pagos SET concepto=?, monto=?, metodo_pago=?, estado=?, comprobante=? WHERE id=?',
      [concepto, monto, metodo_pago, estado, comprobante || null, id]
    );
    await registrarBitacora(req.session.userId, 'MODIFICACION', `Actualizó pago ID: ${id}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando pago' });
  }
});

app.delete('/api/pagos/:id', requireRole('Admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.execute('DELETE FROM pagos WHERE id=?', [id]);
    await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó pago ID: ${id}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando pago' });
  }
});


// =============================================
// API: MÓDULO DE MEMBRESÍAS (CRUD)
// =============================================

app.get('/api/membresias', async (req, res) => {
  // bypassed
  try {
    const [membresias] = await pool.execute(`
      SELECT m.*, u.nombre as usuario_nombre, u.correo as usuario_correo
      FROM membresias m
      JOIN usuarios u ON m.usuario_id = u.id
      ORDER BY m.id DESC
    `);
    res.json(membresias);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo membresías' });
  }
});

app.post('/api/membresias', requireRole('Admin', 'Recepcionista', 'Cliente', 'Usuario'), async (req, res) => {
  try {
    const { usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones } = req.body;
    await pool.execute(
      'INSERT INTO membresias (usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones || null]
    );
    const [nomU] = await pool.execute('SELECT nombre FROM usuarios WHERE id=?',[usuario_id]);
const uNombre = nomU[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'CREACION', `Asignó plan ${tipo} al usuario: ${uNombre}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando membresía' });
  }
});

app.put('/api/membresias/:id', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { id } = req.params;
    const { tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones } = req.body;
    await pool.execute(
      'UPDATE membresias SET tipo=?, precio=?, fecha_inicio=?, fecha_vencimiento=?, estado=?, observaciones=? WHERE id=?',
      [tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones || null, id]
    );
    const [uMemM] = await pool.execute('SELECT u.nombre FROM membresias m JOIN usuarios u ON m.usuario_id = u.id WHERE m.id=?', [id]);
const uNombreMemM = uMemM[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'MODIFICACION', `Actualizó la membresía de ${uNombreMemM}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando membresía' });
  }
});

app.delete('/api/membresias/:id', requireRole('Admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.execute('DELETE FROM membresias WHERE id=?', [id]);
    const [uMem] = await pool.execute('SELECT u.nombre FROM membresias m JOIN usuarios u ON m.usuario_id = u.id WHERE m.id=?', [id]);
const uNombreMem = uMem[0]?.nombre || 'desconocido';
await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó la membresía de ${uNombreMem}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando membresía' });
  }
});

// =============================================
// API: MÓDULO DE PAGOS (CRUD)
// =============================================

app.get('/api/pagos', async (req, res) => {
  // bypassed
  try {
    const [pagos] = await pool.execute(`
      SELECT p.*, u.nombre as usuario_nombre
      FROM pagos p
      JOIN usuarios u ON p.usuario_id = u.id
      ORDER BY p.id DESC
    `);
    res.json(pagos);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo pagos' });
  }
});

app.post('/api/pagos', requireRole('Admin', 'Recepcionista', 'Cliente', 'Usuario'), async (req, res) => {
  try {
    const { usuario_id, membresia_id, concepto, monto, metodo_pago, estado, comprobante } = req.body;
    await pool.execute(
      'INSERT INTO pagos (usuario_id, membresia_id, concepto, monto, metodo_pago, estado, comprobante) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [usuario_id, membresia_id || null, concepto, monto, metodo_pago, estado, comprobante || null]
    );
    await registrarBitacora(req.session.userId, 'CREACION', `Registró pago de S/. ${monto} - ${concepto}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando pago' });
  }
});

app.put('/api/pagos/:id', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { id } = req.params;
    const { concepto, monto, metodo_pago, estado, comprobante } = req.body;
    await pool.execute(
      'UPDATE pagos SET concepto=?, monto=?, metodo_pago=?, estado=?, comprobante=? WHERE id=?',
      [concepto, monto, metodo_pago, estado, comprobante || null, id]
    );
    await registrarBitacora(req.session.userId, 'MODIFICACION', `Actualizó pago ID: ${id}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando pago' });
  }
});

app.delete('/api/pagos/:id', requireRole('Admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.execute('DELETE FROM pagos WHERE id=?', [id]);
    await registrarBitacora(req.session.userId, 'ELIMINACION', `Eliminó pago ID: ${id}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando pago' });
  }
});

// =============================================
// API: ESTADÍSTICAS DEL DASHBOARD
// =============================================
app.get('/api/dashboard-stats', async (req, res) => {
  try {
    // 1. Usuarios activos
    const [activeUsers] = await pool.execute(
      'SELECT COUNT(*) as total FROM usuarios WHERE estado = "Activo"'
    );

    // 2. Ingresos de hoy (VENTAS/DINERO)
    const [todaySales] = await pool.execute(
      'SELECT COALESCE(SUM(monto), 0) as total FROM pagos WHERE DATE(fecha_pago) = CURDATE() AND estado = "Pagado"'
    );

    // 3. Total de perfiles (usuarios registrados)
    const [totalProfiles] = await pool.execute(
      'SELECT COUNT(*) as total FROM usuarios WHERE estado != \'Eliminado\''
    );

    // 4. Distribución por perfil (para gráfico de dona)
    const [profileDist] = await pool.execute(
      'SELECT perfil, COUNT(*) as total FROM usuarios GROUP BY perfil'
    );

    // 5. Ingresos por día de la semana (DINERO, últimos 7 días)
    const [weeklySales] = await pool.execute(
      `SELECT
         DATE(fecha_pago) as fecha,
         DAYNAME(fecha_pago) as dia,
         COALESCE(SUM(monto), 0) as total
       FROM pagos
       WHERE fecha_pago >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND estado = "Pagado"
       GROUP BY DATE(fecha_pago), DAYNAME(fecha_pago)
       ORDER BY DATE(fecha_pago) ASC`
    );

    // Mapear días al español
    const daysMap = {
      'Monday': 'Lunes', 'Tuesday': 'Martes', 'Wednesday': 'Miércoles',
      'Thursday': 'Jueves', 'Friday': 'Viernes', 'Saturday': 'Sábado', 'Sunday': 'Domingo'
    };

    const weeklyData = weeklySales.map(row => ({
      dia: daysMap[row.dia] || row.dia,
      total: parseFloat(row.total)
    }));

    // 6. Productos con bajo stock (<= 5)
    const [lowStock] = await pool.execute(
      'SELECT COUNT(*) as total FROM productos WHERE stock <= 5 AND estado = "Activo"'
    );

    // 7. Membresías activas
    const [memActivas] = await pool.execute(
      'SELECT COUNT(*) as total FROM membresias WHERE estado = "Activa"'
    );

    // 8. Ingresos totales del mes (pagos)
    const [ingMes] = await pool.execute(
      'SELECT COALESCE(SUM(monto), 0) as total FROM pagos WHERE MONTH(fecha_pago) = MONTH(CURDATE()) AND YEAR(fecha_pago) = YEAR(CURDATE()) AND estado = "Pagado"'
    );

    // Sesión del usuario actual
    const userName = req.session ? req.session.userName : 'Usuario';

    res.json({
      success: true,
      stats: {
        usuariosActivos: activeUsers[0].total,
        ingresosHoy: todaySales[0].total,
        perfilesCreados: totalProfiles[0].total,
        productosBajos: lowStock[0].total,
        membresiasActivas: memActivas[0].total,
        ingresosMes: ingMes[0].total,
        distribucionPerfiles: profileDist.map(r => ({ perfil: r.perfil, total: r.total })),
        ingresosSemana: weeklyData
      },
      userName
    });

  } catch (error) {
    console.error('Error al obtener estadísticas:', error);
    res.status(500).json({ error: 'Error al cargar estadísticas' });
  }
});

// =============================================
// API: SESIÓN ACTUAL
// =============================================
app.get('/api/session', (req, res) => {
  if (req.session && req.session.userId) {
    res.json({
      loggedIn: true,
      user: {
        id: req.session.userId,
        nombre: req.session.userName,
        correo: req.session.userEmail,
        perfil: req.session.userPerfil
      }
    });
  } else {
    res.json({ loggedIn: false });
  }
});

// =============================================

// =============================================
// API: CONFIGURACION WEB Y LOGOS
// =============================================
const configWebPath = path.join(__dirname, 'src/config/config_web.json');
const logosDir = path.join(__dirname, '../frontend/img/logos');
if (!fs.existsSync(logosDir)) fs.mkdirSync(logosDir, { recursive: true });

app.get('/api/config_web', (req, res) => {
  if (fs.existsSync(configWebPath)) {
    res.json(JSON.parse(fs.readFileSync(configWebPath, 'utf8')));
  } else {
    res.json({});
  }
});

app.post('/api/config_web', (req, res) => {
    try {
      const { 
        whatsapp, instagram, tiktok, facebook,
        gym_name, gym_ruc, gym_phone, gym_address, gym_footer
      } = req.body;
      
      let config = {};
      if (fs.existsSync(configWebPath)) {
        config = JSON.parse(fs.readFileSync(configWebPath, 'utf8'));
      }
      
      // Redes sociales
      if(whatsapp !== undefined) config.whatsapp = whatsapp;
      if(instagram !== undefined) config.instagram = instagram;
      if(tiktok !== undefined) config.tiktok = tiktok;
      if(facebook !== undefined) config.facebook = facebook;
      
      // Datos del Gimnasio
      if(gym_name !== undefined) config.gym_name = gym_name;
      if(gym_ruc !== undefined) config.gym_ruc = gym_ruc;
      if(gym_phone !== undefined) config.gym_phone = gym_phone;
      if(gym_address !== undefined) config.gym_address = gym_address;
      if(gym_footer !== undefined) config.gym_footer = gym_footer;
      
      fs.writeFileSync(configWebPath, JSON.stringify(config, null, 2));
      res.json({ success: true, config });
    } catch (error) {
      console.error("Error guardando config web", error);
      res.status(500).json({ error: 'Error guardando config web' });
    }
  });

app.get('/api/logos', (req, res) => {
  try {
    const files = fs.readdirSync(logosDir).filter(f => f.match(/.(png|jpe?g|gif)$/i));
    res.json(files);
  } catch (err) {
    res.status(500).json({ error: 'Error leyendo logos' });
  }
});

app.post('/api/logos/upload', (req, res) => {
  try {
    const { base64 } = req.body;
    if (!base64) return res.status(400).json({ error: 'No image provided' });
    
    const matches = base64.match(/^data:([A-Za-z-+/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) return res.status(400).json({ error: 'Formato invalido' });
    
    let ext = 'png';
    if (matches[1].includes('jpeg') || matches[1].includes('jpg')) ext = 'jpg';
    
    const buffer = Buffer.from(matches[2], 'base64');
    const filename = 'logo_' + Date.now() + '.' + ext;
    fs.writeFileSync(path.join(logosDir, filename), buffer);
    
    res.json({ success: true, filename });
  } catch (err) {
    res.status(500).json({ error: 'Error subiendo logo' });
  }
});


app.delete('/api/logos/:filename', (req, res) => {
  try {
    const { filename } = req.params;
    const sourcePath = path.join(logosDir, filename);
    if (!fs.existsSync(sourcePath)) return res.status(404).json({ error: 'Logo no existe' });
    
    fs.unlinkSync(sourcePath);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Error eliminando logo' });
  }
});

app.post('/api/logos/set_active', (req, res) => {
  try {
    const { filename } = req.body;
    const sourcePath = path.join(logosDir, filename);
    if (!fs.existsSync(sourcePath)) return res.status(404).json({ error: 'Logo no existe' });
    
    // Sobrescribir logos activos
    fs.copyFileSync(sourcePath, path.join(__dirname, '../frontend/img/logo.png'));
    if (fs.existsSync(path.join(__dirname, '../paginaweb/assets'))) {
      fs.copyFileSync(sourcePath, path.join(__dirname, '../paginaweb/assets/logo.png'));
    }
    
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Error activando logo' });
  }
});


// INICIAR SERVIDOR
// =============================================
async function startServer() {
  const dbConnected = await testConnection();

  if (!dbConnected) {
    console.error('\n⚠️  No se pudo conectar a MySQL.');
    console.error('   1. Abre XAMPP y enciende MySQL');
    console.error('   2. Ejecuta database.sql en phpMyAdmin');
    console.error('   3. Vuelve a ejecutar: node server.js\n');
    process.exit(1);
  }

  
// =============================================
// API: CATALOGO DE MEMBRESÍAS
// =============================================
app.get('/api/catalogo', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM catalogo_membresias ORDER BY precio ASC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo catálogo' });
  }
});

app.put('/api/catalogo/:id', async (req, res) => {
  // bypassed
  try {
    const { id } = req.params;
    const { nombre, precio, duracion_dias, beneficios, estado } = req.body;
    await pool.execute(
      'UPDATE catalogo_membresias SET nombre=?, precio=?, duracion_dias=?, beneficios=?, estado=? WHERE id=?',
      [nombre, precio, duracion_dias, beneficios, estado, id]
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando plan' });
  }
});

app.post('/api/catalogo', async (req, res) => {
  // bypassed
  try {
    const { nombre, precio, duracion_dias, beneficios, estado } = req.body;
    await pool.execute(
      'INSERT INTO catalogo_membresias (nombre, precio, duracion_dias, beneficios, estado) VALUES (?, ?, ?, ?, ?)',
      [nombre, precio, duracion_dias, beneficios, estado || 'Activo']
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando plan' });
  }
});

app.listen(PORT, () => {
    console.log('');
    console.log('[ GIRLFIT ] Servidor encendido correctamente!');
    console.log(`[ SERVER  ] http://localhost:${PORT}`);
    console.log('[ CORREO  ] ' + (process.env.GMAIL_USER || 'NO CONFIGURADO - edita backend/.env'));
    console.log('');
  });
}

startServer();