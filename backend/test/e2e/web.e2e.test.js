// Pruebas en el navegador de la página web pública: membresías, sedes, tienda con verificación de correo
// y pago (pasarela simulada, datos escritos a mano), y la entrega del pedido en el sistema.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const nav = require('./navegador');

let e, admin;
before(async () => {
  e = await nav.preparar();
  if (e) admin = await e.ctx.cliente().login('admin');
});
after(() => nav.cerrar(e));

// Formulario de pago del simulador: se escribe la tarjeta como lo haría una clienta
async function pagarConTarjeta(page) {
  await page.waitForSelector('.swal2-popup.swal2-show #po_numero', { timeout: 10000 }); await nav.esperar(400);
  assert.match(await nav.textoAlerta(page), /Entorno de pruebas/);
  assert.equal(await page.$('.po-tarjeta'), null, 'no se muestran las tarjetas de prueba');
  await page.type('#po_numero', '4111111111111111');
  await page.type('#po_venc', `12${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`);
  await page.type('#po_cvv', '123');
  await page.click('.swal2-confirm');
}

// Mi cuenta: le deja creada la contraseña (Clave1234) y entra desde la pantalla de ingreso
async function entrarWeb(page, s) {
  await e.ctx.entrarMiCuenta(e.ctx.cliente(), s.dni);
  await page.type('#mcUsuario', s.dni); await page.type('#mcClave', 'Clave1234'); await page.click('#mcEntrar');
}

async function verificarCorreo(page) {
  await nav.esperarTitulo(page, /Verifica tu correo/);
  await page.type('.swal2-input', '123456'); // código fijo de las pruebas
  await page.click('.swal2-confirm');
}

