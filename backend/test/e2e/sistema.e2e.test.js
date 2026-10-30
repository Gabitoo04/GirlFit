// Pruebas en el navegador del sistema interno: todas las pantallas, menú por permisos,
// validaciones de formularios, vista celular e inscripción con autorización de una menor.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const nav = require('./navegador');

const PANTALLAS = ['dashboard', 'inscripcion', 'clientes', 'membresias', 'asistencia_live', 'asistencias', 'rutinas',
  'pagos', 'productos', 'historial_ventas', 'caja', 'gestion_tienda', 'carrusel', 'sedes', 'entrenadoras', 'espacios', 'reportes', 'auditoria', 'reclamaciones',
  'usuarios', 'perfiles', 'configuracion'];

let e;
before(async () => { e = await nav.preparar(); });
after(() => nav.cerrar(e));

describe('Sistema interno en el navegador', { skip: !nav.rutaNavegador() && 'No se encontró Edge ni Chrome (variable NAVEGADOR)' }, () => {
  it(`las ${PANTALLAS.length} pantallas cargan sin errores, con el botón ☰ y respetando el modo del menú`, async () => {
    const page = await nav.pagina(e);
    const errores = [];
    page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(e.base) && !r.url().includes('/api/consultas/dni')) errores.push(`${r.status()} ${r.url().replace(e.base, '')}`); });
    await nav.login(page, e.base);
    await page.evaluate(() => localStorage.setItem('girlfit_menu_modo', 'iconos')); // cada pantalla debe respetarlo (tema.js)
    const accionesRotas = [];
    for (const p of PANTALLAS) {
      await page.goto(`${e.base}/${p}`, { waitUntil: 'networkidle2' });
      await nav.esperar(400);
      assert.ok(page.url().endsWith('/' + p), `${p}: redirigió a ${page.url()}`);
      assert.ok(await page.$('#btn-toggle-sidebar'), `${p}: falta el botón ☰`);
      assert.equal(await page.$eval('.sidebar', s => Math.round(s.getBoundingClientRect().width)), 80, `${p}: no respeta el modo "solo íconos"`);
      // Cada botón data-on-* debe apuntar a una función que exista (antes un onclick roto fallaba en silencio)
      const rotas = await page.evaluate(() => [...document.querySelectorAll('[data-on-click],[data-on-change],[data-on-input],[data-on-submit]')]
        .flatMap(el => ['click', 'change', 'input', 'submit'].map(t => el.getAttribute('data-on-' + t)).filter(Boolean))
        .filter(n => typeof n.split('.').reduce((o, k) => (o == null ? undefined : o[k]), window) !== 'function'));
      accionesRotas.push(...rotas.map(n => `${p}: ${n}`));
    }
    assert.deepEqual(accionesRotas, [], 'botones que llaman a funciones inexistentes');
    await page.evaluate(() => localStorage.removeItem('girlfit_menu_modo'));
    assert.deepEqual(page.erroresJS, [], 'errores de JavaScript');
    assert.deepEqual(errores, [], 'respuestas con error');
    await page.cerrar();
  });

  it('política CSP: el código inyectado no se ejecuta y los botones siguen funcionando', async () => {
    const page = await nav.pagina(e);
    await nav.login(page, e.base);
    const resp = await page.goto(e.base + '/dashboard', { waitUntil: 'networkidle2' });
    assert.match(resp.headers()['content-security-policy'] || '', /script-src 'self'/);
    // Simula un dato malicioso que llegara a la pantalla sin escapar: el navegador no ejecuta el atributo
    await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src="/no-existe.png" onerror="window.__xss = 1">'; document.body.appendChild(d); });
    await nav.esperar(600);
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'el onerror inyectado no corre');
    page.erroresJS.length = 0; // esa violación era la esperada
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.click('.card-enlace[data-args=\'["clientes"]\']')]);
    assert.ok(page.url().endsWith('/clientes'), 'la tarjeta del dashboard navega');
    await page.goto(e.base + '/rutinas', { waitUntil: 'networkidle2' });
    await page.type('#buscador-rutinas', 'zzz'); await nav.esperar(300); // antes fallaba por un \' en el oninput
    assert.deepEqual(page.erroresJS, []);
    const web = await page.goto(e.base + '/paginaweb/pages/index.html', { waitUntil: 'domcontentloaded' });
    assert.match(web.headers()['content-security-policy'] || '', /mercadopago/, 'la web pública tiene su propia política (permite Mercado Pago)');
    await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src="/no-existe.png" onerror="window.__xss = 1">'; document.body.appendChild(d); });
    await nav.esperar(600);
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'en la web tampoco corre un onerror inyectado');
    await page.cerrar();
  });

  it('URL fija: la barra muestra siempre /dashboard (sistema) y /web (página web)', async () => {
    process.env.URL_FIJA = 'true';
    process.env.PANEL_REACT = 'false'; // el marco de respaldo (el panel React tiene su propia prueba: panelReact.e2e.test.js)
    const page = await nav.pagina(e);
    const ruta = () => new URL(page.url()).pathname;
    const marco = async () => (await page.waitForSelector('#marco')).contentFrame();
    try {
      await nav.login(page, e.base);
      assert.equal(ruta(), '/dashboard');
      let m = await marco();
      await m.waitForSelector('.sidebar a[data-ir="/clientes"]');
      // Ningún enlace interno deja ver su ruta (barra de estado del navegador) y la pestaña no dice el módulo
      assert.equal(await m.$$eval('.sidebar a[href]', as => as.length), 0, 'enlaces del menú con href');
      assert.equal(await page.title(), 'GIRL FIT');
      // El menú va por grupos (acordeón): en el Dashboard "Clientas" empieza cerrado y se abre con un clic
      assert.equal(await m.$eval('.menu-grupo[data-grupo="Clientas"]', g => g.classList.contains('abierto')), false, 'grupos cerrados en el Dashboard');
      await m.click('.menu-grupo[data-grupo="Clientas"] .menu-grupo-titulo'); await nav.esperar(400);
      assert.equal(await m.$$eval('.menu-grupo.abierto', gs => gs.map(g => g.dataset.grupo).join()), 'Clientas');
      // El módulo nuevo se carga en un marco escondido y reemplaza al actual cuando ya está dibujado (marco.js)
      await m.click('.sidebar a[data-ir="/clientes"]');
      await page.waitForFunction(() => /\/clientes$/.test(document.getElementById('marco').contentWindow.location.pathname), { timeout: 15000 });
      m = await marco();
      await m.waitForSelector('#tabla-clientes');
      assert.equal(await m.$eval('.menu-grupo[data-grupo="Clientas"]', g => g.classList.contains('abierto')), true, 'se abre el grupo de la pantalla actual');
      assert.equal(ruta(), '/dashboard', 'cambiar de módulo no cambia la URL');
      assert.equal(await page.title(), 'GIRL FIT');
      assert.match(m.url(), /\/clientes$/);
      // F5 vuelve al mismo módulo
      await page.reload({ waitUntil: 'networkidle2' });
      m = await marco();
      await m.waitForSelector('#tabla-clientes');
      assert.equal(ruta(), '/dashboard');
      // Escribir una dirección directa abre ese módulo con la URL fija
      await page.goto(e.base + '/pagos', { waitUntil: 'networkidle2' });
      assert.equal(ruta(), '/dashboard');
      assert.match((await marco()).url(), /\/pagos$/);
      // Página web: /web
      await page.goto(e.base + '/paginaweb/pages/tienda.html', { waitUntil: 'networkidle2' });
      assert.equal(ruta(), '/web');
      const mw = await marco();
      assert.match(mw.url(), /tienda\.html$/);
      await mw.waitForSelector('.nav-gf a[data-ir]');
      assert.equal(await mw.$$eval('a[href]', as => as.filter(a => a.href.startsWith(location.origin)).length), 0, 'enlaces internos de la web con href');
      // Cerrar sesión dentro del marco lleva al login a pantalla completa
      await page.goto(e.base + '/dashboard', { waitUntil: 'networkidle2' });
      m = await marco();
      await m.waitForSelector('.gf-usuario-btn'); // menú del avatar (arriba a la derecha)
      await m.click('.gf-usuario-btn');
      await m.waitForSelector('[data-gf-usuario="salir"]', { visible: true });
      await m.click('[data-gf-usuario="salir"]');
      await page.waitForFunction(() => /login/.test(location.pathname), { timeout: 10000 });
      assert.ok(!(await page.$('#marco')), 'el login no queda dentro del marco');
      assert.deepEqual(page.erroresJS, []);
    } finally {
      delete process.env.PANEL_REACT;
      process.env.URL_FIJA = 'false';
      await page.cerrar();
    }
  });

  it('campos numéricos: no dejan escribir e, E, +, signos ni decimales de más', async () => {
    const page = await nav.pagina(e);
    await nav.login(page, e.base);
    await page.goto(e.base + '/productos', { waitUntil: 'networkidle2' });
    await page.evaluate(() => abrirModalCrearProducto());
    await page.waitForSelector('#prod_precio', { visible: true }); await nav.esperar(300);
    const escribir = async (id, texto) => {
      await page.$eval(id, x => { x.value = ''; x.focus(); });
      await page.keyboard.type(texto);
      return page.$eval(id, x => x.value);
    };
    assert.equal(await escribir('#prod_precio', '1e+-5.678'), '15.67', 'precio: sin e/+/- y con 2 decimales');
    assert.equal(await escribir('#prod_stock', '-1.5e3'), '153', 'stock: entero, sin signo ni punto');
    // Pegar texto con notación científica no entra
    await page.$eval('#prod_precio', x => { x.value = ''; x.focus(); });
    await page.evaluate(() => document.execCommand('insertText', false, '1e5'));
    assert.equal(await page.$eval('#prod_precio', x => x.value), '');
    // Latitud de una sede: acepta negativo y 6 decimales
    await page.goto(e.base + '/sedes', { waitUntil: 'networkidle2' });
    await page.evaluate(() => abrirSede());
    await page.waitForSelector('#sede_latitud', { visible: true }); await nav.esperar(300);
    assert.equal(await escribir('#sede_latitud', '-12.12345678e'), '-12.123456');
    assert.equal(await escribir('#sede_orden', '-7.5'), '75');
    // Campos de texto que solo aceptan ciertos caracteres (data-solo): RUC, teléfono y DNI/CE del apoderado
    await page.goto(e.base + '/configuracion', { waitUntil: 'networkidle2' });
    assert.equal(await escribir('#emp_ruc', 'aB-20e5.1+2'), '20512', 'RUC: solo dígitos');
    assert.equal(await escribir('#emp_tel', '+51 9a8b7-6e5'), '+51 987-65', 'teléfono: números, espacios, guion y +');
    await page.goto(e.base + '/inscripcion', { waitUntil: 'networkidle2' });
    await page.$eval('#bloque-apoderado', x => x.classList.remove('d-none'));
    assert.equal(await escribir('#apoderado_documento', 'ab-12.3 4c'), 'AB1234C', 'documento: letras y números en mayúsculas');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('menú lateral: fijo, solo íconos y oculto (aparece al acercar el mouse a la izquierda)', async () => {
    const page = await nav.pagina(e);
    await nav.login(page, e.base);
    await page.goto(e.base + '/clientes', { waitUntil: 'networkidle2' });
    const caja = () => page.$eval('.sidebar', s => { const r = s.getBoundingClientRect(); return { izq: Math.round(r.left), der: Math.round(r.right), ancho: Math.round(r.width) }; });
    assert.equal((await caja()).ancho, 260, 'fijo por defecto');
    await page.click('.menu-modos [data-modo="iconos"]'); await nav.esperar(400);
    assert.equal((await caja()).ancho, 80, 'solo íconos');
    await page.click('.menu-modos [data-modo="oculto"]'); await nav.esperar(400);
    assert.ok((await caja()).der <= 0, 'oculto');
    assert.ok(await page.$eval('.content', c => c.getBoundingClientRect().left) < 20, 'el contenido usa todo el ancho');
    await page.mouse.move(600, 400); await page.mouse.move(4, 400, { steps: 8 }); await nav.esperar(500);
    assert.equal((await caja()).izq, 0, 'aparece al acercar el mouse al borde');
    await page.mouse.move(900, 400, { steps: 8 }); await nav.esperar(800);
    assert.ok((await caja()).der <= 0, 'se esconde al alejarse');
    await page.reload({ waitUntil: 'networkidle2' });
    assert.ok((await caja()).der <= 0, 'el modo se recuerda al cambiar de pantalla');
    await page.click('#btn-toggle-sidebar'); await nav.esperar(400);
    assert.equal((await caja()).izq, 0, '☰ lo muestra en modo oculto');
    await page.evaluate(() => cambiarModoMenu('fijo'));
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('el menú de la recepcionista solo muestra sus módulos y oculta los grupos vacíos', async () => {
    const page = await nav.pagina(e);
    await nav.login(page, e.base, 'recepcion');
    await page.goto(e.base + '/inscripcion', { waitUntil: 'networkidle2' });
    await nav.esperar(800);
    const visibles = await page.$$eval('.sidebar a, .sidebar .text-uppercase', es => es.filter(x => x.offsetParent !== null).map(x => x.innerText.trim()));
    assert.ok(visibles.includes('Inscripción'));
    assert.ok(!visibles.includes('Pagos') && !visibles.includes('Auditoría'), visibles.join(', '));
    assert.ok(!visibles.some(t => /VENTAS Y CAJA|CONTROL/i.test(t)), 'no quedan subtítulos vacíos');
    await page.goto(e.base + '/auditoria', { waitUntil: 'networkidle2' });
    assert.ok(!page.url().endsWith('/auditoria'), 'una página sin permiso redirige');
    await page.cerrar();
  });

  it('Clientes: el formulario filtra y marca datos inválidos y no guarda', async () => {
    const page = await nav.pagina(e);
    await nav.login(page, e.base);
    await page.goto(e.base + '/clientes', { waitUntil: 'networkidle2' });
    await page.evaluate(() => bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCliente')).show());
    await page.waitForSelector('#modalCliente.show'); await nav.esperar(400);
    await page.type('#documento', '12ab34');
    assert.equal(await page.$eval('#documento', x => x.value), '1234', 'el DNI solo acepta números');
    await page.type('#telefono', '812345678'); await page.type('#correo', 'ana@correo');
    await page.click('#modalCliente button[type=submit]'); await nav.esperar(500);
    const marcados = await page.$$eval('#modalCliente .is-invalid', es => es.map(x => x.id));
    assert.ok(['documento', 'telefono', 'correo'].every(id => marcados.includes(id)), marcados.join(','));
    assert.ok(await page.$('#modalCliente.show'), 'con errores no se cierra ni guarda');
    await page.cerrar();
  });

  it('Clientes: se pagina de 25 en 25 y la búsqueda encuentra en todas las páginas', async () => {
    const creadas = [];
    for (let i = 0; i < 30; i++) creadas.push(await e.ctx.crearClienta());
    const page = await nav.pagina(e);
    await nav.login(page, e.base);
    await page.goto(e.base + '/clientes', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#paginacion-clientes button[data-pagina]');
    assert.equal(await page.$$eval('#tabla-clientes tr', t => t.length), 25, 'primera página con 25 filas');
    assert.match(await page.$eval('#paginacion-clientes', x => x.innerText), /Mostrando 1–25 de \d+/);
    await page.click('#paginacion-clientes button[data-pagina="2"]'); await nav.esperar(800);
    assert.match(await page.$eval('#paginacion-clientes', x => x.innerText), /Página 2 de/);
    // La clienta más antigua de las creadas está en otra página: la búsqueda va al servidor
    await page.type('#buscador-clientes', creadas[0].dni); await nav.esperar(1200);
    const filas = await page.$$eval('#tabla-clientes tr', t => t.map(r => r.innerText));
    assert.equal(filas.length, 1);
    assert.ok(filas[0].includes(creadas[0].dni));
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('en celular (390 px) ninguna pantalla se desborda y el menú se abre con ☰', async () => {
    const page = await nav.pagina(e);
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await nav.login(page, e.base);
    for (const p of ['dashboard', 'pagos', 'inscripcion', 'gestion_tienda', 'sedes']) {
      await page.goto(`${e.base}/${p}`, { waitUntil: 'networkidle2' });
      await nav.esperar(300);
      const { ancho, contenido } = await page.evaluate(() => ({ ancho: document.documentElement.clientWidth, contenido: document.documentElement.scrollWidth }));
      assert.ok(contenido <= ancho + 4, `${p}: contenido ${contenido}px en pantalla de ${ancho}px`);
    }
    await page.click('#btn-toggle-sidebar'); await nav.esperar(400);
    assert.equal(await page.$eval('.sidebar', s => Math.round(s.getBoundingClientRect().left)), 0, 'el menú se abre');
    await page.cerrar();
  });

  it('inscripción de una menor: exige al apoderado antes de registrar la huella', async () => {
    const page = await nav.pagina(e);
    await nav.login(page, e.base);
    await page.goto(e.base + '/inscripcion', { waitUntil: 'networkidle2' });
    assert.ok(await page.$$eval('.btn-biometria', bs => bs.every(b => b.disabled)), 'sin autorización no se captura biometría');
    const anio = new Date().getFullYear() - 15;
    await page.$eval('#fecha_nacimiento', (x, v) => { x.value = v; x.dispatchEvent(new Event('change')); }, `${anio}-03-10`);
    await nav.esperar(300);
    assert.ok(await page.$eval('#bloque-apoderado', x => !x.classList.contains('d-none')), 'una menor siempre necesita apoderado, aunque no autorice biometría');
    // Con fecha de menor el formulario pasa solo a "Menor de edad": celular y correo del menor opcionales, los del apoderado obligatorios
    assert.equal(await page.$eval('#tipo_menor', x => x.checked), true);
    assert.deepEqual(await page.$$eval('#telefono, #correo, #apoderado_correo, #apoderado_telefono', xs => xs.map(x => x.required)), [false, false, true, true]);
    await page.click('#consentimiento_biometrico'); await nav.esperar(300);
    assert.ok(await page.$eval('#bloque-apoderado', x => !x.classList.contains('d-none')), 'pide al apoderado');
    await page.click('.btn-biometria[data-on-click="iniciarRegistroHuella"]'); await nav.esperar(500);
    assert.match(await nav.textoAlerta(page), /padre, madre o tutor/);
    await page.evaluate(() => Swal.close()); await nav.esperar(300);

    const dni = String(78800000 + Math.floor(Math.random() * 99999));
    await page.type('#apoderado_nombres', 'Elena'); await page.type('#apoderado_apellidos', 'Prueba Mamani'); await page.type('#apoderado_documento', '41567899');
    await page.select('#apoderado_parentesco', 'Madre');
    await page.type('#apoderado_correo', `elena.${dni}@gmail.com`); await page.type('#apoderado_telefono', '912345678');
    await page.click('#aviso_ingreso_apoderado'); // autoriza el aviso con foto en cada ingreso
    await page.type('#documento', dni); await nav.esperar(1200); await page.evaluate(() => Swal.close()); await nav.esperar(300);
    await page.evaluate(() => ponerNombre('nombre', 'Menor Prueba', 'Navegador Quispe')); // nombres y apellidos (dos campos)
    await page.type('#telefono', '987654321'); await page.type('#correo', `menor.${dni}@gmail.com`); await page.type('#direccion', 'Av. Prueba 1');
    const tipo = await page.$eval('#membresia_tipo', s => [...s.options].find(o => o.value).value);
    await page.select('#membresia_tipo', tipo); await page.select('#metodo_pago', 'Efectivo');
    await nav.lectorHuellaVirtual(page); // lector de huellas virtual (como Windows Hello)
    await page.click('.btn-biometria[data-on-click="iniciarRegistroHuella"]');
    await nav.esperarTitulo(page, /Huella registrada|No se registró/);
    assert.match(await nav.textoAlerta(page), /Se asociará/);
    await page.click('.swal2-confirm'); await nav.esperar(400);
    // Términos: se envían al correo del apoderado con un código; él los lee en su celular y lo dicta
    assert.equal(await page.$eval('#correo_terminos', x => x.value), `elena.${dni}@gmail.com`, 'por defecto, al apoderado');
    await page.click('#btn-enviar-terminos');
    await page.waitForFunction(() => document.getElementById('estado-terminos').textContent.includes('Enviado'), { timeout: 8000 });
    await page.type('#codigo_terminos', '123456');
    await page.click('#formInscripcion button[type=submit]');
    await nav.esperarTitulo(page, /Inscripción Exitosa|Error/);
    assert.match(await nav.textoAlerta(page), /Inscripción Exitosa/);
    const [[k]] = await e.ctx.pool.query('SELECT k.es_menor, k.apoderado_parentesco FROM consentimientos_biometricos k JOIN clientes c ON c.id = k.cliente_id WHERE c.documento = ?', [dni]);
    assert.equal(k.es_menor, 1);
    assert.equal(k.apoderado_parentesco, 'Madre');
    const [[{ huellas }]] = await e.ctx.pool.query('SELECT COUNT(*) AS huellas FROM credenciales_huella_clientes h JOIN clientes c ON c.id = h.cliente_id WHERE c.documento = ?', [dni]);
    assert.equal(huellas, 1, 'la huella leída quedó guardada');
    const [[ap]] = await e.ctx.pool.query('SELECT apoderado_correo, aviso_ingreso_apoderado FROM clientes WHERE documento = ?', [dni]);
    assert.deepEqual([ap.apoderado_correo, ap.aviso_ingreso_apoderado], [`elena.${dni}@gmail.com`, 1]);
    const [[tm]] = await e.ctx.pool.query('SELECT terminos_medio FROM clientes WHERE documento = ?', [dni]);
    assert.equal(tm.terminos_medio, `Código al correo (elena.${dni}@gmail.com)`);
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('menú del avatar: Mi perfil sube la foto (se ve arriba al instante); con el turno abierto, Cerrar sesión ofrece marcar la salida', async () => {
    const os = require('os'), path = require('path'), fs = require('fs');
    const sharp = require('sharp');
    const archivo = path.join(os.tmpdir(), `girlfit-foto-${Date.now()}.png`);
    fs.writeFileSync(archivo, await sharp({ create: { width: 500, height: 600, channels: 3, background: '#d94f86' } }).png().toBuffer());
    const page = await nav.pagina(e);
    try {
      await nav.login(page, e.base, 'recepcion');
      await page.waitForSelector('.gf-usuario .gf-avatar span'); // sin foto: iniciales
      await page.waitForSelector('.gf-notif-btn'); // la campana se agrega al lado y mueve el avatar: esperar a que esté
      assert.equal(await page.$('.sidebar .cerrar-sesion'), null, 'Cerrar sesión ya no está en el menú lateral');
      await page.$eval('.gf-usuario-btn', b => b.click()); // clic directo: no depende de que el avatar haya dejado de moverse
      await page.waitForSelector('.gf-usuario-menu:not([hidden])');
      await page.$eval('[data-gf-usuario="perfil"]', b => b.click());
      await nav.esperarTitulo(page, /Mi perfil/, 30000); // el panel antiguo descarga SweetAlert del CDN al abrirla
      await page.waitForSelector('#mp-archivo');
      await (await page.$('#mp-archivo')).uploadFile(archivo);
      await page.waitForSelector('.mp-foto img', { timeout: 15000 });
      await page.waitForSelector('.gf-usuario-btn .gf-avatar img', { timeout: 5000 }); // el avatar de arriba cambia sin recargar
      assert.equal(await page.$('#mp-facial'), null, 'el personal ya no marca con la cámara');
      await page.click('.swal2-close');
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForSelector('.gf-usuario-btn .gf-avatar img'); // se recuerda al cambiar de pantalla
      // Turno abierto: el menú lo muestra y al cerrar sesión pregunta si termina el turno
      const [[yo]] = await e.ctx.pool.query('SELECT id FROM usuarios WHERE correo = ?', [require('../helpers/entorno').CREDENCIALES.recepcion.correo]);
      await e.ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
      await e.ctx.pool.query('INSERT INTO asistencias_personal (usuario_id, entrada) VALUES (?, GREATEST(CURDATE(), NOW() - INTERVAL 2 HOUR))', [yo.id]);
      await page.$eval('.gf-usuario-btn', b => b.click());
      await page.waitForSelector('[data-gf-usuario="turno"]:not([hidden])');
      assert.match(await page.$eval('.gf-usuario-turno', el => el.innerText), /En turno desde las/);
      await page.$eval('[data-gf-usuario="salir"]', b => b.click());
      await nav.esperarTitulo(page, /Terminas tu turno/);
      await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.click('.swal2-confirm')]);
      assert.match(page.url(), /login/);
      const [[t]] = await e.ctx.pool.query('SELECT salida FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
      assert.ok(t.salida, 'se marcó la salida al cerrar sesión');
      await e.ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
      assert.deepEqual(page.erroresJS, []);
    } finally {
      await e.ctx.pool.query("UPDATE usuarios SET foto = NULL WHERE correo = ?", [require('../helpers/entorno').CREDENCIALES.recepcion.correo]);
      fs.rmSync(archivo, { force: true });
      await page.cerrar();
    }
  });

  it('equipos autorizados en tiempo real: la lista de Configuración se actualiza sola y un equipo revocado sale del panel al instante', async () => {
    const page = await nav.pagina(e);
    const admin = await e.ctx.cliente().login('admin');
    try {
      await nav.login(page, e.base);
      await page.goto(e.base + '/configuracion', { waitUntil: 'networkidle2' });
      await page.waitForFunction(() => /laptop del gimnasio/.test((document.getElementById('eq-este') || {}).innerText || ''));
      await page.evaluate(() => { window.__sinRecargar = true; });

      // Otro administrador genera un código: aparece en la lista sin recargar
      const c = await admin.post('/api/equipos', { nombre: 'Tablet tiempo real' });
      await page.waitForFunction(() => /Tablet tiempo real/.test(document.getElementById('eq-tabla').innerText), { timeout: 10000 });

      // La tablet canjea el código desde fuera (por el túnel): pasa a "Activo" sola
      const r = await fetch(e.base + '/equipo', { method: 'POST', headers: { 'x-forwarded-for': '200.1.2.3', 'content-type': 'application/x-www-form-urlencoded' }, body: 'codigo=' + c.datos.codigo, redirect: 'manual' });
      const cookie = r.headers.getSetCookie().find(x => x.startsWith('gf_equipo=')).split(';')[0];
      await page.waitForFunction(() => /Tablet tiempo real\s*(\S.*\s*)?Activo/.test(document.getElementById('eq-tabla').innerText), { timeout: 10000 });
      assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'sin recargar la página');

      // La tablet tiene el panel abierto; al revocarla, sale sola
      const tablet = await nav.pagina(e);
      await tablet.setExtraHTTPHeaders({ 'x-forwarded-for': '200.1.2.3' });
      const [nombre, valor] = cookie.split('=');
      await tablet.setCookie({ name: nombre, value: valor, url: e.base });
      await nav.login(tablet, e.base, 'recepcion'); // inicia sesión desde la tablet autorizada
      await tablet.waitForSelector('.sidebar');
      assert.doesNotMatch(await tablet.evaluate(() => document.body.innerText), /no está autorizado/);
      await admin.del(`/api/equipos/${c.datos.id}`);
      await page.waitForFunction(() => /Tablet tiempo real\s*(\S.*\s*)?Revocado/.test(document.getElementById('eq-tabla').innerText), { timeout: 10000 });
      // Sin que la tablet haga nada, su pantalla cambia a "Este equipo no está autorizado"
      await tablet.waitForFunction(() => /Este equipo no está autorizado/.test(document.body.innerText), { timeout: 15000 });
      await tablet.cerrar();
      assert.deepEqual(page.erroresJS, []);
    } finally {
      await page.cerrar();
    }
  });

  it('centro de notificaciones: un aviso nuevo aparece en la campana sin recargar y lleva a su pantalla', async () => {
    const page = await nav.pagina(e);
    const notif = require('../../src/services/notificacionesService');
    const marca = `e2e-${Date.now()}`;
    try {
      await nav.login(page, e.base);
      await page.goto(e.base + '/dashboard', { waitUntil: 'networkidle2' });
      await page.waitForSelector('.gf-notif-btn');
      await page.evaluate(() => fetch('/api/notificaciones/leidas', { method: 'POST' }));
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForSelector('.gf-notif-btn');
      await page.evaluate(() => { window.__sinRecargar = true; });
      await notif.crear({ tipo: 'pedido', titulo: `Pedido web por recoger: Prueba ${marca}`, detalle: 'S/ 45.00', enlace: '/historial_ventas', opcion: 'historial_ventas', clave: marca });
      await page.waitForFunction(() => { const c = document.querySelector('.gf-notif-cuenta'); return c && !c.hidden && c.textContent === '1'; }, { timeout: 10000 });
      assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'sin recargar');
      await page.click('.gf-notif-btn');
      await page.waitForSelector('.gf-notif-panel:not([hidden]) .gf-notif-item.nueva');
      assert.match(await page.$eval('.gf-notif-item', el => el.innerText), new RegExp(`Prueba ${marca}`));
      await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.click('.gf-notif-item')]);
      assert.match(page.url(), /historial_ventas/);
      await page.waitForSelector('.gf-notif-btn');
      await page.waitForFunction(() => document.querySelector('.gf-notif-cuenta').hidden, { timeout: 10000 }); // quedó leída
      assert.deepEqual(page.erroresJS, []);
    } finally {
      await e.ctx.pool.query('UPDATE notificaciones SET eliminado_en = NOW() WHERE clave = ?', [marca]);
      await page.cerrar();
    }
  });
});
