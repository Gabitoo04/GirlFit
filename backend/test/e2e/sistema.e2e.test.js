// Pruebas en el navegador del sistema interno: todas las pantallas, menú por permisos,
// validaciones de formularios, vista celular e inscripción con autorización de una menor.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const nav = require('./navegador');

const PANTALLAS = ['dashboard', 'inscripcion', 'clientes', 'membresias', 'asistencia_live', 'asistencias', 'rutinas',
  'pagos', 'productos', 'historial_ventas', 'caja', 'gestion_tienda', 'sedes', 'entrenadoras', 'reportes', 'auditoria',
  'usuarios', 'perfiles', 'configuracion'];

let e;
before(async () => { e = await nav.preparar(); });
after(() => nav.cerrar(e));

describe('Sistema interno en el navegador', { skip: !nav.rutaNavegador() && 'No se encontró Edge ni Chrome (variable NAVEGADOR)' }, () => {
  it('las 19 pantallas cargan sin errores de JavaScript ni respuestas de error', async () => {
    const page = await nav.pagina(e);
    const errores = [];
    page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(e.base) && !r.url().includes('/api/consultas/dni')) errores.push(`${r.status()} ${r.url().replace(e.base, '')}`); });
    await nav.login(page, e.base);
    for (const p of PANTALLAS) {
      await page.goto(`${e.base}/${p}`, { waitUntil: 'networkidle2' });
      await nav.esperar(400);
      assert.ok(page.url().endsWith('/' + p), `${p}: redirigió a ${page.url()}`);
    }
    assert.deepEqual(page.erroresJS, [], 'errores de JavaScript');
    assert.deepEqual(errores, [], 'respuestas con error');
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
    await page.click('#consentimiento_biometrico'); await nav.esperar(300);
    assert.ok(await page.$eval('#bloque-apoderado', x => !x.classList.contains('d-none')), 'pide al apoderado');
    await page.click('.btn-biometria[onclick^="iniciarRegistroHuella"]'); await nav.esperar(500);
    assert.match(await nav.textoAlerta(page), /padre, madre o tutor/);
    await page.evaluate(() => Swal.close()); await nav.esperar(300);

    const dni = String(78800000 + Math.floor(Math.random() * 99999));
    await page.type('#apoderado_nombre', 'Elena Prueba Mamani'); await page.type('#apoderado_documento', '41567899');
    await page.select('#apoderado_parentesco', 'Madre');
    await page.type('#documento', dni); await nav.esperar(1200); await page.evaluate(() => Swal.close()); await nav.esperar(300);
    await page.$eval('#nombre', x => { x.value = 'Menor Prueba Navegador'; });
    await page.type('#telefono', '987654321'); await page.type('#correo', `menor.${dni}@gmail.com`); await page.type('#direccion', 'Av. Prueba 1');
    const tipo = await page.$eval('#membresia_tipo', s => [...s.options].find(o => o.value).value);
    await page.select('#membresia_tipo', tipo); await page.select('#metodo_pago', 'Efectivo');
    await page.click('.btn-biometria[onclick^="iniciarRegistroHuella"]');
    await page.waitForSelector('.swal2-confirm'); await page.click('.swal2-confirm');
    await nav.esperarTitulo(page, /Huella Capturada/);
    await page.click('.swal2-confirm'); await nav.esperar(400);
    await page.click('#formInscripcion button[type=submit]');
    await nav.esperarTitulo(page, /Inscripción Exitosa|Error/);
    assert.match(await nav.textoAlerta(page), /Inscripción Exitosa/);
    const [[k]] = await e.ctx.pool.query('SELECT k.es_menor, k.apoderado_parentesco FROM consentimientos_biometricos k JOIN clientes c ON c.id = k.cliente_id WHERE c.documento = ?', [dni]);
    assert.equal(k.es_menor, 1);
    assert.equal(k.apoderado_parentesco, 'Madre');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });
});
