require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const express = require('express');
const session = require('express-session');
const path = require('path');

const app = express();
app.set('trust proxy', 1);

app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ limit: "200mb", extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET || 'girlfit_secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 2 } // 2 horas
}));

// Servir archivos estáticos del frontend
app.use(express.static(path.join(__dirname, '../../frontend/views'), { extensions: ['html'] }));
app.use('/css', express.static(path.join(__dirname, '../../frontend/css')));
app.use('/js', express.static(path.join(__dirname, '../../frontend/js')));
app.use('/img', express.static(path.join(__dirname, '../../frontend/img')));
app.use('/paginaweb', express.static(path.join(__dirname, '../../paginaweb')));
app.use('/vistas', express.static(path.join(__dirname, '../../vistas')));
app.use('/estilos', express.static(path.join(__dirname, '../../estilos')));
app.use('/scripts', express.static(path.join(__dirname, '../../scripts')));
app.use('/imagenes', express.static(path.join(__dirname, '../../imagenes')));
app.use('/models', express.static(path.join(__dirname, '../../frontend/models')));

// Redireccionar al login si entra a la raíz directamente (como en túneles del celular)
app.get('/', (req, res) => {
  res.redirect('/login');
});

// =============================================
// NUEVAS RUTAS (Arquitectura Limpia Total)
// =============================================
const authRoutes = require('./routes/authRoutes');
const bitacoraRoutes = require('./routes/bitacoraRoutes');
const webauthnRoutes = require('./routes/webauthnRoutes');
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

app.use('/api', authRoutes);
app.use('/api/bitacora', bitacoraRoutes);
app.use('/api/webauthn', webauthnRoutes);
const webauthnClientesRoutes = require('./routes/webauthnClientesRoutes');
app.use('/api/webauthn/clientes', webauthnClientesRoutes);
app.use('/api/usuarios', usuarioRoutes);
app.use('/api/perfiles', perfilesRoutes);
const consultasRoutes = require('./routes/consultasRoutes');
app.use('/api/consultas', consultasRoutes);
app.use('/api/clientes', clienteRoutes);
app.use('/api/membresias', membresiasRoutes);
app.use('/api/catalogo', catalogoRoutes);
app.use('/api/inscripcion', inscripcionRoutes);
app.use('/api/pagos', pagosRoutes);
app.use('/api/productos', productosRoutes);
app.use('/api/ventas', ventaRoutes);
app.use('/api/rutinas', rutinasRoutes);
app.use('/api/asistencias', asistenciaRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api', configWebRoutes);

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  
  // Try to connect to DB before starting
  const { pool } = require('./config/db');
  pool.getConnection()
    .then(conn => {
      console.log('✅ Conectado a MySQL (XAMPP) - Base de datos: girlfit_db');
      conn.release();
      app.listen(PORT, () => {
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
