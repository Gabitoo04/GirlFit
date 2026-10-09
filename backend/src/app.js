require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const express = require('express');
const session = require('express-session');
const path = require('path');

const app = express();
app.set('trust proxy', 1);

app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ limit: "200mb", extended: true }));

// Sin clave por defecto: con una clave conocida cualquiera podría falsificar sesiones
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
  throw new Error('Falta SESSION_SECRET (mínimo 16 caracteres) en backend/.env');
}

const sessionMiddleware = session({
  name: 'girlfit.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 1000 * 60 * 60 * 2, // 2 horas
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
app.use('/paginaweb', express.static(path.join(__dirname, '../../paginaweb')));

// Redireccionar al login si entra a la raíz directamente (como en túneles del celular)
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
app.use('/api', authRoutes);
app.use('/api', configWebRoutes);

app.use('/api/bitacora', requireOpcion('dashboard', 'actividad'), bitacoraRoutes);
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

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  
  // Try to connect to DB before starting
  const { pool } = require('./config/db');
  pool.getConnection()
    .then(conn => {
      console.log('✅ Conectado a MySQL (XAMPP) - Base de datos: girlfit_db');
      conn.release();
      require('./servidorHttp').iniciarServidorHttp(app, PORT, () => {
        console.log(`=============================================`);
        console.log(`🚀 SERVIDOR GIRL FIT V3.0`);
        console.log(`📡 Corriendo en: http://localhost:${PORT}`);
        console.log(`=============================================`);
      });
    })
    .catch(err => {
      console.error('❌ Error de conexión a la Base de Datos:', err);
    });
}
