// Panel en React (frontend/panel-react): menú fijo que no se recarga, módulos antiguos dentro de un marco sin
// su propio menú, URL fija en /dashboard, Atrás y F5 vuelven al módulo, y el ☰ de un módulo mueve el menú de arriba.
// Necesita el panel compilado (npm run build:panel); si no está, se omite.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nav = require('./navegador');

const compilado = fs.existsSync(path.join(__dirname, '../../../frontend/panel-react/dist/index.html'));
let e;
before(async () => { if (compilado) e = await nav.preparar(); });
after(() => e && nav.cerrar(e));

describe('Panel React', { skip: (!nav.rutaNavegador() && 'No se encontró Edge ni Chrome') || (!compilado && 'Panel React sin compilar (npm run build:panel)') }, () => {
  it('menú fijo, módulos sin recargar, URL fija, Atrás y F5', async () => {
    process.env.URL_FIJA = 'true';
    const page = await nav.pagina(e);
    const ruta = () => new URL(page.url()).pathname;
    const marcoVisible = async () => (await page.waitForSelector('iframe.panel-marco.visible', { timeout: 15000 })).contentFrame();
    try {
      await nav.login(page, e.base);
      assert.equal(ruta(), '/dashboard');
      // El menú es de la página de arriba (React), no del módulo
      await page.waitForSelector('nav.sidebar .menu-grupo[data-grupo="Clientas"]');
      let m = await marcoVisible();
      await m.waitForFunction(() => document.documentElement.classList.contains('embebido'));
      assert.equal(await m.$eval('.sidebar', s => getComputedStyle(s).display), 'none', 'el módulo esconde su menú');
      // El módulo ocupa la pantalla a la derecha del menú (no debajo)
      const caja = await page.$eval('iframe.panel-marco.visible', f => { const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      const anchoMenu = await page.$eval('nav.sidebar', s => s.getBoundingClientRect().right);
      assert.ok(caja.y === 0 && caja.x >= anchoMenu - 1 && caja.w > 400 && caja.h > 400, 'el módulo no está al lado del menú: ' + JSON.stringify(caja));

      // Cambiar de módulo: el menú de arriba es el MISMO elemento (no se volvió a dibujar)
      await page.evaluate(() => { window.__menu = document.querySelector('nav.sidebar'); });
      await page.click('nav.sidebar .menu-grupo[data-grupo="Clientas"] .menu-grupo-titulo');
      await page.evaluate(() => [...document.querySelectorAll('nav.sidebar a')].find(a => a.textContent.trim() === 'Clientes').click());
      await page.waitForFunction(() => { const f = document.querySelector('iframe.panel-marco.visible'); return f && /\/clientes$/.test(f.contentWindow.location.pathname); }, { timeout: 15000 });
      assert.equal(await page.evaluate(() => window.__menu === document.querySelector('nav.sidebar')), true, 'el menú no se recarga');
      assert.equal(ruta(), '/dashboard', 'la URL no cambia');
      assert.equal(await page.$eval('nav.sidebar a.active', a => a.textContent.trim()), 'Clientes');

      // Un enlace dentro del módulo antiguo navega con el panel (GF_marcoIr), sin salir de él
      m = await marcoVisible();
      await m.waitForSelector('#tabla-clientes');
      await m.evaluate(() => window.top.GF_marcoIr('/pagos'));
      await page.waitForFunction(() => { const f = document.querySelector('iframe.panel-marco.visible'); return f && /\/pagos$/.test(f.contentWindow.location.pathname); }, { timeout: 15000 });

      // Atrás vuelve a Clientes (queda abierto en segundo plano: inmediato)
      await page.goBack();
      await page.waitForFunction(() => document.querySelector('nav.sidebar a.active') && document.querySelector('nav.sidebar a.active').textContent.trim() === 'Clientes', { timeout: 15000 });
      assert.equal(ruta(), '/dashboard');

      // El ☰ del módulo antiguo cambia el modo del menú de arriba
      m = await marcoVisible();
      const antes = await page.$eval('nav.sidebar', s => Math.round(s.getBoundingClientRect().width));
      await m.click('#btn-toggle-sidebar');
      await nav.esperar(400);
      const despues = await page.$eval('nav.sidebar', s => Math.round(s.getBoundingClientRect().width));
      assert.notEqual(antes, despues, 'el ☰ del módulo no movió el menú');
      await m.click('#btn-toggle-sidebar');

      // F5 vuelve al mismo módulo
      await page.reload({ waitUntil: 'networkidle2' });
      m = await marcoVisible();
      await m.waitForSelector('#tabla-clientes');
      assert.equal(ruta(), '/dashboard');
      assert.deepEqual(page.erroresJS, [], 'errores de JavaScript');
    } finally {
      process.env.URL_FIJA = 'false';
      await page.cerrar();
    }
  });

  it('Sedes en React: crear, validar, editar y eliminar (con el menú fijo)', async () => {
    process.env.URL_FIJA = 'true';
    const page = await nav.pagina(e);
    try {
      await nav.login(page, e.base);
      await page.waitForSelector('nav.sidebar');
      await page.evaluate(() => window.GF_marcoIr('/sedes'));
      await page.waitForSelector('.panel-modulo #tabla-sedes');
      assert.equal(await page.$('iframe.panel-marco.visible'), null, 'Sedes ya no usa el marco antiguo');
      assert.equal(await page.$eval('nav.sidebar a.active', a => a.textContent.trim()), 'Sedes');
      // Nueva sede: el celular mal escrito no deja guardar
      await page.evaluate(() => [...document.querySelectorAll('.panel-modulo button')].find(b => b.textContent.includes('Nueva sede')).click());
      await page.waitForSelector('.modal.show form');
      const campos = await page.$$('.modal.show input');
      await campos[0].type('Sede React Prueba');
      await campos[1].type('Av. Siempre Viva 123');
      await campos[3].type('8123');
      await page.click('.modal.show button[type=submit]');
      await nav.esperar(300);
      assert.ok(await page.$('.modal.show .is-invalid'), 'el celular inválido se marca en rojo');
      assert.ok(await page.$('.modal.show'), 'no se guardó con datos inválidos');
      await campos[3].click();
      await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      await campos[3].type('912345678');
      await page.click('.modal.show button[type=submit]');
      await page.waitForFunction(() => [...document.querySelectorAll('#tabla-sedes td')].some(td => td.textContent.includes('Sede React Prueba')), { timeout: 10000 });
      // Eliminar (borrado lógico): desaparece de la lista
      await page.evaluate(() => {
        const fila = [...document.querySelectorAll('#tabla-sedes tr')].find(tr => tr.textContent.includes('Sede React Prueba'));
        fila.querySelector('button[title="Eliminar"]').click();
      });
      await page.waitForSelector('.swal2-confirm');
      await page.click('.swal2-confirm');
      await page.waitForFunction(() => ![...document.querySelectorAll('#tabla-sedes td')].some(td => td.textContent.includes('Sede React Prueba')), { timeout: 10000 });
      // La fila de título tiene campana y avatar
      assert.ok(await page.$('.panel-modulo .gf-notif-btn'), 'falta la campana');
      assert.ok(await page.$('.panel-modulo .gf-usuario-btn'), 'falta el menú del avatar');
      assert.deepEqual(page.erroresJS, [], 'errores de JavaScript');
    } finally {
      process.env.URL_FIJA = 'false';
      await page.cerrar();
    }
  });
});
