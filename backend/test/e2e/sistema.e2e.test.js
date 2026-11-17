// Pruebas en el navegador del sistema interno que no son de un solo módulo: seguridad (CSP), URL fija de la web,
// paginación de Clientes e inscripción de una menor con huella. Los demás flujos del panel están en
// panelReact.e2e.test.js y panelReact.flujos.e2e.test.js.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const nav = require('./navegador');

let e;
before(async () => { e = await nav.preparar(); });
after(() => nav.cerrar(e));

// Escribir en un campo de React (fecha, etc.): se usa el "setter" nativo para que React vea el cambio
const ponerValor = (page, selector, valor) => page.$eval(selector, (x, v) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(x, v);
  x.dispatchEvent(new Event('input', { bubbles: true }));
  x.dispatchEvent(new Event('change', { bubbles: true }));
}, valor);
// Cierra el aviso solo si hay uno a la vista (el DNI ya no se consulta solo: ya no sale el aviso de RENIEC al escribirlo)
const cerrarAviso = async (page) => { const b = await page.$('.swal2-popup:not(.swal2-toast) .swal2-confirm'); if (b && await b.isVisible()) { await b.click(); await nav.esperar(300); } };

describe('Sistema interno en el navegador', { skip: !nav.rutaNavegador() && 'No se encontró Edge ni Chrome (variable NAVEGADOR)' }, () => {
  it('política CSP: el código inyectado no se ejecuta, ni en el panel ni en la web', async () => {
    const page = await nav.pagina(e);
    try {
      await nav.login(page, e.base);
      const resp = await page.goto(e.base + '/dashboard', { waitUntil: 'domcontentloaded' });
      assert.match(resp.headers()['content-security-policy'] || '', /script-src 'self'/);
      await page.waitForSelector('nav.sidebar');
      // Simula un dato malicioso que llegara a la pantalla sin escapar: el navegador no ejecuta el atributo
      await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src="/no-existe.png" onerror="window.__xss = 1">'; document.body.appendChild(d); });
      await nav.esperar(600);
      assert.equal(await page.evaluate(() => window.__xss), undefined, 'el onerror inyectado no corre');
      const web = await page.goto(e.base + '/paginaweb/pages/index.html', { waitUntil: 'domcontentloaded' });
      assert.match(web.headers()['content-security-policy'] || '', /mercadopago/, 'la web pública tiene su propia política (permite Mercado Pago)');
      await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src="/no-existe.png" onerror="window.__xss = 1">'; document.body.appendChild(d); });
      await nav.esperar(600);
      assert.equal(await page.evaluate(() => window.__xss), undefined, 'en la web tampoco corre un onerror inyectado');
    } finally { await page.cerrar(); }
  });

  it('URL fija: una dirección directa del sistema queda en /dashboard y la web en /web; el panel antiguo ya no existe', async () => {
    process.env.URL_FIJA = 'true';
    const page = await nav.pagina(e);
    const ruta = () => new URL(page.url()).pathname;
    try {
      await nav.login(page, e.base);
      // Escribir una dirección directa abre ese módulo con la URL fija
      await page.goto(e.base + '/pagos', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => (document.querySelector('nav.sidebar a.active') || {}).textContent?.trim() === 'Ventas', { timeout: 15000 }); // Pagos va dentro de Ventas
      assert.equal(ruta(), '/dashboard');
      assert.equal(await page.title(), 'GIRL FIT');
      // Página web: /web, dentro del marco y sin enlaces internos a la vista
      await page.goto(e.base + '/paginaweb/pages/tienda.html', { waitUntil: 'networkidle2' });
      assert.equal(ruta(), '/web');
      const mw = await (await page.waitForSelector('#marco')).contentFrame();
      assert.match(mw.url(), /tienda\.html$/);
      await mw.waitForSelector('.nav-gf a[data-ir]');
      assert.equal(await mw.$$eval('a[href]', as => as.filter(a => a.href.startsWith(location.origin)).length), 0, 'enlaces internos de la web con href');
      // Los archivos del panel antiguo ya no se entregan
      for (const viejo of ['/js/common.js', '/css/style-common.css', '/js/tema.js', '/views/clientes.html']) {
        const r = await page.goto(e.base + viejo, { waitUntil: 'domcontentloaded' });
        assert.equal(r.status(), 404, `${viejo} -> ${r.status()}`);
      }
      assert.deepEqual(page.erroresJS, []);
    } finally {
      process.env.URL_FIJA = 'false';
      await page.cerrar();
    }
  });

  it('Clientes: se pagina de 10 en 10 y la búsqueda encuentra en todas las páginas', async () => {
    const creadas = [];
    for (let i = 0; i < 12; i++) creadas.push(await e.ctx.crearClienta());
    const page = await nav.pagina(e);
    try {
      await nav.login(page, e.base);
      await page.goto(e.base + '/clientes', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#paginacion-clientes button');
      assert.equal(await page.$$eval('#tabla-clientes tr', t => t.length), 10, 'primera página con 10 filas');
      assert.match(await page.$eval('#paginacion-clientes', x => x.innerText), /Mostrando 1–10 de \d+/);
      await page.evaluate(() => [...document.querySelectorAll('#paginacion-clientes button')].find(b => b.textContent.includes('Siguiente')).click());
      await page.waitForFunction(() => /Página 2 de/.test(document.getElementById('paginacion-clientes').innerText), { timeout: 10000 });
      // La clienta más antigua de las creadas está en otra página: la búsqueda va al servidor
      await page.type('#buscador-clientes', creadas[0].dni);
      await page.waitForFunction(() => document.querySelectorAll('#tabla-clientes tr').length === 1, { timeout: 10000 });
      assert.ok((await page.$eval('#tabla-clientes tr', r => r.innerText)).includes(creadas[0].dni));
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('inscripción de una menor en 4 pasos: exige al apoderado antes de seguir y registra la huella', async () => {
    const page = await nav.pagina(e);
    const continuar = async () => { await page.click('#btn-continuar'); await nav.esperar(300); };
    const pasoVisible = (id) => page.$eval(id, x => !x.classList.contains('d-none'));
    try {
      await nav.login(page, e.base);
      await page.goto(e.base + '/inscripcion', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#formInscripcion');
      assert.ok(await page.$$eval('.btn-biometria', bs => bs.length > 0 && bs.every(b => b.disabled)), 'sin autorización no se captura biometría');
      // Paso 1: datos. Con fecha de menor aparece el apoderado (aunque no autorice biometría)
      const anio = new Date().getFullYear() - 15;
      await ponerValor(page, '#fecha_nacimiento', `${anio}-03-10`);
      await nav.esperar(300);
      assert.ok(await page.$eval('#bloque-apoderado', x => !x.classList.contains('d-none')), 'una menor siempre necesita apoderado');
      const dni = String(78800000 + Math.floor(Math.random() * 99999));
      await page.type('#documento', dni); await nav.esperar(1500); await cerrarAviso(page);
      await page.type('#nombres', 'Menor Prueba'); await page.type('#apellidos', 'Navegador Quispe');
      await page.type('#telefono', '987654321'); await page.type('#correo', `menor.${dni}@gmail.com`); await page.type('#direccion', 'Av. Prueba 1');
      await continuar();
      assert.match(await page.$eval('#falta-inscripcion', x => x.textContent), /padre, madre o tutor/, 'sin apoderado no pasa al paso 2');
      assert.ok(await pasoVisible('#paso-datos'));
      await page.type('#apoderado_nombres', 'Elena'); await page.type('#apoderado_apellidos', 'Prueba Mamani'); await page.type('#apoderado_documento', '41567899');
      await page.select('#apoderado_parentesco', 'Madre');
      await page.type('#apoderado_correo', `elena.${dni}@gmail.com`); await page.type('#apoderado_telefono', '912345678');
      await page.click('#aviso_ingreso_apoderado'); // autoriza el aviso con foto en cada ingreso
      await continuar();
      // Paso 2: membresía y pago (tarjetas y botones)
      assert.ok(await pasoVisible('#paso-pago'), 'pasó al paso 2');
      await continuar();
      assert.match(await page.$eval('#falta-inscripcion', x => x.textContent), /membresía/);
      await page.click('#membresia_tipo [data-plan]'); await page.click('#metodo_pago [data-metodo="Efectivo"]');
      await continuar();
      // Paso 3: términos al correo del apoderado con un código; él los lee en su celular y lo dicta
      assert.ok(await pasoVisible('#bloque-terminos'), 'pasó al paso 3');
      assert.equal(await page.$eval('#correo_terminos', x => x.value), `elena.${dni}@gmail.com`, 'por defecto, al apoderado');
      await page.click('#btn-enviar-terminos');
      await page.waitForFunction(() => document.getElementById('estado-terminos').textContent.includes('Enviado'), { timeout: 8000 });
      await page.type('#codigo_terminos', '123456');
      await continuar();
      // Paso 4: biometría con autorización
      assert.ok(await pasoVisible('#paso-biometria'), 'pasó al paso 4');
      await page.click('#consentimiento_biometrico'); await nav.esperar(300);
      await nav.lectorHuellaVirtual(page); // lector de huellas virtual (como Windows Hello)
      await page.evaluate(() => [...document.querySelectorAll('.btn-biometria')].find(b => /huella/i.test(b.textContent)).click());
      await nav.esperarTitulo(page, /Huella registrada|No se registró/);
      assert.match(await nav.textoAlerta(page), /Se asociará/);
      await cerrarAviso(page);
      await continuar();
      await page.waitForSelector('#inscripcion-lista', { timeout: 15000 });
      assert.match(await page.$eval('#inscripcion-lista', x => x.textContent), /Inscripción lista/);
      const [[k]] = await e.ctx.pool.query('SELECT k.es_menor, k.apoderado_parentesco FROM consentimientos_biometricos k JOIN clientes c ON c.id = k.cliente_id WHERE c.documento = ?', [dni]);
      assert.equal(k.es_menor, 1);
      assert.equal(k.apoderado_parentesco, 'Madre');
      const [[{ huellas }]] = await e.ctx.pool.query('SELECT COUNT(*) AS huellas FROM credenciales_huella_clientes h JOIN clientes c ON c.id = h.cliente_id WHERE c.documento = ?', [dni]);
      assert.equal(huellas, 1, 'la huella leída quedó guardada');
      const [[ap]] = await e.ctx.pool.query('SELECT apoderado_correo, aviso_ingreso_apoderado, terminos_medio FROM clientes WHERE documento = ?', [dni]);
      assert.deepEqual([ap.apoderado_correo, ap.aviso_ingreso_apoderado], [`elena.${dni}@gmail.com`, 1]);
      assert.equal(ap.terminos_medio, `Código al correo (elena.${dni}@gmail.com)`);
      // "Inscribir otra" vuelve al paso 1 vacío
      await page.click('#btn-inscribir-otra');
      await page.waitForSelector('#documento');
      assert.equal(await page.$eval('#documento', x => x.value), '');
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('turno con huella: se registra en Usuarios (con su autorización) y marca en Asistencias', async () => {
    const dni = String(76900000 + Math.floor(Math.random() * 99999));
    const hash = await require('bcryptjs').hash('ClaveTurno2026', 4);
    const [r] = await e.ctx.pool.query(
      "INSERT INTO usuarios (nombre, correo, password_hash, perfil, dni, contrato_planta) VALUES ('Entrenadora Navegador Paz', ?, ?, 'Entrenadora', ?, 1)",
      [`turno.${dni}@gmail.com`, hash, dni]);
    const page = await nav.pagina(e);
    try {
      await nav.login(page, e.base);
      await nav.lectorHuellaVirtual(page);
      await page.goto(e.base + '/usuarios', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => [...document.querySelectorAll('#tabla-usuarios .usu-tarjeta')].some(t => t.textContent.includes('Entrenadora Navegador Paz')));
      await page.evaluate(() => [...document.querySelectorAll('#tabla-usuarios .usu-tarjeta')].find(t => t.textContent.includes('Entrenadora Navegador Paz')).querySelector('.acciones-mas').click());
      await nav.esperar(300);
      await page.evaluate(() => [...document.querySelectorAll('.dropdown-menu.show .dropdown-item')].find(b => /Registrar huella/.test(b.textContent)).click());
      await page.waitForSelector('.swal2-confirm');
      await page.click('.swal2-confirm'); // sin marcar la autorización no deja seguir
      await nav.esperar(300);
      assert.match(await nav.textoAlerta(page), /Necesitas su autorización/);
      await page.click('#swal2-checkbox');
      await page.click('.swal2-confirm');
      await nav.esperarTitulo(page, /Huella registrada|No se registró/);
      assert.match(await nav.textoAlerta(page), /Huella registrada/);
      await cerrarAviso(page);
      await page.waitForFunction(() => [...document.querySelectorAll('#tabla-usuarios .usu-tarjeta')].find(t => t.textContent.includes('Entrenadora Navegador Paz')).querySelector('.usu-huella.si'), { timeout: 8000 });

      // En recepción: pone el dedo y elige "Vengo a trabajar"
      await page.goto(e.base + '/asistencias', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#formAsistencia');
      await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /Marcar con huella/.test(b.textContent)).click());
      await nav.esperarTitulo(page, /Entrenadora Navegador Paz/);
      assert.match(await nav.textoAlerta(page), /Vengo a trabajar.*Vengo a entrenar/);
      await page.click('.swal2-confirm');
      await nav.esperarTitulo(page, /Listo|Atención/);
      assert.match(await nav.textoAlerta(page), /turno iniciado/);
      const [[t]] = await e.ctx.pool.query('SELECT tipo, metodo, salida FROM asistencias_personal WHERE usuario_id = ?', [r.insertId]);
      assert.deepEqual([t.tipo, t.metodo, t.salida], ['Turno', 'Huella', null]);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });
});
