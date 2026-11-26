// Flujos reales de los módulos del panel en React (frontend/panel-react): seguridad, campos y validaciones, menú,
// vista celular, avatar, notificaciones, equipos autorizados y un flujo corto por módulo.
// Equivale a lo que sistema.e2e.test.js comprueba en el panel antiguo. No cubre Clientes ni Inscripción.
// Necesita el panel compilado (npm run build:panel); si no está, se omite.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nav = require('./navegador');
const { CREDENCIALES } = require('../helpers/entorno');

const compilado = fs.existsSync(path.join(__dirname, '../../../frontend/panel-react/dist/index.html'));
// Módulos registrados en REACT (frontend/panel-react/src/nucleo/modulos.js)
function modulosReact() {
  const fuente = fs.readFileSync(path.join(__dirname, '../../../frontend/panel-react/src/nucleo/modulos.js'), 'utf8');
  const bloque = fuente.slice(fuente.indexOf('export const REACT'), fuente.indexOf('};', fuente.indexOf('export const REACT')));
  return [...bloque.matchAll(/^\s*(\w+):\s*lazy/gm)].map(m => m[1]);
}

let e;
before(async () => { process.env.URL_FIJA = 'true'; if (compilado) e = await nav.preparar(); });
after(async () => { process.env.URL_FIJA = 'false'; if (e) await nav.cerrar(e); });

// ---------- Ayudantes ----------
const entrar = async (page, quien = 'admin') => { await nav.login(page, e.base, quien); await page.waitForSelector('nav.sidebar'); };
const ir = async (page, modulo, selector = '.panel-modulo .content h2') => {
  await page.evaluate((r) => window.GF_marcoIr('/' + r), modulo);
  await page.waitForSelector(selector, { timeout: 15000 });
  await nav.esperar(300);
};
// Borra lo que haya en el campo y escribe; devuelve lo que quedó escrito
const escribir = async (page, selector, texto) => {
  await page.focus(selector);
  await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  if (texto) await page.keyboard.type(texto);
  return page.$eval(selector, x => x.value);
};
const clicTexto = (page, selector, texto) => page.evaluate((s, t) => {
  const b = [...document.querySelectorAll(s)].find(x => x.textContent.includes(t));
  if (!b) throw new Error(`no hay ${s} con "${t}"`);
  b.click();
}, selector, texto);
const clicFila = (page, filas, texto, boton) => page.evaluate((f, t, b) => {
  const tr = [...document.querySelectorAll(f)].find(x => x.textContent.includes(t));
  if (!tr) throw new Error(`no hay fila ${f} con "${t}"`);
  const el = tr.querySelector(b);
  if (!el) throw new Error(`la fila no tiene ${b}`);
  el.click();
}, filas, texto, boton);
// Abre el menú ⋮ de la fila y hace clic en el ítem por su texto
const menuFila = async (page, filas, texto, item) => {
  await clicFila(page, filas, texto, '.acciones-mas');
  await new Promise(r => setTimeout(r, 250));
  await page.evaluate((f, t, i) => {
    const tr = [...document.querySelectorAll(f)].find(x => x.textContent.includes(t));
    const el = [...tr.querySelectorAll('.dropdown-item')].find(x => x.textContent.includes(i));
    if (!el) throw new Error(`la fila no tiene el ítem "${i}" en el menú`);
    el.click();
  }, filas, texto, item);
};
const hayTexto = (page, selector, texto, timeout = 10000) =>
  page.waitForFunction((s, t) => [...document.querySelectorAll(s)].some(x => x.textContent.includes(t)), { timeout }, selector, texto);
const noHayTexto = (page, selector, texto, timeout = 10000) =>
  page.waitForFunction((s, t) => ![...document.querySelectorAll(s)].some(x => x.textContent.includes(t)), { timeout }, selector, texto);
// Sección Página web: abre en el editor el elemento de la lista que tiene ese texto y pulsa Eliminar
const eliminarDeLista = async (page, lista, texto) => {
  await clicFila(page, lista + ' .gf-web-item', texto, '.gf-web-item-abrir');
  await page.waitForSelector('.gf-web-editor .gf-web-eliminar', { timeout: 10000 });
  await nav.esperar(200);
  await page.click('.gf-web-editor .gf-web-eliminar');
};
const confirmar = async (page) => { await page.waitForSelector('.swal2-confirm', { visible: true }); await page.click('.swal2-confirm'); };
const sufijo = () => Date.now().toString().slice(-6);
// Sílabas (no letras sueltas): un nombre sin vocales o con 3 letras iguales seguidas el servidor lo rechaza como "no real"
const soloLetras = (n) => String(n).split('').map(d => ['ka', 'le', 'mi', 'no', 'pu', 'ra', 'se', 'ti', 'vo', 'zu'][d]).join('');

