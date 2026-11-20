// =============================================
// Ayudante de las pruebas en el navegador (Edge o Chrome sin ventana, con puppeteer-core)
// =============================================
// Usa la misma BD de prueba que las pruebas de la API (girlfit_test) y la app levantada en un puerto libre.
// Navegador: variable NAVEGADOR con la ruta del ejecutable, o se busca Edge/Chrome en las rutas habituales.
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const { iniciar, CREDENCIALES } = require('../helpers/entorno');

const RUTAS = [
  process.env.NAVEGADOR,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium'
].filter(Boolean);

const rutaNavegador = () => RUTAS.find(r => fs.existsSync(r)) || null;
const esperar = (ms) => new Promise(r => setTimeout(r, ms));

async function preparar() {
  const ruta = rutaNavegador();
  if (!ruta) return null;
  const ctx = await iniciar();
  // Las compras de estas pruebas gastan el stock del producto de prueba: se repone al empezar (si no, tras varias
  // corridas seguidas la tienda queda vacía y las pruebas de la web fallan aunque el sistema esté bien)
  await ctx.pool.query("UPDATE productos SET stock = GREATEST(stock, 200) WHERE nombre = 'Proteína de prueba'");
  const browser = await puppeteer.launch({
    executablePath: ruta, headless: 'new',
    // En GitHub Actions (Linux) Chrome necesita --no-sandbox para arrancar (en Windows, Edge se cierra con él)
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    defaultViewport: { width: 1366, height: 900 }
  });
  return { ctx, browser, base: ctx.base };
}

// Página nueva en una sesión propia; junta los errores de JavaScript y lo que bloquee la política CSP
async function pagina(entorno) {
  const contexto = await entorno.browser.createBrowserContext();
  const page = await contexto.newPage();
  page.erroresJS = [];
  // Se ignora solo el aviso del navegador al cancelar la animación entre pantallas por cambiar muy rápido
  // ("Transition was aborted… Page already revealed"): no es un error del sistema ni lo ve la usuaria (ver tema.js)
  page.on('pageerror', e => { if (!/Transition was aborted/.test(e.message)) page.erroresJS.push(e.message); });
  page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) page.erroresJS.push('CSP: ' + m.text()); });
  page.cerrar = () => contexto.close();
  return page;
}

async function login(page, base, quien = 'admin') {
  const { correo, password } = CREDENCIALES[quien];
  // Basta con que estén los campos: esperar a la red quieta dependía de que respondieran los CDN de estilos
  await page.goto(base + '/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#login-email', { timeout: 30000 });
  await page.type('#login-email', correo);
  await page.type('#login-password', password);
  // Tras entrar se espera la carga de la página, no a que la red quede quieta: el panel mantiene abierta la conexión
  // en tiempo real y el Dashboard pide varios datos (con la PC cargada, "networkidle2" a veces pasaba de 30 s)
  await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 60000 }), page.keyboard.press('Enter')]);
}

const textoAlerta = (page) => page.$eval('.swal2-popup', e => e.innerText.replace(/\s+/g, ' ')).catch(() => '');
// Espera a que la web esté conectada en tiempo real (WebSocket "/web"), en la página o en su marco (la portada
// se muestra dentro de uno). Antes se esperaba 0,8 s a ojo: con la PC cargada, el cambio llegaba antes de conectar.
const esperarTiempoReal = (page, timeout = 20000) => page.waitForFunction(() => window.GF_tiempoRealConectado === true
  || [...document.querySelectorAll('iframe')].some(f => { try { return f.contentWindow.GF_tiempoRealConectado === true; } catch (e) { return false; } }),
{ timeout });

// Si se acaba el tiempo, el error dice qué ventana había en pantalla (p. ej. "Registrando tu pedido…"),
// para saber si el servidor tardó o si salió otra cosa
const esperarTitulo = (page, re, timeout = 15000) =>
  page.waitForFunction((src) => new RegExp(src).test((document.querySelector('.swal2-title') || {}).innerText || ''), { timeout }, re.source)
    .catch(async (e) => {
      if (!/timeout|waiting failed/i.test(e.message)) throw e;
      const visto = await textoAlerta(page);
      throw new Error(`No apareció "${re.source}" en ${timeout / 1000} s. En pantalla: ${visto ? `"${visto.slice(0, 200)}"` : 'ninguna ventana'}`);
    });

async function cerrar(entorno) {
  if (!entorno) return;
  await entorno.browser.close();
  await entorno.ctx.cerrar();
}

// Lector de huellas virtual de Chrome/Edge (WebAuthn de DevTools): responde como Windows Hello, con la huella ya
// "verificada", para probar el registro real sin hardware
async function lectorHuellaVirtual(page) {
  const cdp = await page.target().createCDPSession();
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true
  } });
  return cdp;
}

// Ventana de términos de la inscripción web: se lee hasta el final y se acepta
async function aceptarTerminosWeb(page) {
  await page.click('#w_terminos');
  await page.waitForSelector('[data-acepto]');
  await page.waitForFunction(() => !/Cargando/.test(document.querySelector('[data-texto]').textContent));
  await page.evaluate(() => { const t = document.querySelector('[data-texto]'); t.scrollTop = t.scrollHeight; t.dispatchEvent(new Event('scroll')); });
  await page.waitForFunction(() => !document.querySelector('[data-acepto]').disabled);
  await page.click('[data-acepto]');
  await page.waitForFunction(() => document.getElementById('w_terminos').checked);
}

module.exports = { preparar, pagina, login, cerrar, esperar, textoAlerta, esperarTitulo, esperarTiempoReal, rutaNavegador, lectorHuellaVirtual, aceptarTerminosWeb };
