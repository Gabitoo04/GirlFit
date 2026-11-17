// Delivery: al marcar el punto en el mapa se llenan solos la calle y el distrito (Nominatim de OpenStreetMap).
// Las pruebas usan un Nominatim falso local: nunca salen a internet.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

let ctx, web, falso, consultas = 0, caido = false;
const busquedas = [];

before(async () => {
  falso = http.createServer((req, res) => {
    consultas++;
    if (caido) { res.writeHead(503); return res.end(); }
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/search') {
      // Como el Nominatim real: no entiende "Jr." ni "Surco", y en esa calle no conoce los números
      const q = u.searchParams.get('q');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      busquedas.push(q);
      return res.end(JSON.stringify(q === 'Jirón Las Flores, Santiago de Surco' ? [{ lat: '-12.1400000', lon: '-76.9900000' }]
        : q === 'Avenida Camino Real 348, San Isidro' ? [{ lat: '-12.0969576', lon: '-77.0363807' }] : []));
    }
    const agente = req.headers['user-agent'] || '';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ agente, address: Number(u.searchParams.get('lat')) < -12.1
      ? { house_number: '348', road: 'Avenida Camino Real', neighbourhood: 'El Rosario', suburb: 'San Isidro', city: 'San Isidro' }
      : { road: 'Las Toronjas', neighbourhood: 'Urbanización El Naranjal', city: 'Independencia' } }));
  });
  await new Promise(ok => falso.listen(0, '127.0.0.1', ok));
  process.env.NOMINATIM_URL = `http://127.0.0.1:${falso.address().port}`;
  process.env.PHOTON_URL = 'http://127.0.0.1:9'; // Photon "caído": estas pruebas son del respaldo con Nominatim
  ctx = await require('./helpers/entorno').iniciar();
  web = ctx.cliente();
});
after(async () => { await ctx.cerrar(); falso.close(); });

describe('Delivery: dirección del punto del mapa', () => {
  it('devuelve la calle con número, el distrito y la urbanización como referencia', async () => {
    const r = await web.get('/api/publico/direccion?lat=-12.1001&lng=-77.0365');
    assert.equal(r.status, 200);
    assert.deepEqual(r.datos, { direccion: 'Avenida Camino Real 348', distrito: 'San Isidro', zona: 'El Rosario' });
  });

  it('el mismo punto no se vuelve a preguntar a Nominatim', async () => {
    const antes = consultas;
    await web.get('/api/publico/direccion?lat=-12.1001&lng=-77.0365');
    assert.equal(consultas, antes);
  });

  it('sin número de casa devuelve solo la calle', async () => {
    const r = await web.get('/api/publico/direccion?lat=-11.9878&lng=-77.0610');
    assert.equal(r.datos.direccion, 'Las Toronjas');
    assert.equal(r.datos.distrito, 'Independencia');
  });

  it('un punto fuera del Perú o vacío se rechaza sin consultar', async () => {
    const antes = consultas;
    assert.equal((await web.get('/api/publico/direccion?lat=40.7&lng=-74')).status, 400);
    assert.equal((await web.get('/api/publico/direccion')).status, 400);
    assert.equal(consultas, antes);
  });

  it('si Nominatim no responde, devuelve vacío para escribirla a mano (y no lo guarda)', async () => {
    caido = true;
    const r = await web.get('/api/publico/direccion?lat=-12.0500&lng=-77.0500');
    assert.equal(r.status, 200);
    assert.deepEqual(r.datos, { direccion: '', distrito: '', zona: '' });
    caido = false;
    const otra = await web.get('/api/publico/direccion?lat=-12.0500&lng=-77.0500');
    assert.equal(otra.datos.distrito, 'Independencia');
  });

  it('de la dirección escrita al punto: entiende las abreviaturas y avisa si no encontró el número', async () => {
    let r = await web.get(`/api/publico/direccion/buscar?direccion=${encodeURIComponent('Jr. Las Flores 456, dpto 201')}&distrito=Surco`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.datos, { punto: { lat: -12.14, lng: -76.99 }, exacto: false });
    assert.deepEqual(busquedas.slice(-3), ['Jr. Las Flores 456, dpto 201, Surco', 'Jirón Las Flores 456, Santiago de Surco', 'Jirón Las Flores, Santiago de Surco']);
    r = await web.get(`/api/publico/direccion/buscar?direccion=${encodeURIComponent('Av. Camino Real 348')}&distrito=San Isidro`);
    assert.deepEqual(r.datos, { punto: { lat: -12.096958, lng: -77.036381 }, exacto: true });
  });

  it('dirección que no existe: sin punto; incompleta: se rechaza', async () => {
    const r = await web.get('/api/publico/direccion/buscar?direccion=Calle%20Inventada%2099&distrito=Nowhere');
    assert.deepEqual(r.datos, { punto: null, exacto: false });
    assert.equal((await web.get('/api/publico/direccion/buscar?direccion=Av&distrito=Lince')).status, 400);
    assert.equal((await web.get('/api/publico/direccion/buscar?direccion=Av.%20Arequipa%20100')).status, 400);
  });
});