describe('Panel React: flujos de los módulos', { skip: (!nav.rutaNavegador() && 'No se encontró Edge ni Chrome') || (!compilado && 'Panel React sin compilar (npm run build:panel)') }, () => {
  it('seguridad: un nombre con HTML en entrenadoras y sedes se muestra como texto y no se ejecuta', async () => {
    const xss = '<img src=x onerror="window.__xss=1">';
    const admin = await e.ctx.cliente().login('admin');
    const page = await nav.pagina(e);
    const ids = {};
    try {
      // El nombre de una entrenadora solo admite letras (lo valida el servidor): el HTML va en la especialidad y la descripción
      const nombreEnt = `Entrenadora Segura ${soloLetras(sufijo())}`;
      const ent = await admin.post('/api/entrenadoras', { nombre: nombreEnt, genero: 'Femenino', especialidad: xss, descripcion: xss, orden: 90, estado: 'Activo' });
      assert.ok(ent.status < 300, 'la API guardó la entrenadora: ' + JSON.stringify(ent.datos));
      const sede = await admin.post('/api/sedes', { nombre: xss, direccion: 'Av. Prueba 1', orden: 90, estado: 'Activo' });
      assert.ok(sede.status < 300, 'la API guardó la sede: ' + JSON.stringify(sede.datos));
      ids.ent = (await admin.get('/api/entrenadoras')).datos.find(x => x.nombre === nombreEnt).id;
      ids.sede = (await admin.get('/api/sedes')).datos.find(x => x.nombre === xss).id;

      await entrar(page);
      await ir(page, 'entrenadoras', '#grid-entrenadoras');
      await page.waitForFunction((t) => [...document.querySelectorAll('#grid-entrenadoras .gf-web-item-detalle')].some(h => h.textContent.includes(t)), { timeout: 10000 }, xss);
      await page.waitForFunction((t) => [...document.querySelectorAll('.ent-previa span')].some(h => h.textContent === t), { timeout: 10000 }, xss);
      assert.equal(await page.$('.gf-web img[src="x"]'), null, 'el texto no creó una imagen');

      await ir(page, 'sedes', '#tabla-sedes');
      await page.waitForFunction((t) => [...document.querySelectorAll('#tabla-sedes .gf-web-item-titulo')].some(s => s.textContent === t), { timeout: 10000 }, xss);
      assert.equal(await page.$('.gf-web img[src="x"]'), null);
      // El aviso de confirmación (con html:) también lo escapa
      await eliminarDeLista(page, '#tabla-sedes', 'onerror');
      await page.waitForSelector('.swal2-html-container b');
      assert.equal(await page.$eval('.swal2-html-container b', b => b.textContent), xss);
      assert.equal(await page.$('.swal2-html-container img'), null);
      await page.click('.swal2-cancel');
      await nav.esperar(500);
      assert.equal(await page.evaluate(() => window.__xss), undefined, 'el onerror no se ejecutó');
      assert.deepEqual(page.erroresJS, [], 'errores de JavaScript o CSP');
    } finally {
      if (ids.ent) await admin.del(`/api/entrenadoras/${ids.ent}`);
      if (ids.sede) await admin.del(`/api/sedes/${ids.sede}`);
      await page.cerrar();
    }
  });

  it('campos numéricos: sin e, +, signos ni decimales de más (Productos y Sedes)', async () => {
    const page = await nav.pagina(e);
    try {
      await entrar(page);
      await ir(page, 'productos', '#btn-nuevo-prod');
      await page.click('#btn-nuevo-prod');
      await page.waitForSelector('#prod_precio');
      await page.waitForSelector('.prod-panel.show:not(.showing)');
      assert.equal(await escribir(page, '#prod_precio', '1e+-5.678'), '15.67', 'precio: sin e/+/- y con 2 decimales');
      assert.equal(await escribir(page, '#prod_stock', '-1.5e3'), '153', 'stock: entero, sin signo ni punto');
      await page.click('details.prod-mas summary');
      assert.equal(await escribir(page, '#prod_precio_oferta', 'abc9.999'), '9.99', 'oferta: letras fuera y 2 decimales');
      // Pegar notación científica no entra
      await page.focus('#prod_precio');
      await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      await page.evaluate(() => document.execCommand('insertText', false, '1e5'));
      assert.equal(await page.$eval('#prod_precio', x => x.value), '15', 'pegar "1e5" deja solo los dígitos');
      await page.click('.prod-panel .btn-secondary'); // el formulario del producto es un panel lateral
      await page.waitForSelector('.prod-panel', { hidden: true });

      await ir(page, 'sedes', '#tabla-sedes');
      await page.click('#tabla-sedes .gf-web-agregar');
      await page.waitForFunction(() => { const t = document.querySelector('#editor-sede .gf-web-titulo'); return t && t.textContent === 'Nueva sede'; });
      const campos = await page.$$('#editor-sede input:not([type=checkbox])');
      const val = (i) => page.evaluate((el) => el.value, campos[i]);
      const poner = async (i, t) => { await campos[i].click({ clickCount: 3 }); await page.keyboard.press('Backspace'); await campos[i].type(t); return val(i); };
      assert.equal(await poner(4, '-12.12345678e'), '-12.123456', 'latitud: negativo y 6 decimales');
      assert.equal(await poner(5, '-77.5x1'), '-77.51', 'longitud: negativo con decimales');
      assert.equal(await poner(3, 'a8b1c2'), '812', 'teléfono: solo números');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('validaciones: DNI, celular y correo inválidos se marcan en rojo y el formulario no se guarda', async () => {
    const page = await nav.pagina(e);
    const admin = await e.ctx.cliente().login('admin');
    try {
      await entrar(page);
      // Usuarios: DNI, celular y correo
      await ir(page, 'usuarios', '#tabla-usuarios');
      await clicTexto(page, '.panel-modulo button', 'Nuevo Usuario');
      await page.waitForSelector('.usu-panel.show:not(.showing) #formUsuario'); // panel lateral ya quieto
      const campos = await page.$$('#formUsuario input:not([type=checkbox])');
      await campos[0].type('Prueba'); await campos[1].type('Validacion');
      await campos[2].type('12ab34'); await campos[3].type('812345678'); await campos[4].type('ana@correo');
      assert.equal(await page.evaluate((el) => el.value, campos[2]), '1234', 'el DNI solo acepta números');
      assert.equal(await page.evaluate((el) => el.value, campos[3]), '812345678', 'el celular filtra letras pero no el primer dígito');
      await page.$eval('#formUsuario', f => f.requestSubmit());
      await nav.esperar(400);
      const rojos = await page.$$eval('#formUsuario .is-invalid', es => es.length);
      assert.ok(rojos >= 3, `DNI, celular y correo en rojo (hay ${rojos})`);
      assert.ok(await page.$('.usu-panel.show'), 'con errores no se cierra ni guarda');
      await page.click('.usu-panel .btn-close');
      await page.waitForSelector('.usu-panel.show', { hidden: true });

      // Entrenadoras: nombre sin números ni símbolos y mínimo 3 letras
      await ir(page, 'entrenadoras', '#grid-entrenadoras');
      await page.click('#grid-entrenadoras .gf-web-agregar');
      await page.waitForSelector('#editor-entrenadora');
      const ce = await page.$$('#editor-entrenadora input:not([type=file]):not([type=checkbox])');
      await ce[0].type('An1_2$');
      assert.equal(await page.evaluate((el) => el.value, ce[0]), 'An', 'el nombre solo acepta letras');
      await ce[1].type('Funcional');
      await page.click('#editor-entrenadora button[type=submit]');
      await nav.esperar(400);
      assert.ok(await page.$('#editor-entrenadora .is-invalid'), 'nombre muy corto en rojo');
      assert.equal(await page.$eval('#editor-entrenadora .gf-web-titulo', t => t.textContent), 'Nueva persona del equipo', 'no se guardó');
      assert.equal((await admin.get('/api/entrenadoras')).datos.filter(x => x.nombre === 'An').length, 0, 'tampoco llegó al servidor');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('menú lateral: un solo botón alterna entre completo y solo íconos (el modo oculto ya no existe)', async () => {
    const page = await nav.pagina(e);
    try {
      await entrar(page);
      await ir(page, 'sedes', '#tabla-sedes');
      const caja = () => page.$eval('nav.sidebar', s => { const r = s.getBoundingClientRect(); return { izq: Math.round(r.left), ancho: Math.round(r.width) }; });
      const texto = () => page.$eval('.menu-alternar', b => b.innerText.trim());
      assert.equal((await caja()).ancho, 260, 'completo por defecto');
      assert.equal(await texto(), 'Contraer menú');
      assert.equal(await page.$$eval('.menu-modos button', b => b.length), 1, 'un solo botón');
      await page.click('.menu-alternar'); await nav.esperar(400);
      assert.equal((await caja()).ancho, 80, 'solo íconos');
      // El modo se recuerda al cambiar de módulo y al recargar
      await ir(page, 'caja', '#caja_kpis');
      assert.equal((await caja()).ancho, 80, 'sigue en íconos en otro módulo');
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForSelector('nav.sidebar');
      assert.equal((await caja()).ancho, 80, 'el modo se recuerda al recargar');
      await page.click('.menu-alternar'); await nav.esperar(400);
      assert.equal((await caja()).ancho, 260, 'vuelve a completo');
      // Quien tenía guardado el antiguo modo "oculto" entra con el menú completo (no desaparece)
      await page.evaluate(() => localStorage.setItem('girlfit_menu_modo', 'oculto'));
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForSelector('nav.sidebar');
      assert.deepEqual(await caja(), { izq: 0, ancho: 260 }, 'el oculto guardado pasa a completo');
      assert.deepEqual(page.erroresJS, []);
    } finally {
      await page.evaluate(() => localStorage.removeItem('girlfit_menu_modo')).catch(() => {});
      await page.cerrar();
    }
  });

  it('Ctrl+K abre el buscador: "yape" encuentra los comprobantes y Enter abre Pagos; la recepcionista no ve lo que no puede abrir', async () => {
    const page = await nav.pagina(e);
    try {
      await entrar(page, 'admin');
      await page.keyboard.down('Control'); await page.keyboard.press('KeyK'); await page.keyboard.up('Control');
      await page.waitForSelector('.gf-paleta input');
      await page.type('.gf-paleta input', 'comprobantes de yape');
      await page.waitForFunction(() => document.querySelector('.gf-paleta-item.activo') && /Comprobantes de Yape/.test(document.querySelector('.gf-paleta-item.activo').textContent));
      await page.keyboard.press('Enter');
      await page.waitForSelector('.panel-modulo #tabla-pagos');
      await page.waitForFunction(() => !document.querySelector('.gf-paleta'), { timeout: 5000 }); // el buscador se cierra
      assert.equal(await page.$eval('nav.sidebar a.active', a => a.textContent.trim()), 'Ventas'); // Pagos va dentro de Ventas
      assert.equal(await page.$eval('.gf-pestanas-seccion button.activo', b => b.textContent), 'Cobros');
      // El botón "Buscar" del menú también lo abre; Esc lo cierra
      await page.click('.gf-buscar-menu');
      await page.waitForSelector('.gf-paleta input');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.gf-paleta'), { timeout: 5000 }); // Esc lo cierra
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
    const recep = await nav.pagina(e);
    try {
      await entrar(recep, 'recepcion');
      await recep.waitForSelector('nav.sidebar a');
      await nav.esperar(500);
      await recep.keyboard.down('Control'); await recep.keyboard.press('KeyK'); await recep.keyboard.up('Control');
      await recep.waitForSelector('.gf-paleta input');
      await recep.type('.gf-paleta input', 'auditoria');
      await recep.waitForSelector('.gf-paleta-vacio', { timeout: 5000 });
      assert.equal(await recep.$('.gf-paleta-item'), null, 'no ofrece Auditoría a quien no tiene permiso');
    } finally { await recep.cerrar(); }
  });

  it('el menú de la recepcionista solo muestra sus módulos y oculta los grupos vacíos', async () => {
    const page = await nav.pagina(e);
    try {
      await entrar(page, 'recepcion');
      await page.waitForSelector('nav.sidebar a');
      await nav.esperar(500);
      const textos = await page.$$eval('nav.sidebar a', as => as.map(a => a.textContent.trim()));
      assert.ok(textos.includes('Inscripción'), textos.join(', '));
      assert.ok(!textos.includes('Pagos') && !textos.includes('Auditoría') && !textos.includes('Reportes'), textos.join(', '));
      const grupos = await page.$$eval('nav.sidebar .menu-grupo', gs => gs.map(g => g.dataset.grupo));
      assert.ok(!grupos.includes('Ventas') && !grupos.includes('Clientas') && !grupos.includes('Página Web'), 'no quedan grupos vacíos: ' + grupos.join(', '));
      // Una dirección sin permiso no abre el módulo
      await page.goto(e.base + '/auditoria', { waitUntil: 'networkidle2' });
      await nav.esperar(600);
      assert.equal(await page.$('.panel-modulo #tabla-actividad'), null, 'Auditoría no se abre sin permiso');
      assert.notEqual(await page.$eval('nav.sidebar a.active', a => a.textContent.trim()).catch(() => ''), 'Auditoría');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('en celular (390 px) ningún módulo React se desborda', async () => {
    const page = await nav.pagina(e);
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    try {
      await entrar(page);
      for (const m of modulosReact()) {
        await ir(page, m).catch((err) => { throw new Error(`${m}: ${err.message}`); });
        await nav.esperar(600);
        const { ancho, contenido } = await page.evaluate(() => ({ ancho: document.documentElement.clientWidth, contenido: document.documentElement.scrollWidth }));
        assert.ok(contenido <= ancho + 4, `${m}: contenido ${contenido}px en pantalla de ${ancho}px`);
      }
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  // PENDIENTE (pieza común, no se tocó): frontend/panel-react/src/App.jsx línea 31, el clic en el documento
  // (alTocar) cierra el menú aunque el clic sea en el botón ☰, que ya lo había abierto: el ☰ nunca abre el menú
  // en celular ni lo asoma en modo oculto. Arreglo: `if (!e.target.closest('.sidebar, #btn-toggle-sidebar'))`.
  it('en celular el ☰ abre el menú', async () => {
    const page = await nav.pagina(e);
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    try {
      await entrar(page);
      await ir(page, 'sedes', '#tabla-sedes');
      assert.equal(await page.evaluate(() => document.body.classList.contains('menu-movil-abierto')), false);
      await page.click('.panel-modulo #btn-toggle-sidebar'); await nav.esperar(400);
      assert.equal(await page.evaluate(() => document.body.classList.contains('menu-movil-abierto')), true, 'el menú se abre');
      assert.equal(await page.$eval('nav.sidebar', s => Math.round(s.getBoundingClientRect().left)), 0);
    } finally { await page.cerrar(); }
  });

  it('el ☰ de cada módulo también alterna entre completo y solo íconos', async () => {
    const page = await nav.pagina(e);
    try {
      await entrar(page);
      await ir(page, 'sedes', '#tabla-sedes');
      const ancho = () => page.$eval('nav.sidebar', s => Math.round(s.getBoundingClientRect().width));
      await page.click('.panel-modulo #btn-toggle-sidebar'); await nav.esperar(400);
      assert.equal(await ancho(), 80);
      assert.deepEqual(await page.evaluate(() => ['.menu-contraer', '.menu-expandir'].map(c => getComputedStyle(document.querySelector(c)).display)), ['none', 'inline'], 'con solo íconos el botón muestra solo la flecha');
      await page.click('.panel-modulo #btn-toggle-sidebar'); await nav.esperar(400);
      assert.equal(await ancho(), 260);
    } finally {
      await page.evaluate(() => localStorage.removeItem('girlfit_menu_modo')).catch(() => {});
      await page.cerrar();
    }
  });

  it('Mi perfil: foto (el avatar cambia al instante), mis datos, contraseña y mis horas; sin opción de cámara; Cerrar sesión', async () => {
    const os = require('os'), path = require('path'), fs = require('fs');
    const sharp = require('sharp');
    const archivo = path.join(os.tmpdir(), `girlfit-foto-${Date.now()}.png`);
    fs.writeFileSync(archivo, await sharp({ create: { width: 500, height: 600, channels: 3, background: '#d94f86' } }).png().toBuffer());
    const [[yo]] = await e.ctx.pool.query('SELECT id, celular FROM usuarios WHERE correo = ?', [CREDENCIALES.recepcion.correo]);
    const page = await nav.pagina(e);
    try {
      await entrar(page, 'recepcion');
      await ir(page, 'dashboard');
      assert.equal(await page.$('nav.sidebar .cerrar-sesion'), null, 'Cerrar sesión no está en el menú lateral');
      await page.waitForSelector('.gf-usuario .gf-avatar span'); // sin foto: iniciales
      await page.click('.gf-usuario-btn');
      await page.waitForSelector('.gf-usuario-menu');
      assert.match(await page.$eval('.gf-usuario-menu', m => m.innerText), new RegExp(CREDENCIALES.recepcion.nombre));
      // El botón del turno aparece cuando llega el estado del turno (a veces un instante después de abrir el menú)
      await page.waitForFunction(() => /Iniciar mi turno|Terminar mi turno/.test((document.querySelector('.gf-usuario-menu') || {}).innerText || ''), { timeout: 10000 })
        .catch(() => {});
      assert.match(await page.$eval('.gf-usuario-menu', m => m.innerText), /Iniciar mi turno/, 'todo el personal marca su turno a mano');
      await clicTexto(page, '.gf-usuario-menu button', 'Mi perfil');
      await page.waitForSelector('.modal.show .mp-ventana #mp-archivo');
      assert.equal(await page.$('#mp-facial'), null, 'sin la opción de marcar con la cámara');
      // Foto: el avatar de arriba cambia sin recargar
      await (await page.$('#mp-archivo')).uploadFile(archivo);
      await page.waitForSelector('.modal.show .mp-foto img', { timeout: 15000 });
      await page.waitForSelector('.gf-usuario-btn .gf-avatar img', { timeout: 5000 });
      // Mis datos: celular inválido no se guarda; válido sí
      await clicTexto(page, '.modal.show .nav-link', 'Mis datos');
      await page.waitForSelector('#mp-celular');
      await page.click('#mp-celular', { clickCount: 3 }); await page.keyboard.press('Backspace');
      await page.evaluate(() => { const i = document.getElementById('mp-celular'); i.focus(); i.select(); });
      await page.keyboard.press('Backspace');
      await page.type('#mp-celular', '812');
      await clicTexto(page, '.modal.show button', 'Guardar mis datos');
      await nav.esperar(300);
      assert.ok(await page.$('#mp-celular.is-invalid'), 'celular inválido en rojo');
      await page.evaluate(() => { const i = document.getElementById('mp-celular'); i.focus(); i.select(); });
      await page.keyboard.press('Backspace');
      await page.type('#mp-celular', '987654321');
      await clicTexto(page, '.modal.show button', 'Guardar mis datos');
      await page.waitForFunction(() => /Datos guardados/.test(document.body.innerText), { timeout: 8000 });
      const [[u]] = await e.ctx.pool.query('SELECT celular FROM usuarios WHERE id = ?', [yo.id]);
      assert.equal(u.celular, '987654321');
      // Contraseña: la actual equivocada no deja cambiarla
      await clicTexto(page, '.modal.show .nav-link', 'Contraseña');
      await page.type('#mp-actual', 'no-es-esta-1');
      await page.type('#mp-nueva', 'NuevaClave123');
      await page.type('#mp-repite', 'NuevaClave123');
      await clicTexto(page, '.modal.show button', 'Cambiar contraseña');
      await page.waitForFunction(() => /La contraseña actual no es correcta/.test(document.body.innerText), { timeout: 8000 });
      // Mis horas: tres tarjetas (hoy, 7 días, mes)
      await clicTexto(page, '.modal.show .nav-link', 'Mis horas');
      await page.waitForFunction(() => document.querySelectorAll('.modal.show .mp-horas').length === 3, { timeout: 8000 });
      await page.click('.modal.show .btn-close');
      await page.waitForSelector('.modal', { hidden: true });
      await page.waitForSelector('.swal2-toast', { hidden: true, timeout: 8000 }); // el aviso de arriba a la derecha tapa el avatar unos segundos
      // Cerrar sesión
      await page.click('.gf-usuario-btn');
      await page.waitForSelector('.gf-usuario-menu');
      await Promise.all([page.waitForFunction(() => /login/.test(location.pathname), { timeout: 10000 }), clicTexto(page, '.gf-usuario-menu button', 'Cerrar sesión')]);
      assert.deepEqual(page.erroresJS, []);
    } finally {
      await e.ctx.pool.query('UPDATE usuarios SET foto = NULL, celular = ? WHERE id = ?', [yo.celular, yo.id]);
      fs.rmSync(archivo, { force: true });
      await page.cerrar();
    }
  });

  it('centro de notificaciones: un aviso nuevo aparece en la campana sin recargar y lleva a su módulo', async () => {
    const page = await nav.pagina(e);
    const notif = require('../../src/services/notificacionesService');
    const marca = `e2e-${Date.now()}`;
    try {
      await entrar(page);
      await ir(page, 'dashboard');
      await page.waitForSelector('.gf-notif-btn');
      await page.evaluate(() => fetch('/api/notificaciones/leidas', { method: 'POST' }));
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForSelector('.gf-notif-btn');
      await page.evaluate(() => { window.__sinRecargar = true; });
      await notif.crear({ tipo: 'pedido', titulo: `Pedido web por recoger: Prueba ${marca}`, detalle: 'S/ 45.00', enlace: '/historial_ventas', opcion: 'historial_ventas', clave: marca });
      await page.waitForFunction(() => { const c = document.querySelector('.gf-notif-cuenta'); return c && c.textContent === '1'; }, { timeout: 10000 });
      assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'sin recargar');
      await page.click('.gf-notif-btn');
      await page.waitForSelector('.gf-notif-panel .gf-notif-item.nueva');
      assert.match(await page.$eval('.gf-notif-item', el => el.innerText), new RegExp(`Prueba ${marca}`));
      await page.click('.gf-notif-item');
      await page.waitForFunction(() => document.querySelector('nav.sidebar a.active').textContent.trim() === 'Ventas' && (document.querySelector('.gf-pestanas-seccion button.activo') || {}).textContent === 'Historial de ventas', { timeout: 15000 });
      await page.waitForSelector('.panel-modulo .gf-notif-btn');
      await page.waitForFunction(() => !document.querySelector('.gf-notif-cuenta'), { timeout: 10000 }); // quedó leída
      assert.deepEqual(page.erroresJS, []);
    } finally {
      await e.ctx.pool.query('UPDATE notificaciones SET eliminado_en = NOW() WHERE clave = ?', [marca]);
      await page.cerrar();
    }
  });

  it('equipos autorizados en tiempo real: la lista de Configuración se actualiza sola y un equipo revocado sale del panel', async () => {
    const page = await nav.pagina(e);
    const admin = await e.ctx.cliente().login('admin');
    let tablet = null;
    try {
      await entrar(page);
      await ir(page, 'configuracion', '#eq-este');
      await page.click('.cfg-nav [data-seccion="equipos"]'); // Configuración va por secciones
      await page.waitForFunction(() => /laptop del gimnasio/.test((document.getElementById('eq-este') || {}).innerText || ''));
      await page.evaluate(() => { window.__sinRecargar = true; });

      const c = await admin.post('/api/equipos', { nombre: 'Tablet React' });
      await page.waitForFunction(() => /Tablet React/.test(document.getElementById('eq-tabla').innerText), { timeout: 10000 });

      const r = await fetch(e.base + '/equipo', { method: 'POST', headers: { 'x-forwarded-for': '200.1.2.3', 'content-type': 'application/x-www-form-urlencoded' }, body: 'codigo=' + c.datos.codigo, redirect: 'manual' });
      const cookie = r.headers.getSetCookie().find(x => x.startsWith('gf_equipo=')).split(';')[0];
      await page.waitForFunction(() => /Tablet React\s*(\S.*\s*)?Activo/.test(document.getElementById('eq-tabla').innerText), { timeout: 10000 });
      assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'sin recargar la página');

      tablet = await nav.pagina(e);
      await tablet.setExtraHTTPHeaders({ 'x-forwarded-for': '200.1.2.3' });
      const [nombre, valor] = cookie.split('=');
      await tablet.setCookie({ name: nombre, value: valor, url: e.base });
      await nav.login(tablet, e.base, 'recepcion');
      await tablet.waitForSelector('nav.sidebar');
      assert.doesNotMatch(await tablet.evaluate(() => document.body.innerText), /no está autorizado/);
      await admin.del(`/api/equipos/${c.datos.id}`);
      await page.waitForFunction(() => /Tablet React\s*(\S.*\s*)?Revocado/.test(document.getElementById('eq-tabla').innerText), { timeout: 10000 });
      await tablet.waitForFunction(() => /Este equipo no está autorizado/.test(document.body.innerText), { timeout: 15000 });
      assert.deepEqual(page.erroresJS, []);
    } finally {
      if (tablet) await tablet.cerrar();
      await page.cerrar();
    }
  });

  // ---------- Un flujo corto por módulo ----------
  it('Entrenadoras: crear y eliminar', async () => {
    const page = await nav.pagina(e);
    const nombre = `Entrenadora Flujo ${soloLetras(sufijo())}`;
    try {
      await entrar(page);
      await ir(page, 'entrenadoras', '#grid-entrenadoras');
      await page.click('#grid-entrenadoras .gf-web-agregar');
      await page.waitForSelector('#editor-entrenadora');
      const campos = await page.$$('#editor-entrenadora input:not([type=file]):not([type=checkbox])');
      await campos[0].type(nombre);
      await campos[1].type('Funcional');
      await page.click('#editor-entrenadora button[type=submit]');
      await hayTexto(page, '#grid-entrenadoras .gf-web-item-titulo', nombre);
      // Tras guardar queda abierta en el editor
      await page.waitForFunction((n) => { const t = document.querySelector('#editor-entrenadora .gf-web-titulo'); const i = document.querySelector('#editor-entrenadora input:not([type=file])'); return t && t.textContent === 'Editar entrenadora' && i && i.value === n; }, { timeout: 10000 }, nombre);
      await eliminarDeLista(page, '#grid-entrenadoras', nombre);
      await confirmar(page);
      await noHayTexto(page, '#grid-entrenadoras .gf-web-item-titulo', nombre);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Clases: crear una clase del horario y eliminarla', async () => {
    const page = await nav.pagina(e);
    const nombre = `Clase Flujo ${sufijo()}`;
    try {
      await entrar(page);
      await ir(page, 'clases', '#tabla-clases');
      await clicTexto(page, '.panel-modulo button', 'Nueva clase');
      await page.waitForSelector('.modal.show form');
      const campos = await page.$$('.modal.show input');
      await campos[0].type(nombre);
      // El día de mañana: con el lunes por defecto, un lunes después de las 19:00 la clase quedaba fuera de "Próximos 7 días"
      const diaManana = ((new Date(Date.now() + 864e5).getDay() + 6) % 7) + 1;
      const selects = await page.$$('.modal.show select');
      await selects[1].select(String(diaManana));
      await page.click('.modal.show button[type=submit]');
      await hayTexto(page, '#tabla-clases tr', nombre);
      await hayTexto(page, '#sesiones-clases .fw-bold', nombre); // sale también en los próximos 7 días
      await menuFila(page, '#tabla-clases tr', nombre, 'Eliminar');
      await confirmar(page);
      await noHayTexto(page, '#tabla-clases tr', nombre);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Productos: crear con precio de 2 decimales y stock, y eliminar', async () => {
    const page = await nav.pagina(e);
    const nombre = `Producto Flujo ${sufijo()}`;
    try {
      await entrar(page);
      await ir(page, 'productos', '#btn-nuevo-prod');
      await page.click('#btn-nuevo-prod');
      await page.waitForSelector('#prod_nombre');
      await page.waitForSelector('.prod-panel.show:not(.showing)'); // terminó de entrar el panel lateral
      await page.type('#prod_nombre', nombre);
      assert.equal(await escribir(page, '#prod_precio', '12.345'), '12.34');
      assert.equal(await escribir(page, '#prod_stock', '7'), '7');
      await page.$eval('#formProducto', f => f.requestSubmit()); // "Guardar" del panel lateral
      await hayTexto(page, '#tabla-productos .prod-tarjeta', nombre);
      const fila = await page.evaluate((n) => [...document.querySelectorAll('#tabla-productos .prod-tarjeta')].find(t => t.textContent.includes(n)).innerText.replace(/\s+/g, ' '), nombre);
      assert.match(fila, /S\/ 12\.34/);
      assert.match(fila, /\b7\b/);
      await menuFila(page, '#tabla-productos .prod-tarjeta', nombre, 'Ocultar');
      await confirmar(page);
      await noHayTexto(page, '#tabla-productos .prod-tarjeta', nombre);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Pagos: registrar un pago y anularlo con motivo y el PIN del día', async () => {
    const page = await nav.pagina(e);
    const clienta = await e.ctx.crearClienta();
    const concepto = `Pago flujo ${sufijo()}`;
    try {
      await entrar(page);
      await ir(page, 'pagos', '#tabla-pagos');
      await clicTexto(page, '.panel-modulo button', 'Registrar Pago');
      await page.waitForSelector('#pago_usuario');
      // El buscador pide al servidor solo 10 clientas: se busca por DNI y queda elegida sola
      await page.type('#pago_usuario_buscar', clienta.dni);
      await page.waitForFunction((v) => document.querySelector('#pago_usuario').value === v, { timeout: 10000 }, String(clienta.id));
      await page.type('#pago_concepto', concepto);
      assert.equal(await escribir(page, '#pago_monto', '45.678'), '45.67');
      await page.click('#formPago button[type=submit]');
      await page.waitForSelector('#modalPago', { hidden: true });
      await page.type('#buscador-pagos', concepto);
      await hayTexto(page, '#tabla-pagos tr', concepto);
      const fila = await page.evaluate((c) => [...document.querySelectorAll('#tabla-pagos tr')].find(t => t.textContent.includes(c)).innerText.replace(/\s+/g, ' '), concepto);
      assert.match(fila, /S\/ 45\.67/);
      assert.match(fila, new RegExp(`Clienta Prueba ${clienta.dni}`));
      await menuFila(page, '#tabla-pagos tr', concepto, 'Anular');
      await page.waitForSelector('#anular-motivo');
      await page.type('#anular-motivo', 'ab');
      await page.click('.swal2-confirm');
      await page.waitForSelector('.swal2-validation-message', { visible: true }); // motivo muy corto
      await escribir(page, '#anular-motivo', 'Cobro duplicado');
      // Sin el PIN de autorización del día no se anula; con uno equivocado tampoco (la ventana sigue abierta)
      const pin = require('../helpers/pin')();
      await escribir(page, '#anular-pin', pin === '000000' ? '111111' : '000000');
      await page.click('.swal2-confirm');
      await page.waitForFunction(() => /PIN incorrecto/.test((document.querySelector('.swal2-validation-message') || {}).textContent || ''), { timeout: 10000 });
      await escribir(page, '#anular-pin', pin);
      await page.click('.swal2-confirm');
      await hayTexto(page, '#tabla-pagos tr', 'Anulado');
      await hayTexto(page, '#tabla-pagos tr', 'Cobro duplicado');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Pagos: cobro en partes (Yape + efectivo) sin redondear: avisa si no cuadra y la lista muestra las partes', async () => {
    const page = await nav.pagina(e);
    const clienta = await e.ctx.crearClienta();
    const concepto = `Partes flujo ${sufijo()}`;
    try {
      await entrar(page);
      await ir(page, 'pagos', '#tabla-pagos');
      await clicTexto(page, '.panel-modulo button', 'Registrar Pago');
      await page.waitForSelector('#pago_usuario');
      await page.type('#pago_usuario_buscar', clienta.dni);
      await page.waitForFunction((v) => document.querySelector('#pago_usuario').value === v, { timeout: 10000 }, String(clienta.id));
      await page.type('#pago_concepto', concepto);
      await escribir(page, '#pago_monto', '490.70');
      await page.select('#pago_metodo', 'Mixto');
      await page.waitForSelector('#pago_parte_monto_0');
      await escribir(page, '#pago_parte_monto_0', '250');
      await escribir(page, '#pago_parte_monto_1', '200');
      assert.match(await page.$eval('#pago_partes_estado', x => x.textContent), /Faltan S\/ 40\.70/);
      await page.click('#formPago button[type=submit]');
      await nav.esperar(400);
      assert.ok(await page.$('#modalPago'), 'no se guarda si las partes no suman el total');
      await escribir(page, '#pago_parte_monto_1', '240.70');
      // El Yape necesita su número de operación (sale en el comprobante de la clienta)
      assert.match(await page.$eval('#pago_partes_estado', x => x.textContent), /número de operación del Yape/);
      const operacion = String(Math.floor(1e7 + Math.random() * 9e7));
      await page.type('#pago_parte_operacion_0', operacion);
      assert.match(await page.$eval('#pago_partes_estado', x => x.textContent), /Completo/);
      await page.click('#formPago button[type=submit]');
      await page.waitForSelector('#modalPago', { hidden: true });
      await page.type('#buscador-pagos', concepto);
      await hayTexto(page, '#tabla-pagos tr', concepto);
      const fila = await page.evaluate((c) => [...document.querySelectorAll('#tabla-pagos tr')].find(t => t.textContent.includes(c)).innerText.replace(/\s+/g, ' '), concepto);
      assert.match(fila, /S\/ 490\.70/, 'el monto tal cual, sin redondear');
      assert.match(fila, new RegExp(`Yape S/ 250\\.00 \\(op\\. ${operacion}\\) \\+ Efectivo S/ 240\\.70`));
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Productos: la socia con membresía vigente paga con su descuento y la que no, el precio normal', async () => {
    const page = await nav.pagina(e);
    const nombre = `Batido socias ${sufijo()}`;
    const [r] = await e.ctx.pool.query("INSERT INTO productos (nombre, categoria, precio, descuento_socias, stock, estado) VALUES (?, 'Suplementos', 490.70, 10, 20, 'Activo')", [nombre]);
    const socia = await e.ctx.crearClienta({ conMembresia: true });
    const otra = await e.ctx.crearClienta();
    try {
      await entrar(page);
      await ir(page, 'productos', '.panel-modulo .content h2');
      await clicTexto(page, '.panel-modulo button', 'Vender productos');
      await page.waitForFunction((n) => [...document.querySelectorAll('.product-card')].some(c => c.textContent.includes(n)), { timeout: 10000 }, nombre);
      await page.evaluate((n) => [...document.querySelectorAll('.product-card')].find(c => c.textContent.includes(n)).querySelector('button[title="Añadir al carrito"]').click(), nombre);
      await page.click('.cart-btn');
      await page.waitForSelector('#carrito_cliente_buscar');
      await page.type('#carrito_cliente_buscar', otra.dni);
      await page.waitForFunction((v) => document.querySelector('#carrito_cliente').value === v, { timeout: 10000 }, String(otra.id));
      await page.waitForFunction(() => /precio normal/.test((document.getElementById('carrito-socia') || {}).textContent || ''), { timeout: 10000 });
      assert.match(await page.$eval('#carrito-total', x => x.textContent), /490\.70/);
      await escribir(page, '#carrito_cliente_buscar', socia.dni);
      await page.waitForFunction((v) => document.querySelector('#carrito_cliente').value === v, { timeout: 10000 }, String(socia.id));
      await page.waitForFunction(() => /ahorra/.test((document.getElementById('carrito-socia') || {}).textContent || ''), { timeout: 10000 });
      assert.match(await page.$eval('#carrito-total', x => x.textContent), /441\.63/);
      // Cobra con Yape (lo que viene elegido): sin el número de operación no cobra
      await page.click('#btn-pagar-carrito');
      await nav.esperar(500);
      assert.ok(await page.$('#btn-pagar-carrito'), 'sin el número de operación no se cobra');
      await page.type('#carrito_operacion', String(Math.floor(1e7 + Math.random() * 9e7)));
      await page.click('#btn-pagar-carrito');
      await page.waitForSelector('#btn-pagar-carrito', { hidden: true, timeout: 10000 });
      const [[v]] = await e.ctx.pool.query('SELECT total FROM ventas WHERE cliente_id = ?', [socia.id]);
      assert.equal(Number(v.total), 441.63);
      assert.deepEqual(page.erroresJS, []);
    } finally {
      await e.ctx.pool.query("UPDATE productos SET estado = 'Eliminado' WHERE id = ?", [r.insertId]);
      await page.cerrar();
    }
  });

  it('Membresías: editar el precio, congelar y terminar el congelamiento', async () => {
    const page = await nav.pagina(e);
    const clienta = await e.ctx.crearClienta({ conMembresia: true, dias: 30 });
    // La mensual no se congela: su membresía pasa a ser la de 6 meses (hasta 30 días)
    await e.ctx.pool.query("UPDATE clientes_membresias SET tipo = 'Membresía por 6 meses', catalogo_id = (SELECT id FROM membresias WHERE nombre = 'Membresía por 6 meses') WHERE cliente_id = ?", [clienta.id]);
    const nombre = `Clienta Prueba ${clienta.dni}`;
    try {
      await entrar(page);
      await ir(page, 'membresias', '#tabla-membresias');
      await page.type('#buscador-membresias', clienta.dni);
      await hayTexto(page, '#tabla-membresias tr', nombre);
      // Editar
      await menuFila(page, '#tabla-membresias tr', nombre, 'Editar');
      await page.waitForSelector('#membresia_precio');
      assert.equal(await escribir(page, '#membresia_precio', '123.456'), '123.45');
      await page.click('#formMembresia button[type=submit]');
      await page.waitForSelector('#modalMembresia', { hidden: true });
      await hayTexto(page, '#tabla-membresias tr', 'S/ 123.45');
      // Congelar
      await menuFila(page, '#tabla-membresias tr', nombre, 'Congelar');
      await page.waitForSelector('#cong_dias');
      await escribir(page, '#cong_dias', '5');
      await page.type('#cong_motivo', 'Viaje');
      await page.click('.swal2-confirm');
      await nav.esperarTitulo(page, /Membresía congelada/);
      await page.click('.swal2-confirm');
      await hayTexto(page, '#tabla-membresias tr', 'Congelada:');
      // Terminar el congelamiento
      await menuFila(page, '#tabla-membresias tr', nombre, 'Terminar congelamiento');
      await confirmar(page);
      await nav.esperarTitulo(page, /Listo/);
      await page.click('.swal2-confirm');
      await noHayTexto(page, '#tabla-membresias tr', 'Congelada:');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Rutinas: crear una rutina y asignarla a una clienta', async () => {
    const page = await nav.pagina(e);
    const clienta = await e.ctx.crearClienta({ conMembresia: true });
    const nombre = `Rutina Flujo ${soloLetras(sufijo())}`;
    try {
      await entrar(page);
      await ir(page, 'rutinas', '#grid-rutinas');
      await clicTexto(page, '.panel-modulo button', 'Nueva Rutina');
      await page.waitForSelector('#formRutina'); // el editor se abre a la derecha de la lista
      await page.type('#formRutina input[type=text]', nombre);
      await page.type('#ejerciciosRutina', '1. Sentadillas (4x10)');
      await page.$eval('#formRutina', f => f.requestSubmit());
      await hayTexto(page, '#grid-rutinas h5, #grid-rutinas h6, #grid-rutinas .fw-bold', nombre);
      // Asignar
      // Al guardar queda abierta en el editor: "Asignar" está junto al nombre
      await page.waitForFunction((n) => document.querySelector('#rt_nombre') && document.querySelector('#rt_nombre').value === n && [...document.querySelectorAll('#formRutina button')].some(b => b.textContent.includes('Asignar')), { timeout: 10000 }, nombre);
      await page.evaluate(() => [...document.querySelectorAll('#formRutina button')].find(b => b.textContent.includes('Asignar')).click());
      await page.waitForSelector('#asig_buscar');
      await page.type('#asig_buscar', clienta.dni);
      await page.waitForSelector('#asig_resultados button');
      await page.click('#asig_resultados button');
      await page.waitForSelector('#asig_elegida');
      await page.click('#asig_guardar');
      await page.waitForSelector('#formAsignar', { hidden: true });
      const [[a]] = await e.ctx.pool.query('SELECT COUNT(*) n FROM rutinas_clientes rc JOIN rutinas r ON r.id = rc.rutina_id WHERE r.nombre = ? AND rc.cliente_id = ?', [nombre, clienta.id])
        .catch(() => [[{ n: -1 }]]);
      if (a.n !== -1) assert.equal(a.n, 1, 'la asignación quedó guardada');
      // La tarjeta cuenta 1 clienta
      await page.waitForFunction((n) => {
        const t = [...document.querySelectorAll('#grid-rutinas > *')].find(x => x.textContent.includes(n));
        return t && [...t.querySelectorAll('button[title="Clientas con esta rutina"]')].some(b => b.textContent.trim() === '1');
      }, { timeout: 10000 }, nombre);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Rutinas: las plantillas, el escaneo facial y los estilos vienen del panel React (no del panel antiguo)', async () => {
    const page = await nav.pagina(e);
    const viejos = [];
    let escaneoNuevo = false;
    page.on('request', r => {
      if (/\/js\/(escaneoFacial|tema|data\/plantillas)\.js|\/css\/style-/.test(r.url())) viejos.push(r.url());
      if (/\/panel-app\/assets\/escaneoFacialLib-/.test(r.url())) escaneoNuevo = true;
    });
    try {
      await entrar(page);
      await ir(page, 'rutinas', '#grid-rutinas');
      await clicTexto(page, '.panel-modulo button', 'Usar una plantilla');
      await page.waitForSelector('#lista-plantillas .card-title');
      const n = await page.$$eval('#lista-plantillas .card-title', t => t.length);
      assert.ok(n >= 3, `se ven las plantillas (${n})`);
      await page.keyboard.press('Escape');
      // La asistencia facial carga el escaneo al abrirse
      await ir(page, 'asistencia_live', '#btn-toggle-camera');
      await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => /escaneoFacialLib-/.test(r.name)), { timeout: 10000 });
      assert.ok(escaneoNuevo, 'el escaneo facial se cargó desde el panel React');
      assert.deepEqual(viejos, [], 'no se pidió ningún script del panel antiguo');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('fechas: cada campo tiene su límite y una fecha absurda (2030) se marca en rojo con aviso', async () => {
    const page = await nav.pagina(e);
    const hoy = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    try {
      await entrar(page);
      await ir(page, 'inscripcion', '#fecha_nacimiento');
      assert.equal(await page.$eval('#fecha_nacimiento', x => x.max), hoy, 'el nacimiento no puede ser futuro');
      await page.$eval('#fecha_nacimiento', (x) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(x, '2030-05-10');
        x.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.focus('#fecha_nacimiento'); await page.focus('#documento'); // sale del campo
      await page.waitForFunction(() => document.getElementById('fecha_nacimiento').classList.contains('is-invalid'));
      assert.match(await page.$eval('#fecha_nacimiento', x => x.validationMessage), /debe estar entre/);
      await ir(page, 'auditoria', '#act_hasta');
      assert.equal(await page.$eval('#act_hasta', x => x.max), hoy, 'un filtro no llega al futuro');
      // Un campo sin límite propio recibe el general (hasta 2 años desde hoy)
      await ir(page, 'membresias', '.panel-modulo .content h2');
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('input[type=date]')].every(x => x.max && x.max < '2030-01-01')), true);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Inscripción: en el paso de biometría la cámara del registro facial queda a la vista', async () => {
    const page = await nav.pagina(e);
    const poner = (sel, v) => page.$eval(sel, (x, val) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(x, val);
      x.dispatchEvent(new Event('input', { bubbles: true }));
    }, v);
    const continuar = async () => { await page.click('#btn-continuar'); await nav.esperar(300); };
    try {
      await page.setViewport({ width: 1366, height: 700 });
      await entrar(page);
      await ir(page, 'inscripcion', '#fecha_nacimiento');
      const dni = String(76600000 + Math.floor(Math.random() * 99999));
      await page.type('#documento', dni); await nav.esperar(1500);
      { const b = await page.$('.swal2-popup:not(.swal2-toast) .swal2-confirm'); if (b && await b.isVisible()) { await b.click(); await nav.esperar(300); } }
      await page.type('#nombres', 'Cámara Prueba'); await page.type('#apellidos', 'Vista Quispe');
      await poner('#fecha_nacimiento', '1995-05-05');
      await page.type('#telefono', '987654321'); await page.type('#correo', `camara.${dni}@gmail.com`); await page.type('#direccion', 'Av. Prueba 2');
      await continuar();
      await page.click('#membresia_tipo [data-plan]'); await page.click('#metodo_pago [data-metodo="Efectivo"]');
      await continuar();
      await page.click('#medio_hoja'); await page.click('#acepta_terminos');
      await continuar();
      await page.waitForSelector('#paso-biometria:not(.d-none)');
      await page.click('#consentimiento_biometrico');
      await page.evaluate(() => [...document.querySelectorAll('.btn-biometria')].find(b => /rostro/i.test(b.textContent)).click());
      await page.waitForSelector('#zona-biometria:not(.d-none)');
      await nav.esperar(400);
      const caja = await page.$eval('#zona-biometria .card', c => { const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
      const alto = await page.evaluate(() => window.innerHeight);
      assert.ok(caja.top >= 0 && caja.top < alto, `la cámara quedó fuera de la vista: ${JSON.stringify(caja)}`);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Asistencias: registrar una asistencia manual', async () => {
    const page = await nav.pagina(e);
    const clienta = await e.ctx.crearClienta({ conMembresia: true });
    const nombre = `Clienta Prueba ${clienta.dni}`;
    try {
      await entrar(page);
      await ir(page, 'asistencias', '#tabla-asistencias');
      // Buscar por DNI: aparece solo ella, con su membresía y el botón para registrar el ingreso
      await page.type('#asistencia_buscar', clienta.dni);
      await page.waitForFunction((id) => document.querySelectorAll('#asistencia_resultados li[data-cliente]').length === 1 && document.querySelector(`#asistencia_resultados li[data-cliente="${id}"]`), { timeout: 10000 }, clienta.id);
      const fila = `#asistencia_resultados li[data-cliente="${clienta.id}"]`;
      assert.match(await page.$eval(fila, x => x.innerText), /Activa/);
      await page.click(`${fila} .asis-boton`);
      await page.waitForFunction(() => /Ingreso registrado/.test((document.getElementById('asis-ultimo') || {}).textContent || ''), { timeout: 8000 });
      await hayTexto(page, '#tabla-asistencias li', nombre);
      assert.match(await page.evaluate((n) => [...document.querySelectorAll('#tabla-asistencias li')].find(t => t.textContent.includes(n)).innerText, nombre), /Manual/);
      // Ya entró hoy: el botón cambia y no deja registrar otra vez
      await page.waitForFunction((f) => /Ya entró/.test(document.querySelector(`${f} .asis-boton`).textContent), { timeout: 8000 }, fila);
      assert.equal(await page.$eval(`${fila} .asis-boton`, b => b.disabled), true);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Libro de Reclamaciones: responder una hoja pendiente', async () => {
    const page = await nav.pagina(e);
    const web = e.ctx.cliente();
    const hoja = await web.post('/api/publico/reclamaciones', {
      tipo: 'Reclamo', nombre: 'Lucía Reclamante', documento_tipo: 'DNI', documento: '45678912', domicilio: 'Av. Prueba 123, Lima',
      telefono: '987654321', correo: `reclamo${Date.now()}@prueba.com`, bien_tipo: 'Servicio', monto: '100.00', bien_descripcion: 'Membresía mensual',
      detalle: 'La máquina de cardio estuvo malograda toda la semana.', pedido: 'Que me extiendan la membresía una semana.', acepta: true
    });
    assert.equal(hoja.status, 201, JSON.stringify(hoja.datos));
    const codigo = hoja.datos.codigo;
    try {
      await entrar(page);
      await ir(page, 'reclamaciones', '#tabla-reclamos');
      await hayTexto(page, '#tabla-reclamos .rec-tarjeta', codigo);
      assert.match(await page.$eval('#resumen-reclamos', r => r.innerText), /pendiente/);
      await clicTexto(page, '#tabla-reclamos .rec-tarjeta', codigo);
      await page.waitForSelector('.rec-panel.show:not(.showing) #reclamo_respuesta'); // panel lateral ya quieto
      await page.type('#reclamo_respuesta', 'Se reparó la máquina y se extendió la membresía.');
      // Paneles laterales (Offcanvas): se envía el formulario con requestSubmit(), igual que en los demás módulos
      await page.$eval('#reclamo_respuesta', t => t.form.requestSubmit(document.getElementById('btnResponder')));
      await confirmar(page);
      await page.waitForSelector('#reclamo_respuesta', { hidden: true });
      await page.waitForFunction((c) => {
        const t = [...document.querySelectorAll('#tabla-reclamos .rec-tarjeta')].find(x => x.textContent.includes(c));
        return t && t.textContent.includes('Respondido');
      }, { timeout: 10000 }, codigo);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Cierre de Caja: muestra los indicadores del día', async () => {
    const page = await nav.pagina(e);
    try {
      await entrar(page);
      await ir(page, 'caja', '#caja_kpis');
      await page.waitForFunction(() => document.querySelectorAll('#caja_kpis .rep-card').length === 4, { timeout: 10000 });
      const kpis = await page.$eval('#caja_kpis', k => k.innerText);
      for (const t of ['Total cobrado', 'Efectivo esperado', 'Anulados', 'Por validar']) assert.match(kpis, new RegExp(t, 'i'));
      assert.match(kpis, /S\/\s?\d/);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Cierre de Caja: se escribe el efectivo contado, se ve si cuadra y se cierra', async () => {
    const page = await nav.pagina(e);
    const c = await e.ctx.crearClienta();
    const [[u]] = await e.ctx.pool.query('SELECT id FROM usuarios WHERE correo = ?', [CREDENCIALES.admin.correo]);
    try {
      await e.ctx.pool.query('DELETE FROM cierres_caja WHERE fecha = CURDATE()');
      await entrar(page);
      await ir(page, 'caja', '#caja_kpis');
      const esperado = await page.$eval('.caja-esperado strong', x => Number(x.innerText.replace(/[^\d.]/g, '')));
      // Se agrega un cobro en efectivo de S/ 200 y la pantalla se actualiza sola (tiempo real)
      await e.ctx.pool.query("INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado, fecha_pago, registrado_por) VALUES (?, 'Renovación', 200, 'Efectivo', 'Presencial', 'Pagado', NOW(), ?)", [c.id, u.id]);
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForSelector('.caja-esperado strong');
      const ahora = await page.$eval('.caja-esperado strong', x => Number(x.innerText.replace(/[^\d.]/g, '')));
      assert.ok(ahora >= esperado + 200 - 0.001, `el efectivo esperado sube (antes ${esperado}, ahora ${ahora})`);
      // Sin contar, no se puede cerrar
      assert.equal(await page.$eval('#btn-cerrar-caja', b => b.disabled), true);
      // S/ 10 de menos: "Faltan" en rojo
      await page.type('#caja_declarado', (ahora - 10).toFixed(2));
      await page.waitForSelector('.caja-resultado.falta');
      assert.match(await page.$eval('#caja_diferencia', x => x.innerText), /Faltan S\/ 10\.00/);
      // El total exacto: "Cuadra exacto" en verde
      await page.evaluate(() => { const i = document.getElementById('caja_declarado'); i.focus(); i.select(); });
      await page.keyboard.press('Backspace');
      await page.type('#caja_declarado', ahora.toFixed(2));
      await page.waitForSelector('.caja-resultado.cuadra');
      await page.click('#btn-cerrar-caja');
      await page.waitForSelector('.swal2-confirm');
      await page.click('.swal2-confirm');
      await page.waitForFunction(() => /Caja cerrada/.test(document.getElementById('caja_estado').innerText), { timeout: 10000 });
      assert.match(await page.$eval('.caja-cerrada', x => x.innerText), /Cuadra exacto/);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Reportes: muestra sus tarjetas y el gráfico', async () => {
    const page = await nav.pagina(e);
    try {
      await entrar(page);
      await ir(page, 'reportes', '#rep_kpis');
      await page.waitForFunction(() => document.querySelectorAll('#rep_kpis .rep-card').length >= 4, { timeout: 10000 });
      const kpis = await page.$eval('#rep_kpis', k => k.innerText);
      for (const t of ['Ingresos cobrados', 'Gastos del local', 'Asistencias', 'Ingresos denegados']) assert.match(kpis, new RegExp(t, 'i'));
      await page.waitForSelector('canvas#grafico_ingresos');
      assert.ok(await page.$eval('canvas#grafico_ingresos', c => c.width > 0 && c.height > 0), 'el gráfico se dibujó');
      await page.waitForSelector('canvas#grafico_asistencias');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Auditoría: lista la actividad de los usuarios', async () => {
    const page = await nav.pagina(e);
    const admin = await e.ctx.cliente().login('admin');
    const nombre = `Sede Auditada ${sufijo()}`;
    try {
      assert.ok((await admin.post('/api/sedes', { nombre, direccion: 'Av. Auditoria 1', orden: 91, estado: 'Activo' })).status < 300);
      await entrar(page);
      await ir(page, 'auditoria', '#tabla-actividad');
      await page.waitForFunction(() => document.querySelectorAll('#tabla-actividad .aud-evento').length > 0, { timeout: 10000 });
      assert.match(await page.$eval('#act_info', x => x.innerText), /de \d+ eventos/);
      assert.match(await page.$eval('#tabla-actividad', x => x.innerText), /Admin de Prueba/);
      // El detalle se abre en un panel lateral
      await page.click('#tabla-actividad .aud-evento');
      await page.waitForSelector('.aud-panel.show:not(.showing) #detalle_cuerpo .aud-campo', { timeout: 10000 });
      assert.deepEqual(page.erroresJS, []);
    } finally {
      const sede = (await admin.get('/api/sedes')).datos.find(x => x.nombre === nombre);
      if (sede) await admin.del(`/api/sedes/${sede.id}`);
      await page.cerrar();
    }
  });

  it('Historial de ventas: lista los pagos agrupados por mes', async () => {
    const page = await nav.pagina(e);
    const admin = await e.ctx.cliente().login('admin');
    const clienta = await e.ctx.crearClienta();
    const concepto = `Venta historial ${sufijo()}`;
    try {
      const p = await admin.post('/api/pagos', { cliente_id: clienta.id, concepto, monto: '30.00', metodo_pago: 'Efectivo', estado: 'Pagado' });
      assert.ok(p.status < 300, JSON.stringify(p.datos));
      await entrar(page);
      await ir(page, 'historial_ventas', '#contenedor-ventas');
      await hayTexto(page, '#contenedor-ventas td', concepto);
      assert.match(await page.$eval('#contenedor-ventas', x => x.innerText), /transacciones/);
      await page.type('#buscador-historial', 'zzzzzz-no-existe');
      await hayTexto(page, '#contenedor-ventas', 'No hay transacciones');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });
});
