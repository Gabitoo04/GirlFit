// Ingreso del personal y recuperación de contraseña en React (frontend/panel-react/acceso.html)
// Necesita el panel compilado (npm run build:panel); si no está, se omite.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nav = require('./navegador');

const compilado = fs.existsSync(path.join(__dirname, '../../../frontend/panel-react/dist/acceso.html'));
let e, usuarioId;
before(async () => { if (compilado) e = await nav.preparar(); });
after(async () => {
  if (!e) return;
  if (usuarioId) {
    await e.ctx.pool.query('DELETE FROM codigos_recuperacion WHERE usuario_id = ?', [usuarioId]);
    await e.ctx.pool.query("UPDATE usuarios SET estado = 'Eliminado' WHERE id = ?", [usuarioId]);
  }
  await nav.cerrar(e);
});

describe('Ingreso y recuperar contraseña (React)', { skip: (!nav.rutaNavegador() && 'No se encontró Edge ni Chrome') || (!compilado && 'Panel React sin compilar (npm run build:panel)') }, () => {
  it('una contraseña equivocada muestra el error sin salir del ingreso', async () => {
    const page = await nav.pagina(e);
    try {
      await page.goto(e.base + '/login', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#raiz #login-email');
      await page.type('#login-email', 'admin@girlfit.test');
      await page.type('#login-password', 'NoEsLaClave1');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('#login-error').textContent.trim().length > 0, { timeout: 15000 });
      assert.match(new URL(page.url()).pathname, /login/);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('recupera la contraseña con el código y entra con la nueva', async () => {
    const correo = `recuperar${Date.now()}@girlfit.test`;
    const [r] = await e.ctx.pool.query("INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES ('Recuperar Prueba', ?, ?, 'Recepcionista', 'Activo')",
      [correo, await require('bcryptjs').hash('Vieja12345', 10)]);
    usuarioId = r.insertId;
    const page = await nav.pagina(e);
    // La animación entre páginas (@view-transition) se queda trabada en el navegador sin ventana y tapa los clics;
    // con "movimiento reducido" el CSS la desactiva (en un navegador normal dura 0,18 s)
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    const borrar = async (sel) => { await page.focus(sel); await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace'); };
    try {
      await page.goto(e.base + '/login', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#login-email');
      await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('a.link-forgot')]);
      await page.waitForSelector('#recovery-email');

      // Paso 1: correo mal escrito y luego el correcto
      await page.type('#recovery-email', 'no-es-correo@x');
      await page.click('#step-email button[type="submit"]');
      await page.waitForFunction(() => /válido/.test(document.querySelector('#recovery-error').textContent), { timeout: 15000 });
      await borrar('#recovery-email');
      await page.type('#recovery-email', correo);
      await page.click('#step-email button[type="submit"]');
      await page.waitForSelector('#step-code #otp-1', { timeout: 15000 });

      // Paso 2: el código pegado se reparte en las 6 casillas
      const [[cod]] = await e.ctx.pool.query('SELECT codigo FROM codigos_recuperacion WHERE usuario_id = ? AND usado = 0 ORDER BY id DESC LIMIT 1', [usuarioId]);
      await page.type('#otp-1', cod.codigo);
      assert.equal(await page.$$eval('.otp-input', l => l.map(i => i.value).join('')), cod.codigo);
      await page.click('#step-code button[type="submit"]');
      await page.waitForSelector('#new-password', { timeout: 15000 });

      // Paso 3: contraseña débil, luego la buena
      await page.type('#new-password', 'corta');
      await page.type('#confirm-password', 'corta');
      await page.click('#step-newpass button[type="submit"]');
      await page.waitForFunction(() => /8 caracteres/.test(document.querySelector('#reset-error').textContent), { timeout: 15000 });
      for (const id of ['#new-password', '#confirm-password']) {
        await borrar(id);
        await page.type(id, 'Nueva12345');
      }
      await page.click('#step-newpass button[type="submit"]');
      await page.waitForFunction(() => /actualizada/.test(document.querySelector('#reset-success').textContent), { timeout: 15000 });
      await page.waitForFunction(() => /login/.test(location.pathname), { timeout: 15000 });

      // Entra con la nueva contraseña
      await page.waitForSelector('#login-email');
      await page.type('#login-email', correo);
      await page.type('#login-password', 'Nueva12345');
      await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 60000 }), page.keyboard.press('Enter')]);
      assert.doesNotMatch(new URL(page.url()).pathname, /login/);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });
});
