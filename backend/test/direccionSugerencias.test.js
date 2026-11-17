// Delivery: sugerencias de dirección mientras se escribe (como las apps de delivery) y el punto del mapa con Photon
// (buscador de OpenStreetMap). Las búsquedas se centran en la sede del gimnasio. Usa un Photon falso: no sale a internet.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

let ctx, web, falso;
const pedidos = [];
const calle = (nombre, distrito, lng, lat, extra = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: { osm_key: 'highway', type: 'street', name: nombre, district: distrito, city: distrito, county: 'Chiclayo', state: 'Lambayeque', country: 'Perú', countrycode: 'PE', ...extra } });

before(async () => {
  falso = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    pedidos.push(u);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (u.pathname === '/reverse') return res.end(JSON.stringify({ features: [calle('San Pedro', 'José Leonardo Ortiz', -79.8487, -6.7602)] }));
    const q = u.searchParams.get('q') || '';
    const features = /san pedro/i.test(q) ? [
      calle('San Pedro', 'José Leonardo Ortiz', -79.8487, -6.7602),
      { type: 'Feature', geometry: { type: 'Point', coordinates: [-79.836, -6.770] }, properties: { osm_key: 'amenity', osm_value: 'pharmacy', type: 'house', name: 'San Pedro', street: 'Avenida Sáenz Peña', city: 'Chiclayo', state: 'Lambayeque', countrycode: 'PE' } },
      calle('San Pedro', 'José Leonardo Ortiz', -79.8487, -6.7602) // repetida: se muestra una vez
    ] : [];
    res.end(JSON.stringify({ features }));
  });
  await new Promise(ok => falso.listen(0, '127.0.0.1', ok));
  process.env.PHOTON_URL = `http://127.0.0.1:${falso.address().port}`;
  process.env.NOMINATIM_URL = 'http://127.0.0.1:9';
  ctx = await require('./helpers/entorno').iniciar();
  web = ctx.cliente();
  await ctx.pool.query("UPDATE sedes SET latitud = -6.7639, longitud = -79.8366 WHERE estado = 'Activo'");
});
after(async () => { await ctx.cerrar(); falso.close(); });

describe('Delivery: sugerencias de dirección', () => {
  it('sugiere las calles cercanas con su distrito, sin "#", y les pone el número que escribió', async () => {
    const r = await web.get(`/api/publico/direccion/sugerir?q=${encodeURIComponent('San pedro #450')}`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const u = pedidos.at(-1);
    assert.equal(u.searchParams.get('q'), 'San pedro', 'se busca la calle sin el número');
    assert.ok(u.searchParams.get('lat') && u.searchParams.get('lon'), 'centrada en un punto (la sede)');
    assert.equal(r.datos.length, 2, 'sin repetidas');
    assert.deepEqual([r.datos[0].direccion, r.datos[0].distrito], ['San Pedro 450', 'José Leonardo Ortiz']);
    assert.match(r.datos[0].detalle, /Chiclayo, Lambayeque/);
    const local = r.datos[1];
    assert.equal(local.titulo, 'San Pedro');
    assert.equal(local.direccion, 'Avenida Sáenz Peña', 'a un local no se le pone el número escrito');
  });

  it('muy corto no busca, y el punto del mapa trae el distrito de provincia', async () => {
    const antes = pedidos.length;
    assert.deepEqual((await web.get('/api/publico/direccion/sugerir?q=sa')).datos, []);
    assert.equal(pedidos.length, antes, 'no se consultó');
    const p = await web.get('/api/publico/direccion?lat=-6.7602&lng=-79.8487');
    assert.deepEqual(p.datos, { direccion: 'San Pedro', distrito: 'José Leonardo Ortiz', zona: '' });
    const b = await web.get(`/api/publico/direccion/buscar?direccion=${encodeURIComponent('San Pedro 450')}&distrito=${encodeURIComponent('José Leonardo Ortiz')}`);
    assert.deepEqual(b.datos.punto, { lat: -6.7602, lng: -79.8487 });
  });
});
