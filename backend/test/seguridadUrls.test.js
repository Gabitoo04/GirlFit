// Seguridad de las direcciones: lo que se ve en la barra (URL fija) no protege nada; esto sí.
// - Ninguna API devuelve datos sin sesión (salvo las públicas de la página web). Las rutas se leen del código:
//   si alguien agrega una ruta GET sin protección, esta prueba falla.
// - Las pantallas del sistema solo se entregan con sesión y con permiso, aunque se escriban de otra forma.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { iniciar } = require('./helpers/entorno');

const SRC = path.join(__dirname, '../src');
// Públicas a propósito: la página web (sin login), la sesión y el login
const PUBLICAS = [/^\/api\/publico\//, /^\/api\/session$/, /^\/api\/config_web$/, /^\/api\/logos$/];

// Rutas GET de la API leídas de app.js y de cada archivo de rutas (routes/panel y routes/web)
function rutasGet() {
  const app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
  const variables = Object.fromEntries([...app.matchAll(/const (\w+) = require\('\.\/routes\/([\w/]+)'\)/g)].map(m => [m[1], m[2]]));
  const montajes = [...app.matchAll(/app\.use\('(\/api[^']*)',[^\n]*?(?:require\('\.\/routes\/([\w/]+)'\)|(\w+Routes))\)/g)]
    .map(m => ({ prefijo: m[1], archivo: m[2] || variables[m[3]] })).filter(m => m.archivo);
  const rutas = new Set();
  for (const { prefijo, archivo } of montajes) {
    const codigo = fs.readFileSync(path.join(SRC, 'routes', archivo + '.js'), 'utf8');
    for (const m of codigo.matchAll(/router\.get\(\s*'([^']+)'/g)) {
      rutas.add((prefijo + m[1]).replace(/\/+$/, '').replace(/:\w+/g, '1'));
    }
  }
  return [...rutas];
}

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

const pedir = (url, cookie) => fetch(ctx.base + url, { redirect: 'manual', headers: cookie ? { cookie } : {} });

describe('Seguridad de las direcciones', () => {
  it('ninguna API devuelve datos sin sesión (salvo las públicas de la web)', async () => {
    const rutas = rutasGet();
    assert.ok(rutas.length > 30, `se encontraron solo ${rutas.length} rutas: revisar la lectura de app.js`);
    const expuestas = [];
    for (const r of rutas.filter(r => !PUBLICAS.some(p => p.test(r)))) {
      const res = await pedir(r);
      if (![401, 403].includes(res.status)) expuestas.push(`${r} -> ${res.status}`);
    }
    assert.deepEqual(expuestas, [], 'rutas que responden sin sesión');
  });

  it('las pantallas del sistema no se entregan sin sesión, aunque se escriban de otra forma', async () => {
    for (const p of ['/clientes', '/clientes.html', '/CLIENTES', '/Clientes.HTML', '/clientes%2Ehtml', '/usuarios', '/dashboard', '/espacios']) {
      const res = await pedir(p);
      assert.equal(res.status, 302, `${p} -> ${res.status}`);
      assert.equal(res.headers.get('location'), '/login', p);
    }
    // El login y la página web siguen públicos
    assert.equal((await pedir('/login')).status, 200);
    assert.equal((await pedir('/paginaweb/pages/index.html')).status, 200);
  });

  it('sin el permiso del módulo, la pantalla no se entrega: va a su primer módulo permitido', async () => {
    const { CREDENCIALES } = require('./helpers/entorno');
    const r = await fetch(ctx.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(CREDENCIALES.recepcion) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const prohibida = await pedir('/usuarios', cookie);
    assert.equal(prohibida.status, 302);
    assert.notEqual(prohibida.headers.get('location'), '/usuarios');
    const permitida = await pedir('/inscripcion', cookie);
    assert.equal(permitida.status, 200);
    assert.equal(permitida.headers.get('cache-control'), 'no-store', 'una pantalla protegida no queda en la caché');
  });
});
