require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const express = require('express');
const session = require('express-session');
const path = require('path');

const app = express();
app.set('trust proxy', 1);

// Cabeceras de seguridad estándar (clickjacking, rastreo de tipos, referer, etc.).
// Sin Content-Security-Policy: las vistas usan scripts en línea y onclick; activarla exige moverlos a archivos .js.
// COOP permite ventanas emergentes (validación bancaria de Mercado Pago).
app.use(require('helmet')({
  contentSecurityPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' } // Mercado Pago valida el origen del pago
}));

// 10 MB: las fotos de productos ya llegan reducidas (~150 KB); 200 MB permitía saturar el servidor
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));

// Variables obligatorias (incluida SESSION_SECRET: sin clave por defecto, nadie puede falsificar sesiones)
const avisosEnv = require('./config/verificarEnv').verificarEnv();
app.set('avisosEnv', avisosEnv);

// Sesiones guardadas en MySQL (tabla "sessions", se crea sola): sobreviven a reinicios del servidor
// y no crecen sin límite en memoria como el almacén por defecto.
const MySQLStore = require('express-mysql-session')(session);
const DOS_HORAS = 1000 * 60 * 60 * 2;
const sessionStore = new MySQLStore({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  createDatabaseTable: true,
  clearExpired: true,
  checkExpirationInterval: 15 * 60 * 1000,
  expiration: DOS_HORAS
});
app.set('sessionStore', sessionStore);

const sessionMiddleware = session({
  name: 'girlfit.sid',
  secret: process.env.SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: DOS_HORAS,
    httpOnly: true,             // JavaScript de la página no puede leer la cookie
    sameSite: 'lax',            // no se envía desde formularios de otros sitios
    secure: 'auto'              // solo por HTTPS cuando la conexión es HTTPS
  }
});
app.use(sessionMiddleware);
app.set('sessionMiddleware', sessionMiddleware); // El WebSocket de asistencia facial usa la misma sesión

// Servir archivos estáticos del frontend
app.use(express.static(path.join(__dirname, '../../frontend/views'), { extensions: ['html'] }));
app.use('/css', express.static(path.join(__dirname, '../../frontend/css')));
app.use('/js', express.static(path.join(__dirname, '../../frontend/js')));
app.use('/img', express.static(path.join(__dirname, '../../frontend/img')));
app.get('/paginaweb/pages/planes.html', (req, res) => res.redirect(301, '/paginaweb/pages/membresias.html')); // enlace antiguo
app.use('/paginaweb', express.static(path.join(__dirname, '../../paginaweb')));

// Redireccionar al login si entra a la raíz directamente (como en túneles del celular)
// "Actividad" se reemplazó por "Auditoría" (misma bitácora, con filtros y verificación de pagos)
app.get(['/actividad', '/actividad.html'], (req, res) => res.redirect(301, '/auditoria'));

app.get('/', (req, res) => {
  res.redirect('/login');
});

// =============================================
// NUEVAS RUTAS (Arquitectura Limpia Total)
// =============================================
const authRoutes = require('./routes/authRoutes');
const bitacoraRoutes = require('./routes/bitacoraRoutes');
const usuarioRoutes = require('./routes/usuarioRoutes');
const perfilesRoutes = require('./routes/perfilesRoutes');
const clienteRoutes = require('./routes/clienteRoutes');
const membresiasRoutes = require('./routes/membresiasRoutes');
const catalogoRoutes = require('./routes/catalogoRoutes');
const inscripcionRoutes = require('./routes/inscripcionRoutes');
const pagosRoutes = require('./routes/pagosRoutes');
const productosRoutes = require('./routes/productosRoutes');
const ventaRoutes = require('./routes/ventaRoutes');
const rutinasRoutes = require('./routes/rutinasRoutes');
const asistenciaRoutes = require('./routes/asistenciaRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const configWebRoutes = require('./routes/configWebRoutes');

// Permisos según perfil_opciones (los que el Admin configura en el módulo Perfiles).
// Los routers con permisos distintos por endpoint los validan internamente.
const { requireOpcion } = require('./middlewares/authMiddleware');

// Públicas: login, recuperación de contraseña y config de la web (las protegidas se validan dentro)
app.use('/api/publico', require('./routes/publicoRoutes')); // página web: sin login
app.use('/api', authRoutes);
app.use('/api', configWebRoutes);

app.use('/api/bitacora', requireOpcion('dashboard'), bitacoraRoutes);
app.use('/api/auditoria', requireOpcion('auditoria'), require('./routes/auditoriaRoutes'));
app.use('/api/reportes', requireOpcion('reportes'), require('./routes/reportesRoutes'));
app.use('/api/caja', requireOpcion('caja'), require('./routes/cajaRoutes'));
app.use('/api', require('./routes/sitioRoutes')); // /api/sedes y /api/entrenadoras (permiso por ruta)
// Huella de CLIENTES para asistencia (el login biométrico del staff se eliminó)
const webauthnClientesRoutes = require('./routes/webauthnClientesRoutes');
app.use('/api/webauthn/clientes', webauthnClientesRoutes);
app.use('/api/usuarios', requireOpcion('usuarios'), usuarioRoutes);
app.use('/api/perfiles', perfilesRoutes);
const consultasRoutes = require('./routes/consultasRoutes');
app.use('/api/consultas', requireOpcion('inscripcion'), consultasRoutes);
app.use('/api/clientes', clienteRoutes);
app.use('/api/membresias', requireOpcion('membresias', 'pagos'), membresiasRoutes);
app.use('/api/catalogo', catalogoRoutes);
app.use('/api/inscripcion', requireOpcion('inscripcion'), inscripcionRoutes);
app.use('/api/pagos', requireOpcion('pagos', 'historial_ventas'), pagosRoutes);
app.use('/api/productos', requireOpcion('productos', 'gestion_tienda'), productosRoutes);
app.use('/api/ventas', requireOpcion('productos', 'historial_ventas'), ventaRoutes);
app.use('/api/rutinas', requireOpcion('rutinas'), rutinasRoutes);
app.use('/api/asistencias', asistenciaRoutes);
app.use('/api/dashboard', requireOpcion('dashboard'), dashboardRoutes);
app.use('/api/facial', require('./routes/facialRoutes'));

// Debe ir después de todas las rutas
const { api404, manejadorErrores } = require('./utils/errores');
app.use('/api', api404);
app.use(manejadorErrores);

module.exports = app;

// Un solo punto de arranque (server.js). Ejecutar "node src/app.js" también funciona.
if (require.main === module) {
  require('./server');
}
