// =============================================
// GIRL FIT - Código para autorizar un equipo desde el servidor
// =============================================
// En un servidor en la nube nadie entra "directo" como en la laptop del gimnasio, así que el primer equipo
// no tendría cómo pedir el código al Admin. Este comando se corre en el servidor (por SSH) y da el código.
// Uso:  npm run codigo-equipo -- "Laptop recepción"
// El código vale 15 minutos y se escribe en https://<dominio>/equipo desde el equipo nuevo.
const { pool } = require('../src/config/db');
const equipos = require('../src/services/equiposService');

async function main() {
  const nombre = process.argv.slice(2).join(' ').trim();
  if (!nombre) {
    console.log('Uso: npm run codigo-equipo -- "Laptop recepción"');
    process.exitCode = 1;
    return;
  }
  const r = await equipos.generarCodigo(nombre, null);
  console.log(`\nCódigo para "${r.nombre}": ${r.codigo}`);
  console.log(`Escríbelo en /equipo desde ese equipo. Vence en ${r.vence_minutos} minutos.\n`);
}

main()
  .catch((e) => { console.error('No se pudo generar el código:', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
