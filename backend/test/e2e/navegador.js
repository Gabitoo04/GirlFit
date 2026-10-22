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
const esperarTitulo = (page, re, timeout = 15000) =>
  page.waitForFunction((src) => new RegExp(src).test((document.querySelector('.swal2-title') || {}).innerText || ''), { timeout }, re.source);

async function cerrar(entorno) {
  if (!entorno) return;
  await entorno.browser.close();
  await entorno.ctx.cerrar();
}

module.exports = { preparar, pagina, login, cerrar, esperar, textoAlerta, esperarTitulo, rutaNavegador };
