// Panel en React (frontend/panel-react): menú fijo que no se recarga, módulos antiguos dentro de un marco sin
// su propio menú, URL fija en /dashboard, Atrás y F5 vuelven al módulo, y el ☰ de un módulo mueve el menú de arriba.
// Necesita el panel compilado (npm run build:panel); si no está, se omite.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nav = require('./navegador');

const PANTALLAS = ['dashboard', 'inscripcion', 'clientes', 'membresias', 'asistencia_live', 'asistencias', 'rutinas', 'clases',
  'pagos', 'productos', 'historial_ventas', 'tienda_online', 'delivery', 'caja', 'carrusel', 'gestion_tienda', 'sedes', 'entrenadoras', 'espacios',
  'reportes', 'auditoria', 'reclamaciones', 'usuarios', 'perfiles', 'configuracion'];
// Módulos registrados en REACT (frontend/panel-react/src/nucleo/modulos.js)
function modulosReact() {
  const fuente = fs.readFileSync(path.join(__dirname, '../../../frontend/panel-react/src/nucleo/modulos.js'), 'utf8');
  const bloque = fuente.slice(fuente.indexOf('export const REACT'), fuente.indexOf('};', fuente.indexOf('export const REACT')));
  return [...bloque.matchAll(/^\s*(\w+):\s*cargable/gm)].map(m => m[1]);
}
const compilado = fs.existsSync(path.join(__dirname, '../../../frontend/panel-react/dist/index.html'));
let e;
before(async () => { if (compilado) e = await nav.preparar(); });
after(() => e && nav.cerrar(e));

