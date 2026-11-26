// =============================================
// GIRL FIT - Crear el primer usuario Admin (instalación nueva)
// =============================================
// database.sql no trae usuarios: sin este paso nadie puede iniciar sesión.
// Uso:  npm run crear-admin -- "Nombre Apellido" correo@gmail.com Contraseña123
// La contraseña sigue la misma regla del sistema (8+ caracteres, con letras y números).
// Si el correo ya existe, no hace nada (no cambia contraseñas de usuarios existentes).
const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/db');
const validar = require('../src/utils/validar');

async function main() {
  const [nombreCrudo, correoCrudo, password] = process.argv.slice(2);
  if (!nombreCrudo || !correoCrudo || !password) {
    console.log('Uso: npm run crear-admin -- "Nombre Apellido" correo@gmail.com Contraseña123');
    process.exitCode = 1;
    return;
  }
  const nombre = validar.nombrePersona(nombreCrudo);
  const correo = validar.correo(correoCrudo, { obligatorio: true });
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('La contraseña debe tener al menos 8 caracteres, con letras y números.');
  }

  const [[existe]] = await pool.execute('SELECT id, perfil FROM usuarios WHERE correo = ?', [correo]);
  if (existe) {
    console.log(`Ya existe un usuario con ${correo} (perfil ${existe.perfil}). No se cambió nada.`);
    return;
  }
  const [[perfil]] = await pool.execute("SELECT nombre FROM perfiles WHERE nombre = 'Admin'");
  if (!perfil) throw new Error('No existe el perfil Admin: importa primero documentacion/database.sql.');

  const hash = await bcrypt.hash(password, 10);
  await pool.execute("INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES (?, ?, ?, 'Admin', 'Activo')", [nombre, correo, hash]);
  console.log(`Usuario Admin creado: ${correo}. Ya puedes iniciar sesión en ${(process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '')}/login`);
}

main()
  .catch((e) => { console.error('No se pudo crear el usuario:', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