describe('Página web en el navegador', { skip: !nav.rutaNavegador() && 'No se encontró Edge ni Chrome (variable NAVEGADOR)' }, () => {
  it('el menú dice "Membresías" (no "Planes") y la página muestra el catálogo del sistema', async () => {
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/index.html', { waitUntil: 'networkidle2' });
    const menu = await page.$$eval('.nav-gf .nav-link', as => as.map(a => a.innerText.trim()));
    assert.ok(menu.includes('Membresías') && !menu.includes('Planes'), menu.join(', '));
    await page.goto(e.base + '/paginaweb/pages/planes.html', { waitUntil: 'networkidle2' });
    assert.ok(page.url().endsWith('/membresias.html'), 'el enlace antiguo redirige');
    await page.waitForSelector('#planesGrid .plan-card');
    const [catalogo] = await e.ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo'");
    // El título es corto ("3 meses"); el nombre completo del catálogo va en la tarjeta (y debajo del título)
    const enWeb = await page.$$eval('#planesGrid .plan-card', es => es.map(x => x.dataset.nombre));
    assert.deepEqual(enWeb.sort(), catalogo.map(c => c.nombre).sort());
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('la barra cambia de sección sin recargar la página y sin duplicar los botones', async () => {
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/index.html', { waitUntil: 'networkidle2' });
    await page.evaluate(() => { window.__sinRecargar = true; });
    const ir = async (seccion) => {
      await page.evaluate((s) => [...document.querySelectorAll('.navbar-gf [data-ir]')].find(a => a.dataset.ir.endsWith('/' + s + '.html')).click(), seccion);
      await page.waitForFunction((s) => location.pathname.endsWith('/' + s + '.html'), {}, seccion);
    };
    for (const s of ['membresias', 'tienda', 'entrenadoras', 'membresias']) await ir(s);
    await page.waitForSelector('#planesGrid .plan-card');
    const estado = await page.evaluate(() => ({
      sinRecargar: window.__sinRecargar, barras: document.querySelectorAll('.navbar-gf').length,
      activo: document.querySelector('.navbar-gf .nav-link.active').innerText.trim(), titulo: document.title,
      estilos: [...document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href.includes('tienda.css'))
    }));
    assert.deepEqual(estado, { sinRecargar: true, barras: 1, activo: 'Membresías', titulo: 'GIRL FIT | Membresías', estilos: false });
    const veces = await page.evaluate(() => { let n = 0; window.GirlfitWeb.inscribir = () => { n++; }; document.querySelector('[data-web="inscribir"]').click(); return n; });
    assert.equal(veces, 1, 'el botón de la sección visitada dos veces actúa una sola vez');
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => location.pathname.endsWith('/entrenadoras.html'));
    assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'Atrás tampoco recarga');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('una sede creada en el sistema aparece en Locales', async () => {
    const r = await admin.post('/api/sedes', { nombre: 'Sede Navegador', direccion: 'Av. Prueba 999', latitud: -12.1, longitud: -77.0 });
    assert.equal(r.status, 201);
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/locales.html', { waitUntil: 'domcontentloaded', timeout: 60000 }); // el mapa sigue bajando imágenes: la red nunca queda quieta
    await nav.esperar(800);
    const sedes = await page.$$eval('#localesGrid h5', es => es.map(x => x.innerText));
    assert.ok(sedes.includes('Sede Navegador'), sedes.join(', '));
    await page.cerrar();
  });

  it('inscripción web: verifica el correo, paga y crea la membresía vinculada al catálogo', async () => {
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/membresias.html', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#planesGrid .plan-card button.btn-plan');
    await page.click('#planesGrid .plan-card button.btn-plan');
    await page.waitForSelector('#w_dni');
    const dni = String(78900000 + Math.floor(Math.random() * 99999));
    await page.type('#w_dni', dni); await page.type('#w_nombres', 'Socia'); await page.type('#w_apellidos', 'Navegador Ríos'); await page.type('#w_cel', '912345678');
    await page.type('#w_correo', `socia.${dni}@gmail.com`);
    await page.$eval('#w_nac', x => { x.value = '1996-04-20'; }); // fecha obligatoria (las menores se inscriben en la sede)
    await nav.aceptarTerminosWeb(page); // ventana de términos: leer hasta el final y aceptar
    await page.click('.swal2-confirm');
    await verificarCorreo(page);
    await pagarConTarjeta(page);
    await nav.esperarTitulo(page, /Bienvenida|No se pudo/);
    assert.match(await nav.textoAlerta(page), /Bienvenida.*NV-\d{6}/);
    const [[m]] = await e.ctx.pool.query('SELECT cm.catalogo_id, c.correo_verificado FROM clientes c JOIN clientes_membresias cm ON cm.cliente_id = c.id WHERE c.documento = ?', [dni]);
    assert.ok(m.catalogo_id, 'membresía vinculada al catálogo');
    assert.equal(m.correo_verificado, 1);
    await page.cerrar();
  });

  it('tienda: compra con verificación de correo y recepción entrega el pedido', async () => {
    // Pedidos web que dejaron corridas anteriores en la base de pruebas: la tabla del panel va por páginas (del más
    // antiguo al más nuevo) y el pedido nuevo quedaba en la página 2
    await e.ctx.pool.query("UPDATE ventas SET entrega = 'Entregado', entregado_en = NOW() - INTERVAL 30 DAY WHERE entrega IN ('Por recoger', 'Por enviar', 'En camino')");
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/tienda.html', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#productosGrid .btn-agregar');
    await page.click('#productosGrid .btn-agregar'); await nav.esperar(2200);
    await page.click('.btn-carrito-flotante');
    await nav.esperarTitulo(page, /carrito/); await page.click('.swal2-confirm');
    await page.waitForSelector('#w_nombres');
    const dni = String(79000000 + Math.floor(Math.random() * 99999));
    await page.type('#w_dni', dni); await page.type('#w_nombres', 'Compradora'); await page.type('#w_apellidos', 'Navegador Paz'); await page.type('#w_cel', '923456789');
    await page.type('#w_correo', `compra.${dni}@gmail.com`);
    await page.click('.swal2-confirm');
    await verificarCorreo(page);
    await pagarConTarjeta(page);
    await nav.esperarTitulo(page, /Pedido confirmado|No se pudo/);
    const nv = ((await nav.textoAlerta(page)).match(/NV-\d{6}/) || [])[0];
    assert.ok(nv, 'pedido con nota de venta');
    await page.cerrar();

    const staff = await nav.pagina(e);
    await nav.login(staff, e.base);
    await staff.goto(e.base + '/tienda_online', { waitUntil: 'domcontentloaded' });
    await staff.waitForFunction((nv) => [...document.querySelectorAll('#tabla-pedidos-web tr')].some(r => r.innerText.includes(nv)), { timeout: 15000 }, nv);
    const fila = await staff.$$eval('#tabla-pedidos-web tr', (t, nv) => (t.find(r => r.innerText.includes(nv)) || {}).innerText || '', nv);
    assert.match(fila, /Por recoger/);
    // Clic real en "Entregar" de la fila del pedido (panel React)
    const hizoClic = await staff.$$eval('#tabla-pedidos-web tr', (t, nv) => { const r = t.find(x => x.innerText.includes(nv)); const b = r && [...r.querySelectorAll('button')].find(x => x.textContent.includes('Entregar')); if (b) b.click(); return !!b; }, nv);
    assert.ok(hizoClic, 'botón Entregar en la fila del pedido');
    await staff.waitForSelector('.swal2-confirm'); await staff.click('.swal2-confirm');
    await staff.waitForFunction((nv) => [...document.querySelectorAll('#tabla-pedidos-web tr')].some(r => r.innerText.includes(nv) && /Entregado/.test(r.innerText)), { timeout: 10000 }, nv);
    const despues = await staff.$$eval('#tabla-pedidos-web tr', (t, nv) => (t.find(r => r.innerText.includes(nv)) || {}).innerText || '', nv);
    assert.match(despues, /Entregado/);
    assert.deepEqual(staff.erroresJS, []);
    await staff.cerrar();
  });

  it('Libro de Reclamaciones: DNI, celular y monto solo aceptan lo que corresponde', async () => {
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/reclamaciones.html', { waitUntil: 'networkidle2' });
    const escribir = async (id, texto) => {
      await page.$eval(id, x => { x.value = ''; x.focus(); });
      await page.keyboard.type(texto);
      return page.$eval(id, x => x.value);
    };
    assert.equal(await escribir('#r_documento', 'a1-2e3.45678+9'), '12345678', 'DNI: solo 8 dígitos');
    assert.equal(await escribir('#r_telefono', '9a8-7e6 5432+1'), '987654321', 'celular: solo 9 dígitos');
    // La coma cuenta como punto decimal (antes se borraba y 12,5 se volvía 125)
    assert.equal(await escribir('#r_monto', '-1e2,5.678'), '12.56', 'monto: sin signos ni e, coma decimal, 2 decimales');
    await page.select('#r_doc_tipo', 'CE');
    assert.equal(await escribir('#r_documento', 'ce-00 12x'), 'CE0012X', 'carné de extranjería: letras y números');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('tiempo real: lo que cambia el administrador aparece en la web abierta sin recargar', async () => {
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/membresias.html', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#planesGrid .plan-card');
    await page.waitForFunction(() => window.io && document.querySelector('script[src="/socket.io/socket.io.js"]'), { timeout: 8000 });
    await nav.esperar(800); // conexión del WebSocket
    await page.evaluate(() => { window.__sinRecargar = true; });
    const [[plan]] = await e.ctx.pool.query("SELECT id, nombre, precio, duracion_dias, beneficios FROM membresias WHERE estado = 'Activo' ORDER BY id LIMIT 1");
    const nuevo = Number(plan.precio) + 7;
    try {
      const r = await admin.put(`/api/catalogo/${plan.id}`, { nombre: plan.nombre, precio: nuevo, duracion_dias: plan.duracion_dias, beneficios: plan.beneficios, estado: 'Activo' });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      await page.waitForFunction((n) => [...document.querySelectorAll('#planesGrid .plan-price')].some(x => x.textContent.includes(n)), { timeout: 8000 }, nuevo.toFixed(2));
      assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'la página no se recargó');
    } finally {
      await e.ctx.pool.query('UPDATE membresias SET precio = ? WHERE id = ?', [plan.precio, plan.id]);
    }
    // Una sede nueva aparece en Locales mientras la página está abierta
    await page.goto(e.base + '/paginaweb/pages/locales.html', { waitUntil: 'networkidle2' });
    await nav.esperarTiempoReal(page);
    await page.evaluate(() => { window.__sinRecargar = true; });
    const sede = await admin.post('/api/sedes', { nombre: 'Sede Tiempo Real', direccion: 'Av. En Vivo 123', latitud: -12.05, longitud: -77.04 });
    assert.equal(sede.status, 201);
    await page.waitForFunction(() => [...document.querySelectorAll('#localesGrid h5')].some(x => x.innerText === 'Sede Tiempo Real'), { timeout: 8000 });
    assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'la página no se recargó');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('Mi cuenta: cada ejercicio de la rutina abre su guía con fotos, pasos y mapa del cuerpo', async () => {
    const s = await e.ctx.crearClienta({ conMembresia: true });
    const correo = `guia.${s.dni}@prueba.com`;
    await e.ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + s.dni, s.id]);
    const ejercicios = JSON.stringify([{ diaSemana: 1, musculos: [{ nombre: 'Glúteos', ejercicios: ['Sentadilla con barra'] }] }]);
    const [rut] = await e.ctx.pool.query("INSERT INTO rutinas (nombre, dias_semana, grupos_musculares, ejercicios, estado) VALUES ('Rutina Guía Web', 'Lunes', 'Piernas', ?, 'Activa')", [ejercicios]);
    await e.ctx.pool.query('INSERT INTO cliente_rutinas (cliente_id, rutina_id, desde) VALUES (?, ?, CURDATE())', [s.id, rut.insertId]);
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    await entrarWeb(page, s);
    await page.waitForSelector('#mcPanel:not(.d-none)', { timeout: 8000 });
    await page.click('#mcTabs [data-tab="entrenar"]'); // Mi cuenta va por pestañas
    await page.$eval('.mc-dia', d => { d.open = true; });
    await page.click('.mc-ejercicio[data-ejercicio="Sentadilla con barra"]');
    await page.waitForSelector('#mcGuia.show .mc-guia-fotos img', { timeout: 8000 });
    assert.equal(await page.$$eval('#mcGuiaCuerpo .mc-guia-fotos img', imgs => imgs.length), 2);
    await page.waitForFunction(() => [...document.querySelectorAll('#mcGuiaCuerpo img')].every(i => i.complete && i.naturalWidth > 0), { timeout: 8000 });
    assert.ok(await page.$('#mcGuiaCuerpo svg'), 'mapa del cuerpo');
    assert.ok((await page.$$eval('#mcGuiaCuerpo .mc-guia-pasos li', l => l.length)) >= 3, 'pasos');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('clases: la clienta reserva desde Mi cuenta y luego cancela', async () => {
    const { fechaLocal, sumarDias } = require('../../src/utils/constantes');
    const manana = sumarDias(fechaLocal(), 1);
    const [a, m, d] = manana.split('-').map(Number);
    const dia = ((new Date(a, m - 1, d).getDay() + 6) % 7) + 1;
    const cl = (await admin.post('/api/clases', { nombre: 'Baile Navegador', dia_semana: dia, hora_inicio: '18:30', duracion_min: 60, cupos: 12, confirmar_cruce: true })).datos;
    const s = await e.ctx.crearClienta({ conMembresia: true });
    const correo = `clase.web.${s.dni}@prueba.com`;
    await e.ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + s.dni, s.id]);
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    await entrarWeb(page, s);
    const boton = `[data-reservar="${cl.id}"][data-fecha="${manana}"]`;
    await page.waitForSelector('#mcPanel:not(.d-none)', { timeout: 8000 });
    await page.click('#mcTabs [data-tab="clases"]');
    // Las clases se filtran por semana: si hoy es domingo, mañana ya es "Próxima semana"
    await page.waitForSelector('[data-periodo-clases="semana"]', { timeout: 8000 });
    if (new Date().getDay() === 0) await page.click('[data-periodo-clases="proxima"]');
    await page.waitForSelector(boton, { timeout: 8000 });
    await page.click(boton);
    await page.waitForFunction(() => /Reservaste/.test((document.getElementById('mcAvisoClases') || {}).textContent || ''), { timeout: 8000 });
    await page.waitForSelector('[data-cancelar]', { timeout: 8000 });
    const [[r]] = await e.ctx.pool.query('SELECT estado FROM reservas_clases WHERE clase_id = ? AND cliente_id = ?', [cl.id, s.id]);
    assert.equal(r.estado, 'Reservada');
    await page.click('[data-cancelar]');
    await page.waitForSelector(boton, { timeout: 8000 });
    const [[c]] = await e.ctx.pool.query('SELECT estado FROM reservas_clases WHERE clase_id = ? AND cliente_id = ?', [cl.id, s.id]);
    assert.equal(c.estado, 'Cancelada');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('aforo en vivo: un ingreso en recepción sube el número en la web abierta sin recargar', async () => {
    await admin.put('/api/aforo', { activo: true, maximo: 40, minutos: 90 });
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/index.html', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#aforoWeb:not(.d-none)', { timeout: 8000 });
    await nav.esperarTiempoReal(page);
    await page.evaluate(() => { window.__sinRecargar = true; });
    const leer = () => page.$eval('#aforoWeb', x => Number((x.innerText.match(/(\d+) persona/) || [])[1]));
    const antes = await leer();
    const c = await e.ctx.crearClienta({ conMembresia: true });
    assert.equal((await admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' })).status, 200);
    await page.waitForFunction((n) => document.getElementById('aforoWeb').innerText.includes(' ' + (n + 1) + ' persona'), { timeout: 8000 }, antes);
    assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'la página no se recargó');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('logo: al activar otro en el sistema, la web abierta lo cambia sin recargar', async () => {
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/index.html', { waitUntil: 'networkidle2' });
    await nav.esperarTiempoReal(page);
    await page.evaluate(() => { window.__sinRecargar = true; });
    assert.equal(await page.$eval('.brand-logo', x => x.getAttribute('src')), '/img/logo-web.png');
    const png = await require('sharp')({ create: { width: 400, height: 200, channels: 4, background: { r: 30, g: 140, b: 60, alpha: 1 } } }).png().toBuffer();
    const subida = await admin.post('/api/logos/upload', { logo_base64: 'data:image/png;base64,' + png.toString('base64') });
    assert.equal((await admin.post('/api/logos/set_active', { filename: subida.datos.filename })).status, 200);
    await page.waitForFunction(() => /\/img\/logo-web\.png\?v=\d+/.test(document.querySelector('.brand-logo').getAttribute('src')), { timeout: 8000 });
    await page.waitForFunction(() => { const i = document.querySelector('.brand-logo'); return i.complete && i.naturalWidth === 400; }, { timeout: 8000 });
    assert.match(await page.$eval('.footer-logo', x => x.getAttribute('src')), /\?v=\d+/, 'también el del pie');
    assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'la página no se recargó');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('delivery contraentrega: la socia marca su casa en el mapa, recepción asigna el repartidor y lo marca listo, él lo recoge desde su portal y la socia lo ve moverse en vivo hasta que lo entrega cobrando', async () => {
    const s = await e.ctx.crearClienta({ conMembresia: true });
    const correo = `delivery.${s.dni}@gmail.com`;
    const celular = '9' + s.dni;
    await e.ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, celular, s.id]);
    await admin.put('/api/delivery/config', { activo: true, costo: '7.50', gratis_desde: '' });
    // Un repartidor ya aceptado (postuló en la web) con su PIN temporal
    const celRep = '9' + String(Math.floor(10000000 + Math.random() * 89999999));
    const jpg = await require('sharp')({ create: { width: 40, height: 40, channels: 3, background: '#198754' } }).jpeg().toBuffer();
    const post = await e.ctx.cliente().post('/api/publico/repartidores/postular', { nombres: 'Mario Andrés', apellidos: 'Torres Salas', dni: String(72000000 + Math.floor(Math.random() * 999999)),
      celular: celRep, vehiculo: 'Bicicleta', distritos: ['Pimentel'], foto: `data:image/jpeg;base64,${jpg.toString('base64')}`, acepta_condiciones: true });
    assert.equal(post.status, 200, JSON.stringify(post.datos));
    const repartidor = (await admin.post(`/api/delivery/postulaciones/${post.datos.id}/aceptar`)).datos;

    // Pide desde la tienda y marca su casa en el mapa
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/tienda.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('#productosGrid .btn-agregar');
    await page.click('#productosGrid .btn-agregar'); await nav.esperar(2200);
    await page.click('.btn-carrito-flotante');
    await nav.esperarTitulo(page, /carrito/); await page.click('.swal2-confirm');
    await page.waitForSelector('#w_nombres');
    await page.type('#w_dni', s.dni); await page.type('#w_nombres', 'Clienta'); await page.type('#w_apellidos', 'Prueba Delivery'); await page.type('#w_cel', celular);
    await page.type('#w_correo', correo);
    assert.match(await nav.textoAlerta(page), /Delivery a domicilio \(envío S\/ 7\.50\)/);
    await page.click('#w_delivery');
    await page.waitForSelector('#w_dir', { visible: true });
    assert.equal(await page.$eval('#w_cel_envio', x => x.value), celular, 'propone su celular para la entrega');
    await page.type('#w_dir', 'Jr. Las Flores 456, dpto 201'); await page.select('#w_distrito', 'José Leonardo Ortiz'); await page.type('#w_ref', 'Casa verde');
    await page.click('#w_pago_recibir');
    // El mapa es opcional (solo guía al repartidor): con la dirección escrita basta. Aquí igual lo marca.
    assert.match(await nav.textoAlerta(page), /opcional, para guiar al repartidor/, 'el mapa se ofrece como opcional');
    await page.waitForSelector('#w_mapa.leaflet-container', { timeout: 20000 });
    // Nominatim falso: el punto marcado está en "Jr. Las Flores", José Leonardo Ortiz (Chiclayo)
    const falso = require('http').createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      // Solo encuentra la calle sin número (así el pin queda en "tu calle", no en la casa exacta)
      const q = new URL(req.url, 'http://x').searchParams.get('q') || '';
      if (req.url.startsWith('/search')) return res.end(JSON.stringify(q.includes('Las Flores') && !/\d/.test(q) ? [{ lat: '-6.765', lon: '-79.845' }] : []));
      res.end(JSON.stringify({ address: { road: 'Jr. Las Flores', city: 'José Leonardo Ortiz', neighbourhood: 'Urb. Los Álamos' } }));
    });
    await new Promise(ok => falso.listen(0, '127.0.0.1', ok));
    const nominatimAntes = process.env.NOMINATIM_URL;
    process.env.NOMINATIM_URL = `http://127.0.0.1:${falso.address().port}`;
    try {
      // Escribe la dirección: el pin va solo a su calle
      await page.select('#w_distrito', '');
      await page.select('#w_distrito', 'José Leonardo Ortiz'); await page.click('#w_ref');
      await page.waitForSelector('#w_mapa .gf-pin');
      assert.match(await page.$eval('#w_mapa_ayuda', x => x.textContent), /Ubicamos tu calle/);
      // Toca el mapa en su casa (fuera del pin, que quedó al centro): ahí queda el pin
      const casa = await page.$eval('#w_mapa', x => { const r = x.getBoundingClientRect(); return { x: r.left + r.width * 0.7, y: r.top + r.height * 0.7 }; });
      await page.mouse.click(casa.x, casa.y);
      await page.waitForFunction(() => /Listo/.test(document.getElementById('w_mapa_ayuda').textContent));
      assert.equal(await page.$eval('#w_dir', x => x.value), 'Jr. Las Flores 456, dpto 201', 'lo que escribió a mano no se pisa');
      assert.equal(await page.$eval('#w_ref', x => x.value), 'Casa verde');
      // Con el distrito vacío, al mover el pin se llena solo
      await page.$eval('#w_distrito', x => { x.value = ''; });
      const caja = await page.$eval('#w_mapa', x => { const r = x.getBoundingClientRect(); return { x: r.left + r.width / 3, y: r.top + r.height / 3 }; });
      await page.mouse.click(caja.x, caja.y);
      await page.waitForFunction(() => document.getElementById('w_distrito').value === 'José Leonardo Ortiz');
      // "Mi ubicación" desde una computadora (precisión de 2 km): avisa que es aproximada
      await page.browserContext().overridePermissions(e.base, ['geolocation']);
      await page.setGeolocation({ latitude: -6.77, longitude: -79.84, accuracy: 2000 });
      await page.click('#w_mi_ubicacion');
      await page.waitForFunction(() => /aproximada \(unos 2 km\)/.test(document.getElementById('w_mapa_ayuda').textContent));
    } finally { process.env.NOMINATIM_URL = nominatimAntes; falso.close(); }
    await page.click('.swal2-confirm');
    await verificarCorreo(page);
    await nav.esperarTitulo(page, /Confirmar pedido/);
    assert.match(await nav.textoAlerta(page), /Envío: S\/ 7\.50/);
    // "Corregir mis datos": vuelve al formulario con todo lo que llenó y el pin donde lo dejó
    await page.click('.swal2-cancel');
    await nav.esperarTitulo(page, /Tus datos/);
    await page.waitForSelector('#w_mapa .gf-pin', { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => ['w_dni', 'w_dir', 'w_distrito', 'w_ref'].map(id => document.getElementById(id).value).concat(document.getElementById('w_pago_recibir').checked)),
      [s.dni, 'Jr. Las Flores 456, dpto 201', 'José Leonardo Ortiz', 'Casa verde', true]);
    await page.click('.swal2-confirm');
    await nav.esperarTitulo(page, /Confirmar pedido/); // el correo ya verificado no pide otro código
    // ¿Cómo pagas al recibir? Con Yape, Plin o tarjeta no se pide vuelto (antes se podía pedir igual)
    await page.waitForSelector('#w_medio_digital');
    await page.click('label[for="w_medio_digital"]');
    assert.equal(await page.$eval('#w_caja_efectivo', x => x.classList.contains('d-none')), true, 'con Yape no aparece el campo del vuelto');
    // En efectivo: un solo campo "¿Con cuánto pagas?"; menos que el total no deja seguir
    await page.click('label[for="w_medio_efectivo"]');
    assert.equal(await page.$$eval('#w_caja_efectivo input', xs => xs.length), 1, 'un solo campo, sin casillas de montos');
    await page.type('#w_paga_con', '1');
    await page.click('.swal2-confirm');
    assert.match(await nav.textoAlerta(page), /al menos el total/);
    await page.$eval('#w_paga_con', x => { x.value = ''; });
    const total = Number((await nav.textoAlerta(page)).match(/al recibir: S\/ ([\d.]+)/)[1]);
    await page.type('#w_paga_con', String(Math.ceil(total / 10) * 10 + 10)); // un billete más grande que el total
    await page.waitForFunction(() => /Vuelto: S\/ /.test(document.getElementById('w_vuelto').textContent));
    await page.click('.swal2-confirm');
    await nav.esperarTitulo(page, /Pedido recibido|No se pudo/, 40000); // en GitHub la máquina es lenta: a veces pasaba de 15 s
    assert.match(await nav.textoAlerta(page), /al recibirlo con S\/ [\d.]+ \(vuelto S\/ /);
    // Privacidad: la dirección NO se guarda en el navegador (en un equipo compartido otra persona la vería)
    assert.equal(await page.evaluate(() => localStorage.getItem('gf_ultima_entrega')), null);
    // Siguiente pedido sin sesión de Mi cuenta: el formulario de delivery viene vacío
    await page.click('.swal2-confirm'); await nav.esperar(800);
    await page.waitForSelector('#productosGrid .btn-agregar');
    await page.click('#productosGrid .btn-agregar');
    await page.waitForFunction(() => !document.getElementById('carritoContador').classList.contains('d-none'));
    await nav.esperar(2200);
    await page.click('.btn-carrito-flotante');
    await nav.esperarTitulo(page, /carrito/); await page.click('.swal2-confirm');
    await page.waitForSelector('#w_delivery'); await page.click('#w_delivery');
    await page.waitForSelector('#w_mapa.leaflet-container', { timeout: 20000 });
    await nav.esperar(800);
    assert.deepEqual(await page.evaluate(() => [document.getElementById('w_dir').value, document.getElementById('w_ref').value]), ['', ''], 'sin sesión no aparece la dirección de nadie');
    await page.click('.swal2-cancel');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
    const [[v]] = await e.ctx.pool.query("SELECT v.id, v.entrega, v.contraentrega, v.costo_envio, v.destino_lat, p.estado, p.comprobante FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.cliente_id = ? ORDER BY v.id DESC LIMIT 1", [s.id]);
    assert.deepEqual([v.entrega, v.contraentrega, Number(v.costo_envio), v.estado], ['Por enviar', 1, 7.5, 'Pendiente']);
    assert.ok(Math.abs(Number(v.destino_lat) + 6.77) < 1, 'guardó el punto del mapa (Chiclayo)');

    // La clienta sigue su pedido en Mi cuenta
    const cuenta = await nav.pagina(e);
    await cuenta.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    await entrarWeb(cuenta, s);
    // La pestaña "Mis pedidos" aparece con su pedido (y un contador de los que aún no llegan)
    await cuenta.waitForSelector('#mcPedidosTarjeta:not(.d-none)', { timeout: 8000 });
    assert.equal(await cuenta.$eval('#mcPedidosN', x => x.textContent), '1');
    await cuenta.click('#mcTabs [data-tab="compras"]');
    await cuenta.waitForSelector('#mcPedidos .mc-paso.actual', { visible: true, timeout: 8000 });
    assert.match(await cuenta.$eval('#mcPedidos .mc-paso.actual', x => x.innerText), /Preparando/);
    await nav.esperarTiempoReal(cuenta);
    await cuenta.evaluate(() => { window.__sinRecargar = true; });

    // Recepción, en el módulo Delivery (tablero): elige al repartidor (pasa a "En espera") y lo marca listo
    const staff = await nav.pagina(e);
    await nav.login(staff, e.base);
    await staff.goto(e.base + '/delivery', { waitUntil: 'domcontentloaded' });
    const fila = `#dl-tablero [data-pedido="${v.id}"]`; // tablero (vista de inicio): la tarjeta pasa de columna en columna
    await staff.waitForSelector(`${fila} select`, { timeout: 15000 });
    await staff.select(`${fila} select`, String(repartidor.id));
    const columna = (sel, etapa) => { const t = document.querySelector(sel); return !!t && t.closest('.dl-columna').getAttribute('aria-label').startsWith(etapa); };
    await staff.waitForFunction(columna, { timeout: 10000 }, fila, 'En espera');
    await staff.$$eval(`${fila} button`, bs => bs.find(b => /Marcar listo/.test(b.textContent)).click());
    await staff.waitForFunction(columna, { timeout: 10000 }, fila, 'Listo');
    await cuenta.waitForFunction(() => /Listo, sale pronto/.test(document.querySelector('#mcPedidos').innerText), { timeout: 10000 });

    // El repartidor entra a su portal (con su GPS) y cambia su PIN temporal
    const portal = await nav.pagina(e);
    await portal.browserContext().overridePermissions(e.base, ['geolocation']);
    await portal.setGeolocation({ latitude: -12.12, longitude: -77.01 });
    await portal.goto(e.base + '/repartidor', { waitUntil: 'domcontentloaded' });
    await portal.waitForSelector('#rp-celular');
    await portal.type('#rp-celular', celRep); await portal.type('#rp-pin', repartidor.pin);
    await portal.click('button[type=submit]');
    await portal.waitForSelector('#rp-nuevo');
    await portal.type('#rp-nuevo', '482671'); await portal.type('#rp-repetido', '482671');
    await portal.click('button[type=submit]');
    const tarjeta = `#rp-lista [data-pedido="${v.id}"]`;
    await portal.waitForSelector(tarjeta, { timeout: 10000 });
    assert.match(await portal.$eval(tarjeta, x => x.innerText), /Cobra al entregar: S\/ /);
    assert.match(await portal.$eval(tarjeta, x => x.innerText), /lleva S\/ [\d.]+ de vuelto/, 've el vuelto que debe llevar');
    await portal.$$eval(`${tarjeta} button`, bs => bs.find(b => /Lo recogí/.test(b.textContent)).click());

    // La socia ve "En camino", quién lo lleva y su ubicación en vivo en el mapa
    await cuenta.waitForFunction(() => /En camino/.test((document.querySelector('#mcPedidos .mc-paso.actual') || {}).innerText || ''), { timeout: 10000 });
    await cuenta.waitForFunction(() => /Mario Andrés/.test((document.querySelector('.mc-rep') || {}).innerText || ''), { timeout: 10000 });
    await portal.waitForFunction(() => /Compartiendo tu ubicación/.test(document.body.innerText), { timeout: 10000 });
    await cuenta.waitForFunction(() => /En vivo/.test((document.querySelector('.mc-rep') || {}).innerText || '') && document.querySelector('[id^=mcMapa] .gf-pin.repartidor'), { timeout: 15000 });
    // Un aviso en tiempo real que no cambia su pedido (otra clienta, otra venta) no reinicia su mapa
    await cuenta.evaluate(() => { document.querySelector('[id^=mcMapa]').dataset.marca = 'mismo'; });
    require('../../src/sockets/web').avisarWeb(['cuentas']);
    await nav.esperar(1500);
    assert.equal(await cuenta.evaluate(() => (document.querySelector('[id^=mcMapa]') || {}).dataset?.marca), 'mismo', 'el mapa no se volvió a crear');
    assert.ok(await cuenta.$('[id^=mcMapa] .gf-pin.repartidor'), 'el repartidor sigue en el mapa');

    // Lo entrega y anota que le pagaron con Yape
    await portal.waitForSelector(`${tarjeta} select`);
    await portal.select(`${tarjeta} select`, 'Yape');
    // Sin el número de operación del Yape no deja marcarlo entregado
    assert.equal(await portal.$$eval(`${tarjeta} button`, bs => bs.find(b => /Entregado/.test(b.textContent)).disabled), true);
    const operacion = String(Math.floor(1e7 + Math.random() * 9e7));
    await portal.type(`${tarjeta} input[aria-label="Número de operación"]`, operacion);
    // Sin la foto de la entrega tampoco: la toma y se sube sola
    assert.equal(await portal.$$eval(`${tarjeta} button`, bs => bs.find(b => /Entregado/.test(b.textContent)).disabled), true, 'falta la foto');
    const fotoEntrega = require('path').join(require('os').tmpdir(), `entrega-${v.id}.jpg`);
    require('fs').writeFileSync(fotoEntrega, await require('sharp')({ create: { width: 800, height: 600, channels: 3, background: '#88aa55' } }).jpeg().toBuffer());
    await (await portal.$(`${tarjeta} input[data-foto-entrega]`)).uploadFile(fotoEntrega);
    await portal.waitForSelector(`${tarjeta} .rp-foto-previa`, { timeout: 10000 });
    await portal.waitForFunction((t) => !([...document.querySelectorAll(`${t} button`)].find(b => /Entregado/.test(b.textContent)) || {}).disabled, { timeout: 10000 }, tarjeta);
    await portal.$$eval(`${tarjeta} button`, bs => bs.find(b => /Entregado/.test(b.textContent)).click());
    await cuenta.waitForFunction(() => /Entregado/.test((document.querySelector('#mcPedidos .mc-paso.actual') || {}).innerText || ''), { timeout: 10000 });
    assert.equal(await cuenta.evaluate(() => window.__sinRecargar), true, 'Mi cuenta no se recargó');
    await staff.waitForSelector(`#dl-entregados [data-pedido="${v.id}"]`, { timeout: 10000 }); // pasó a la sección Entregados
    assert.equal(await staff.$(fila), null, 'ya no está en el tablero');
    const [[pago]] = await e.ctx.pool.query('SELECT p.estado, p.metodo_pago, p.operacion FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.id = ?', [v.id]);
    assert.deepEqual([pago.estado, pago.metodo_pago, pago.operacion], ['Pagado', 'Yape', operacion]);
    // La socia ve la foto de la entrega en Mi cuenta
    await cuenta.waitForSelector(`#mcPedidos [data-pedido="${v.id}"] .mc-foto-entrega`, { timeout: 10000 });
    assert.deepEqual(staff.erroresJS, []);
    assert.deepEqual(cuenta.erroresJS, []);
    assert.deepEqual(portal.erroresJS, []);
    await staff.cerrar(); await cuenta.cerrar(); await portal.cerrar();
  });

  // Una socia con un pedido delivery por pagar al recibir hecho desde la web (sin pasar por la pantalla)
  async function sociaConPedido() {
    const s = await e.ctx.crearClienta({ conMembresia: true });
    const correo = `pedido.${s.dni}@gmail.com`;
    await e.ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + s.dni, s.id]);
    await admin.put('/api/delivery/config', { activo: true, costo: '7.50', gratis_desde: '' });
    const [[producto]] = await e.ctx.pool.query("SELECT id FROM productos WHERE estado = 'Activo' AND stock > 0 LIMIT 1");
    const web = e.ctx.cliente();
    await web.post('/api/publico/correo/codigo', { correo });
    const verificacion = (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
    const r = await web.post('/api/publico/pedido', { documento: s.dni, nombres: 'Clienta', apellidos: 'Pedido Paz', telefono: '9' + s.dni, correo, verificacion,
      carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery', contraentrega: true, clave: require('crypto').randomUUID(),
      envio: { direccion: 'Av. Los Olivos 123', distrito: 'Chiclayo', celular: '9' + s.dni, lat: -11.99, lng: -77.07 } });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[v]] = await e.ctx.pool.query('SELECT v.id FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE p.comprobante = ?', [r.datos.comprobante]);
    return { s, v };
  }

  it('Mi cuenta: la socia activa la rutina según su ciclo y ve su fase (solo con su sesión)', async () => {
    const s = await e.ctx.crearClienta({ conMembresia: true });
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    await entrarWeb(page, s);
    await page.waitForSelector('#mcTabs [data-tab="entrenar"]', { visible: true, timeout: 15000 });
    await page.click('#mcTabs [data-tab="entrenar"]');
    await page.waitForSelector('.mc-ciclo-invitar', { visible: true, timeout: 10000 });
    await page.click('.mc-ciclo-invitar');
    await page.waitForSelector('#mcCicloForm');
    await page.click('#mcCicloForm [type=submit]'); // con hoy como inicio: día 1, menstruación
    await page.waitForSelector('.mc-ciclo-cabeza', { timeout: 10000 });
    assert.match(await page.$eval('.mc-ciclo-cabeza h3', el => el.textContent), /Menstruación/);
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('Mi cuenta: la socia cancela su pedido por pagar al recibir mientras se prepara', async () => {
    const { s, v } = await sociaConPedido();
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    await entrarWeb(page, s);
    const caja = `[data-cancelar-pedido="${v.id}"]`;
    await page.waitForSelector('#mcPedidosTarjeta:not(.d-none)', { timeout: 15000 });
    await page.click('#mcTabs [data-tab="compras"]');
    await page.waitForSelector(`${caja} button`, { visible: true, timeout: 15000 });
    await page.click(`${caja} button`); // Cancelar pedido
    await page.waitForSelector(`${caja} [data-paso="no"]`);
    await page.click(`${caja} [data-paso="no"]`); // se arrepiente
    await page.click(`${caja} [data-paso="preguntar"]`);
    await page.click(`${caja} [data-paso="si"]`);
    await page.waitForFunction((id) => !document.querySelector(`[data-pedido="${id}"]`), { timeout: 10000 }, v.id);
    const [[pago]] = await e.ctx.pool.query('SELECT p.estado FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.id = ?', [v.id]);
    assert.equal(pago.estado, 'Cancelado');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('delivery con mototaxi (Enviar con otra persona): Mi cuenta dice quién lo lleva y que no hay ubicación en vivo', async () => {
    const { s, v } = await sociaConPedido();
    assert.equal((await admin.post(`/api/delivery/pedidos/${v.id}/enviar`, { repartidor: 'Mototaxi de Don José' })).status, 200);

    const page = await nav.pagina(e);
    // La configuración del gimnasio con su WhatsApp (sin tocar la configuración guardada)
    await page.setRequestInterception(true);
    page.on('request', (req) => req.url().endsWith('/api/config_web')
      ? req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ whatsapp: 'https://wa.me/51987654321', telefono: '+51 987 654 321' }) })
      : req.continue());
    await page.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    await entrarWeb(page, s);
    await page.waitForSelector('#mcPedidosTarjeta:not(.d-none)', { timeout: 8000 });
    await page.click('#mcTabs [data-tab="compras"]');
    await page.waitForFunction(() => /No tenemos su ubicación en vivo/.test((document.querySelector('.mc-rep') || {}).innerText || ''), { timeout: 15000 });
    assert.match(await page.$eval('.mc-rep', x => x.innerText), /Mototaxi de Don José/);
    // Con el WhatsApp del gimnasio configurado, el pedido muestra cómo escribirle
    assert.match(await page.$eval(`[data-pedido="${v.id}"]`, x => x.innerText), /Dudas con tu pedido\?\s+Escríbenos por WhatsApp/);
    assert.equal(await page.$eval(`[data-pedido="${v.id}"] a[href^="https://wa.me/"]`, a => a.target), '_blank');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('los enlaces del pie salen del marco de /web: Trabaja con nosotros y Acceso personal muestran su dirección', async () => {
    const antes = process.env.URL_FIJA;
    process.env.URL_FIJA = 'true';
    const page = await nav.pagina(e);
    try {
      await page.goto(e.base + '/web', { waitUntil: 'networkidle2' });
      const marco = async () => { await page.waitForSelector('#marco'); return (await page.$('#marco')).contentFrame(); };
      let f = await marco();
      await f.waitForSelector('.footer-staff a');
      await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), f.click('.footer-staff a:first-child')]);
      assert.equal(new URL(page.url()).pathname, '/trabaja-con-nosotros');
      await page.waitForSelector('#p_nombres'); // el formulario carga con sus estilos y su código
      await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.click('.footer-staff a:last-child')]);
      assert.equal(new URL(page.url()).pathname, '/login');
      // Las secciones de la web siguen con la dirección fija /web
      await page.goto(e.base + '/web', { waitUntil: 'networkidle2' });
      f = await marco();
      await f.waitForSelector('.navbar .nav-link');
      await f.click('.navbar .nav-link:not(.active)');
      await nav.esperar(800);
      assert.equal(new URL(page.url()).pathname, '/web');
      assert.deepEqual(page.erroresJS, []);
    } finally {
      if (antes === undefined) delete process.env.URL_FIJA; else process.env.URL_FIJA = antes;
      await page.cerrar();
    }
  });

  it('trabaja con nosotros: postular como repartidor desde la web, con foto', async () => {
    const page = await nav.pagina(e);
    try {
      await page.goto(e.base + '/paginaweb/pages/repartidores.html', { waitUntil: 'networkidle2' });
      const dni = String(71000000 + Math.floor(Math.random() * 999999));
      await page.type('#p_nombres', 'Lucía Fernanda'); await page.type('#p_apellidos', 'Campos Vera');
      await page.type('#p_dni', dni); await page.type('#p_celular', '9' + dni);
      await page.select('#p_vehiculo', 'Moto');
      await page.waitForSelector('#p_placa', { visible: true });
      await page.type('#p_placa', '4321-ZX'); await page.type('#p_licencia', 'q' + dni); await page.click('#p_soat');
      // Los distritos salen de la configuración del delivery (Chiclayo y alrededores)
      await page.waitForSelector('#p_distritos input[value="Pimentel"]');
      assert.equal(await page.$('#p_distritos input[value="Miraflores"]'), null, 'ya no muestra distritos de Lima');
      await page.click('#p_distritos input[value="Pimentel"]');
      const archivo = require('path').join(require('os').tmpdir(), `foto-${dni}.jpg`);
      require('fs').writeFileSync(archivo, await require('sharp')({ create: { width: 300, height: 300, channels: 3, background: '#f192b9' } }).jpeg().toBuffer());
      const input = await page.$('#p_foto');
      await input.uploadFile(archivo);
      await page.waitForSelector('#p_vista:not(.d-none)');
      await page.click('#p_enviar');
      assert.match(await (async () => { await nav.esperarTitulo(page, /Revisa/); return nav.textoAlerta(page); })(), /condiciones/, 'pide aceptar las condiciones');
      await page.click('.swal2-confirm'); await nav.esperar(300);
      assert.match(await page.$eval('#p_condiciones', x => x.innerText), /SOAT/, 'muestra las condiciones del gimnasio');
      await page.click('#p_condiciones_ok');
      await page.click('#p_enviar');
      assert.match(await (async () => { await nav.esperarTitulo(page, /Revisa/); return nav.textoAlerta(page); })(), /Acepta/, 'pide aceptar el uso de datos');
      await page.click('.swal2-confirm'); await nav.esperar(300);
      await page.click('#p_acepto');
      await page.click('#p_enviar');
      await nav.esperarTitulo(page, /Gracias|No se pudo/);
      assert.match(await nav.textoAlerta(page), /Recibimos tu postulación/);
      const [[p]] = await e.ctx.pool.query('SELECT vehiculo, placa, distritos, LENGTH(foto) > 1000 AS con_foto, condiciones_aceptadas_en IS NOT NULL AS acepto FROM postulaciones_repartidor WHERE dni = ?', [dni]);
      assert.deepEqual([p.vehiculo, p.placa, p.distritos, p.con_foto, p.acepto], ['Moto', '4321-ZX', 'Pimentel', 1, 1]);
      assert.deepEqual(page.erroresJS, []);
    } finally { await page.cerrar(); }
  });

  it('Mi cuenta en tiempo real: una rutina asignada y una asistencia aparecen sin recargar', async () => {
    const s = await e.ctx.crearClienta({ conMembresia: true });
    const correo = `vivo.${s.dni}@prueba.com`;
    await e.ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + s.dni, s.id]);
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    await entrarWeb(page, s);
    await page.waitForSelector('#mcPanel:not(.d-none)', { timeout: 20000 });
    // Espera a que el WebSocket esté conectado de verdad (antes se esperaba 0,8 s a ojo y, con la PC cargada,
    // la rutina se asignaba antes de conectar: el aviso se perdía y la prueba fallaba de vez en cuando)
    await nav.esperarTiempoReal(page);
    await page.evaluate(() => { window.__sinRecargar = true; });
    assert.match(await page.$eval('#mcRutina', x => x.innerText), /Aún no tienes una rutina/);
    // La entrenadora le asigna una rutina desde el sistema
    const rutina = (await admin.post('/api/rutinas', { nombre: 'Rutina En Vivo', dias_semana: 'Lunes', grupos_musculares: 'Piernas',
      ejercicios: JSON.stringify([{ diaSemana: 1, musculos: [{ nombre: 'Glúteos', ejercicios: ['Sentadilla con barra'] }] }]), estado: 'Activa' })).datos;
    assert.equal((await admin.post('/api/rutinas/asignaciones', { rutina_id: rutina.id, cliente_id: s.id })).status, 201);
    await page.waitForFunction(() => document.getElementById('mcRutina').innerText.includes('Rutina En Vivo'), { timeout: 20000 });
    // Y registra su asistencia en recepción
    assert.equal((await admin.post('/api/asistencias/registrar', { cliente_id: s.id, metodo: 'Manual' })).status, 200);
    await page.waitForFunction(() => document.getElementById('mcAsistMes').textContent === '1', { timeout: 20000 });
    assert.equal(await page.evaluate(() => window.__sinRecargar), true, 'la página no se recargó');
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });

  it('Mi cuenta: la clienta crea su contraseña con el código, entra con su correo, ve su membresía y sale', async () => {
    const s = await e.ctx.crearClienta({ conMembresia: true, dias: 20 });
    const correo = `navegador.${s.dni}@prueba.com`;
    await e.ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + s.dni, s.id]);
    const page = await nav.pagina(e);
    await page.goto(e.base + '/paginaweb/pages/mi-cuenta.html', { waitUntil: 'networkidle2' });
    assert.equal(await page.$eval('.nav-gf .nav-link.active', a => a.innerText.trim()), 'Mi cuenta', 'el menú marca "Mi cuenta"');
    // Primera vez: aún no tiene contraseña
    await page.type('#mcUsuario', s.dni); await page.type('#mcClave', 'Algo12345'); await page.click('#mcEntrar');
    await page.waitForFunction(() => /crear una contraseña nueva/.test(document.querySelector('#mcMensaje1').textContent), { timeout: 8000 });
    // La crea con el código del correo (el DNI se acepta con guion)
    await page.click('#mcIrClave');
    await page.waitForSelector('#mcPaso2:not(.d-none)', { timeout: 8000 });
    await page.$eval('#mcUsuario2', x => { x.value = ''; });
    await page.type('#mcUsuario2', s.dni.slice(0, 4) + '-' + s.dni.slice(4));
    await page.click('#mcEnviar');
    await page.waitForSelector('#mcPaso3:not(.d-none)', { timeout: 8000 });
    assert.ok(!(await page.$eval('#mcCorreo', x => x.textContent)).includes(s.dni), 'el correo se muestra oculto');
    await page.type('#mcCodigo', '123456');
    await page.type('#mcNueva', 'MiClave2026'); await page.type('#mcNueva2', 'OtraCosa99');
    await page.click('#mcGuardar');
    await page.waitForFunction(() => /no coinciden/.test(document.querySelector('#mcMensaje3').textContent), { timeout: 8000 });
    await page.$eval('#mcNueva2', x => { x.value = ''; });
    await page.type('#mcNueva2', 'MiClave2026');
    await page.click('#mcGuardar');
    await page.waitForSelector('#mcPanel:not(.d-none)', { timeout: 8000 });
    assert.equal(await page.$eval('#mcNombre', x => x.textContent), 'Clienta');
    assert.match(await page.$eval('#mcMembresia', x => x.innerText), /Vigente[\s\S]*20\s*días restantes/);
    // Al recargar sigue dentro (sesión de 2 horas) y al salir vuelve al ingreso
    await page.reload({ waitUntil: 'networkidle2' });
    await page.waitForSelector('#mcPanel:not(.d-none)', { timeout: 8000 });
    await page.click('#mcSalir');
    await page.waitForSelector('#mcIngreso:not(.d-none) #mcPaso1:not(.d-none)', { timeout: 8000 });
    assert.equal((await e.ctx.cliente().get('/api/publico/mi-cuenta')).status, 401);
    // Después entra con su correo y la contraseña
    await page.type('#mcUsuario', correo); await page.type('#mcClave', 'MiClave2026'); await page.click('#mcEntrar');
    await page.waitForSelector('#mcPanel:not(.d-none)', { timeout: 8000 });
    assert.deepEqual(page.erroresJS, []);
    await page.cerrar();
  });
});