describe('Panel React', { skip: (!nav.rutaNavegador() && 'No se encontró Edge ni Chrome') || (!compilado && 'Panel React sin compilar (npm run build:panel)') }, () => {
  it('menú fijo, módulos sin recargar, URL fija, Atrás y F5', async () => {
    process.env.URL_FIJA = 'true';
    const page = await nav.pagina(e);
    const ruta = () => new URL(page.url()).pathname;
    const activo = () => page.$eval('nav.sidebar a.active', a => a.textContent.trim());
    const ancho = () => page.$eval('nav.sidebar', s => Math.round(s.getBoundingClientRect().width));
    try {
      await nav.login(page, e.base);
      assert.equal(ruta(), '/dashboard');
      await page.waitForSelector('nav.sidebar .menu-grupo[data-grupo="Página Web"]');
      // El módulo ocupa la pantalla a la derecha del menú (no debajo)
      await page.waitForSelector('.panel-area > *');
      const caja = await page.$eval('.panel-area', f => { const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      const finMenu = await page.$eval('nav.sidebar', s => s.getBoundingClientRect().right);
      assert.ok(caja.y === 0 && caja.x >= finMenu - 1 && caja.w > 400 && caja.h > 400, 'el módulo no está al lado del menú: ' + JSON.stringify(caja));

      // Cambiar de módulo desde el menú: el menú es el MISMO elemento (no se volvió a dibujar) y la URL no cambia
      await page.evaluate(() => { window.__menu = document.querySelector('nav.sidebar'); });
      await page.click('nav.sidebar .menu-grupo[data-grupo="Página Web"] .menu-grupo-titulo');
      // Página web junta Carrusel, Espacios, Sedes...: una entrada en el menú (abre la primera) y pestañas arriba
      await page.evaluate(() => [...document.querySelectorAll('nav.sidebar a')].find(a => a.textContent.trim() === 'Página web').click());
      await page.waitForSelector('.panel-modulo #grid-carrusel');
      await page.click('.gf-pestanas-seccion [data-pestana="sedes"]');
      await page.waitForSelector('.panel-modulo #tabla-sedes');
      assert.equal(await activo(), 'Página web');
      assert.equal(await page.evaluate(() => window.__menu === document.querySelector('nav.sidebar')), true, 'el menú no se recarga');
      assert.equal(ruta(), '/dashboard', 'la URL no cambia');

      // Ir desde código (los enlaces de los módulos usan esto) y Atrás
      await page.evaluate(() => window.GF_marcoIr('/caja'));
      await page.waitForFunction(() => document.querySelector('nav.sidebar a.active').textContent.trim() === 'Cierre de Caja');
      await page.goBack();
      await page.waitForFunction(() => document.querySelector('nav.sidebar a.active').textContent.trim() === 'Página web' && !!document.querySelector('#tabla-sedes'), { timeout: 15000 });
      assert.equal(ruta(), '/dashboard');

      // El ☰ del módulo cambia el modo del menú
      await page.waitForSelector('.panel-modulo #btn-toggle-sidebar');
      const antes = await ancho();
      await page.click('.panel-modulo #btn-toggle-sidebar');
      // Espera a que termine de moverse (con la máquina cargada 400 ms a veces no alcanzaban)
      for (let i = 0; i < 25 && (await ancho()) === antes; i++) await nav.esperar(200);
      assert.notEqual(await ancho(), antes, 'el ☰ no movió el menú');
      await page.click('.panel-modulo #btn-toggle-sidebar');
      await nav.esperar(400);

      // Módulos que todavía no están en React: su página antigua dentro de un marco, sin su propio menú
      const antiguo = PANTALLAS.find(p => !modulosReact().includes(p));
      if (antiguo) {
        await page.evaluate((r) => window.GF_marcoIr('/' + r), antiguo);
        const marco = await (await page.waitForSelector('iframe.panel-marco.visible', { timeout: 15000 })).contentFrame();
        await marco.waitForFunction(() => document.documentElement.classList.contains('embebido'));
        assert.equal(await marco.$eval('.sidebar', s => getComputedStyle(s).display), 'none', 'el módulo antiguo esconde su menú');
        const a = await ancho();
        await marco.click('#btn-toggle-sidebar');
        for (let i = 0; i < 25 && (await ancho()) === a; i++) await nav.esperar(200);
        assert.notEqual(await ancho(), a, 'el ☰ del módulo antiguo no movió el menú');
        await marco.click('#btn-toggle-sidebar');
      }

      // F5 vuelve al mismo módulo
      const ultimo = await activo();
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForFunction((t) => document.querySelector('nav.sidebar a.active') && document.querySelector('nav.sidebar a.active').textContent.trim() === t, {}, ultimo);
      assert.equal(ruta(), '/dashboard');
      assert.deepEqual(page.erroresJS, [], 'errores de JavaScript');
    } finally {
      process.env.URL_FIJA = 'false';
      await page.cerrar();
    }
  });

  it('cada módulo pasado a React abre sin errores, con su título, campana y avatar', async () => {
    // Los módulos registrados en REACT (frontend/panel-react/src/nucleo/modulos.js)
    const modulos = modulosReact();
    assert.ok(modulos.length >= 1, 'no hay módulos en React');
    process.env.URL_FIJA = 'true';
    const page = await nav.pagina(e);
    const fallas = [];
    page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(e.base) && !r.url().includes('/api/consultas/dni')) fallas.push(`${r.status()} ${r.url().replace(e.base, '')}`); });
    try {
      await nav.login(page, e.base);
      await page.waitForSelector('nav.sidebar');
      for (const m of modulos) {
        await page.evaluate((r) => window.GF_marcoIr('/' + r), m);
        await page.waitForSelector('.panel-modulo .content h2', { timeout: 15000 });
        await nav.esperar(700);
        assert.equal(await page.$('iframe.panel-marco.visible'), null, `${m}: sigue en el marco antiguo`);
        assert.ok(await page.$('.panel-modulo .gf-notif-btn') && await page.$('.panel-modulo .gf-usuario-btn'), `${m}: falta campana o avatar`);
        assert.ok(await page.$('.panel-modulo #btn-toggle-sidebar'), `${m}: falta el botón ☰`);
      }
      assert.deepEqual(page.erroresJS, [], 'errores de JavaScript');
      assert.deepEqual(fallas, [], 'respuestas con error');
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
      // Sedes va dentro de "Página web" (una entrada en el menú y pestañas arriba)
      assert.equal(await page.$eval('nav.sidebar a.active', a => a.textContent.trim()), 'Página web');
      assert.equal(await page.$eval('.gf-pestanas-seccion button.activo', b => b.textContent), 'Sedes');
      // Nueva sede: el celular mal escrito no deja guardar
      await page.click('#tabla-sedes .gf-web-agregar');
      await page.waitForSelector('#editor-sede');
      const campos = await page.$$('#editor-sede input:not([type=checkbox])');
      await campos[0].type('Sede React Prueba');
      await campos[1].type('Av. Siempre Viva 123');
      await campos[3].type('8123');
      await page.click('#editor-sede button[type=submit]');
      await nav.esperar(300);
      assert.ok(await page.$('#editor-sede .is-invalid'), 'el celular inválido se marca en rojo');
      assert.equal(await page.$eval('#editor-sede .gf-web-titulo', t => t.textContent), 'Nueva sede', 'no se guardó con datos inválidos');
      await campos[3].click();
      await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      await campos[3].type('912345678');
      await page.click('#editor-sede button[type=submit]');
      await page.waitForFunction(() => [...document.querySelectorAll('#tabla-sedes .gf-web-item-titulo')].some(td => td.textContent.includes('Sede React Prueba')), { timeout: 10000 });
      // Eliminar (borrado lógico): queda abierta en el editor tras guardar; desaparece de la lista
      await page.waitForFunction(() => { const t = document.querySelector('#editor-sede .gf-web-titulo'); const i = document.querySelector('#editor-sede input'); return t && t.textContent === 'Editar sede' && i && i.value === 'Sede React Prueba'; }, { timeout: 10000 });
      await page.click('#editor-sede .gf-web-eliminar');
      await page.waitForSelector('.swal2-confirm');
      await page.click('.swal2-confirm');
      await page.waitForFunction(() => ![...document.querySelectorAll('#tabla-sedes .gf-web-item-titulo')].some(td => td.textContent.includes('Sede React Prueba')), { timeout: 10000 });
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
