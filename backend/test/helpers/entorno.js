// =============================================
// Ayudante común de las pruebas: levanta la app contra girlfit_test y ofrece atajos HTTP.
// =============================================
const path = require('path');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '../../.env') });
const { CREDENCIALES, BD_PRUEBA } = require('../preparar-bd-prueba');

// Antes de cargar la app: BD de prueba y sin correos reales
process.env.DB_NAME = BD_PRUEBA;
process.env.GMAIL_USER = '';
process.env.PASARELA = 'simulador'; // las pruebas nunca llaman a una pasarela real
process.env.WEB_LIMITE_PAGOS = '1000'; // todas las pruebas salen de la misma IP
process.env.WEB_LIMITE_FALLOS = '1000';
process.env.WEB_LIMITE_RECLAMOS = '1000';
process.env.WEB_LIMITE_POSTULACIONES = '1000';
process.env.WEB_LIMITE_DIRECCIONES = '1000';
process.env.NOMINATIM_URL = process.env.NOMINATIM_URL || 'http://127.0.0.1:9'; // las pruebas nunca consultan el OpenStreetMap real
process.env.PHOTON_URL = process.env.PHOTON_URL || 'http://127.0.0.1:9'; // ni el Photon real (sugerencias de dirección)
process.env.WEB_MAX_CONTRAENTREGA = '1000'; // el tope de pedidos por pagar al recibir tiene su propia prueba
process.env.WEB_LIMITE_CORREOS_HORA = '100000'; // topes de códigos por correo: tienen su propia prueba
process.env.WEB_LIMITE_CORREOS_IP = '100000';
// Las pruebas nunca consultan RENIEC de verdad (consultaDni.test.js y privacidadWeb.test.js simulan al proveedor)
for (const k of ['FACTILIZA_TOKEN', 'APISPERU_TOKEN', 'DECOLECTA_TOKEN']) process.env[k] = '';
process.env.CORREO_SIMULADO = '1'; // los correos no salen: quedan en emailService.enviados
process.env.PUSH_SIMULADO = '1'; // las notificaciones de la app no salen: quedan en pushService.enviados
process.env.MP_WEBHOOK_SECRET = ''; // la clave del .env local no aplica: cada prueba de la firma pone la suya
process.env.VERIFICACION_CODIGO_FIJO = '123456';
process.env.LOG_DIR = require('os').tmpdir() + '/girlfit-pruebas-logs'; // los errores de las pruebas no ensucian logs/
process.env.URL_FIJA = 'false'; // las pruebas abren cada pantalla directo; la URL fija tiene su propia prueba
// Configuración de la web y videos del inicio en una carpeta temporal (nunca los archivos reales)
const temporalWeb = require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'girlfit-web-'));
process.env.CONFIG_WEB_FILE = path.join(temporalWeb, 'config_web.json');
process.env.VIDEOS_INICIO_DIR = path.join(temporalWeb, 'videos');
process.env.LOGOS_IMG_DIR = path.join(temporalWeb, 'img'); // los logos de prueba no reemplazan los reales
process.env.FOTOS_PROGRESO_DIR = path.join(temporalWeb, 'fotos-progreso'); // fotos de progreso de prueba
process.env.COMPROBANTES_YAPE_DIR = path.join(temporalWeb, 'comprobantes-yape'); // capturas de Yape de prueba

async function iniciar() {
  const app = require('../../src/app');
  const { pool } = require('../../src/config/db');
  const sequelize = require('../../src/config/database');

  const [[{ bd }]] = await pool.query('SELECT DATABASE() AS bd');
  if (bd !== BD_PRUEBA) throw new Error(`Las pruebas solo corren sobre ${BD_PRUEBA} (conectado a ${bd})`);

  // Mismo servidor que en producción (HTTP + WebSocket de la asistencia facial), sin tareas programadas
  const { servidor, io } = await new Promise(res => {
    const r = require('../../src/servidorHttp').iniciarServidorHttp(app, 0, () => res(r), { tareas: false });
  });
  const base = `http://localhost:${servidor.address().port}`;

  // Cliente HTTP con cookie de sesión propia
  function cliente() {
    let cookie = null;
    const pedir = async (metodo, url, cuerpo) => {
      const r = await fetch(base + url, {
        method: metodo,
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
      });
      const sc = r.headers.get('set-cookie');
      if (sc) cookie = sc.split(';')[0];
      const datos = await r.json().catch(() => ({}));
      return { status: r.status, datos };
    };
    return {
      cookie: () => cookie, // para conectar un WebSocket con la misma sesión
      // Respuesta sin procesar (para descargas como CSV)
      crudo: (u) => fetch(base + u, { headers: cookie ? { cookie } : {} }),
      // Envía un archivo tal cual (por ejemplo, un video) con su tipo
      async binario(u, datos, tipo) {
        const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': tipo, ...(cookie ? { cookie } : {}) }, body: datos });
        return { status: r.status, datos: await r.json().catch(() => ({})) };
      },
      get: (u) => pedir('GET', u),
      post: (u, c) => pedir('POST', u, c ?? {}),
      put: (u, c) => pedir('PUT', u, c ?? {}),
      patch: (u, c) => pedir('PATCH', u, c ?? {}),
      del: (u, c) => pedir('DELETE', u, c),
      async login(quien = 'admin') {
        const { correo, password } = CREDENCIALES[quien];
        const r = await pedir('POST', '/api/login', { correo, password });
        if (r.status !== 200) throw new Error(`Login de prueba falló (${quien}): ${JSON.stringify(r.datos)}`);
        return this;
      }
    };
  }

  // Clienta nueva con DNI único (cada prueba crea las suyas)
  async function crearClienta({ conMembresia = false, dias = 30 } = {}) {
    const dni = String(70000000 + Math.floor(Math.random() * 9999999)); // 8 dígitos, empieza en 7
    const [r] = await pool.query("INSERT INTO clientes (documento, nombre, estado) VALUES (?, ?, 'Activo')", [dni, `Clienta Prueba ${dni}`]);
    if (conMembresia) {
      await pool.query(
        "INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Membresía mensual', 100, CURDATE(), CURDATE() + INTERVAL ? DAY, 'Activa')",
        [r.insertId, dias]
      );
    }
    return { id: r.insertId, dni };
  }

  // Mi cuenta: deja creada la contraseña de ese documento e ingresa con ella (atajo para las pruebas que no
  // prueban el ingreso en sí). extra: { recordar: true } o { app: true }
  const CLAVE_PRUEBA = 'Clave1234';
  let hashPrueba = null;
  async function entrarMiCuenta(web, documento, extra = {}) {
    hashPrueba = hashPrueba || await require('bcryptjs').hash(CLAVE_PRUEBA, 4);
    await pool.query(
      `INSERT INTO mi_cuenta_claves (documento, password_hash) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), intentos_fallidos = 0, bloqueado_hasta = NULL`, [documento, hashPrueba]);
    return web.post('/api/publico/mi-cuenta/ingresar', { usuario: documento, password: CLAVE_PRUEBA, ...extra });
  }

  async function cerrar() {
    await new Promise(res => io.close(() => res()));
    if (servidor.listening) await new Promise(res => servidor.close(res));
    await app.get('sessionStore').close(); // conexión del almacén de sesiones
    await pool.end();
    await sequelize.close();
  }

  return { base, pool, cliente, crearClienta, entrarMiCuenta, cerrar };
}

module.exports = { iniciar, CREDENCIALES };
