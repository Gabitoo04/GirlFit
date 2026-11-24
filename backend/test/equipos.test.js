// El panel del personal solo en la laptop del gimnasio o en equipos autorizados; la web, la app y Mi cuenta son
// públicas. "Desde fuera" se simula con la cabecera X-Forwarded-For que agrega el túnel (Tailscale Funnel).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

// Visitante desde internet (con sus propias cookies)
function deFuera(galletas = {}) {
  const pedir = async (metodo, url, { cuerpo, form } = {}) => {
    const headers = { 'x-forwarded-for': '200.48.12.34', cookie: Object.entries(galletas).map(([k, v]) => `${k}=${v}`).join('; ') };
    let body;
    if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    else if (cuerpo) { headers['content-type'] = 'application/json'; body = JSON.stringify(cuerpo); }
    const r = await fetch(ctx.base + url, { method: metodo, headers, body, redirect: 'manual' });
    for (const c of r.headers.getSetCookie()) { const [par] = c.split(';'); const [k, ...v] = par.split('='); galletas[k] = v.join('='); }
    const texto = await r.text();
    let datos = {}; try { datos = JSON.parse(texto); } catch (e) { /* html */ }
    return { status: r.status, texto, datos, ubicacion: r.headers.get('location') };
  };
  return { galletas, get: (u) => pedir('GET', u), post: (u, o) => pedir('POST', u, o) };
}

describe('Equipos autorizados para el panel', () => {
  it('en la laptop (directo, sin túnel) el panel funciona como siempre', async () => {
    assert.equal((await ctx.cliente().get('/api/session')).status, 200);
    assert.equal((await fetch(ctx.base + '/login')).status, 200);
  });

  it('desde fuera: web, app y Mi cuenta abiertas; panel y API interna bloqueados', async () => {
    const v = deFuera();
    for (const u of ['/app/', '/paginaweb/pages/index.html', '/api/publico/app', '/api/publico/aforo', '/api/config_web', '/equipo', '/img/app/girlfit-512.png', '/vendor/sweetalert2/sweetalert2.all.min.js', '/vendor/bootstrap/css/bootstrap.min.css']) {
      assert.equal((await v.get(u)).status, 200, u);
    }
    const login = await v.get('/login');
    assert.equal(login.status, 403);
    assert.match(login.texto, /Este equipo no está autorizado/);
    assert.equal((await v.get('/dashboard')).status, 403);
    const api = await v.get('/api/clientes');
    assert.equal(api.status, 403);
    assert.match(api.datos.error, /no está autorizado/);
    assert.equal((await v.post('/api/login', { cuerpo: { correo: 'x@y.com', password: 'z' } })).status, 403, 'ni siquiera puede intentar iniciar sesión');
    const raiz = await v.get('/');
    assert.equal(raiz.status, 302);
    assert.equal(raiz.ubicacion, '/web');
  });

  it('el admin genera un código; el equipo lo canjea una sola vez y queda autorizado hasta que lo revoquen', async () => {
    const r = await admin.post('/api/equipos', { nombre: 'Tablet recepción' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.match(r.datos.codigo, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const [[fila]] = await ctx.pool.query('SELECT codigo_hash FROM equipos_autorizados WHERE id = ?', [r.datos.id]);
    assert.notEqual(fila.codigo_hash, r.datos.codigo.replace('-', ''), 'solo se guarda la huella del código');

    const tablet = deFuera();
    const canje = await tablet.post('/equipo', { form: { codigo: r.datos.codigo.toLowerCase() } });
    assert.equal(canje.status, 200, canje.texto.slice(0, 200));
    assert.match(canje.texto, /quedó autorizado/);
    assert.ok(tablet.galletas.gf_equipo, 'recibe la cookie del equipo');
    assert.equal((await tablet.get('/login')).status, 200, 'ya ve el login');

    // Otro equipo no puede reutilizar el código
    const otro = deFuera();
    const repetido = await otro.post('/equipo', { form: { codigo: r.datos.codigo } });
    assert.equal(repetido.status, 400);
    assert.match(repetido.texto, /incorrecto o vencido/);
    assert.equal((await otro.get('/login')).status, 403);

    // Lista y revocación
    const lista = (await admin.get('/api/equipos')).datos;
    assert.equal(lista.este.local, true);
    const e = lista.equipos.find(x => x.id === r.datos.id);
    assert.equal(e.estado, 'Activo');
    assert.equal((await admin.del(`/api/equipos/${r.datos.id}`)).status, 200);
    assert.equal((await tablet.get('/login')).status, 403, 'revocado: se bloquea al instante');
  });

  it('eliminar un equipo lo quita de la lista y, si estaba autorizado, lo bloquea', async () => {
    const r = await admin.post('/api/equipos', { nombre: 'Celular para eliminar' });
    const cel = deFuera();
    await cel.post('/equipo', { form: { codigo: r.datos.codigo } });
    assert.equal((await cel.get('/login')).status, 200);
    assert.equal((await admin.del(`/api/equipos/${r.datos.id}/eliminar`)).status, 200);
    assert.equal((await cel.get('/login')).status, 403);
    assert.ok(!(await admin.get('/api/equipos')).datos.equipos.some(x => x.id === r.datos.id), 'ya no aparece en la lista');
    const [[fila]] = await ctx.pool.query('SELECT estado, eliminado_en, token_hash FROM equipos_autorizados WHERE id = ?', [r.datos.id]);
    assert.equal(fila.estado, 'Eliminado', 'borrado lógico: la fila sigue en la base');
    assert.ok(fila.eliminado_en);
    assert.equal(fila.token_hash, null, 'sin token: el equipo ya no entra');
    assert.equal((await admin.del(`/api/equipos/${r.datos.id}/eliminar`)).status, 404);
  });

  it('un código vencido no sirve y los códigos inventados se rechazan', async () => {
    const r = await admin.post('/api/equipos', { nombre: 'Celular viejo' });
    await ctx.pool.query('UPDATE equipos_autorizados SET codigo_vence = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [r.datos.id]);
    assert.equal((await deFuera().post('/equipo', { form: { codigo: r.datos.codigo } })).status, 400);
    assert.equal((await deFuera().post('/equipo', { form: { codigo: 'ABC' } })).status, 400);
    assert.equal((await admin.post('/api/equipos', { nombre: '' })).status, 400, 'el equipo necesita nombre');
  });

  it('solo quien tiene Configuración administra los equipos', async () => {
    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/equipos')).status, 403);
    assert.equal((await ctx.cliente().get('/api/equipos')).status, 401);
  });

  it('EQUIPOS_AUTORIZADOS=false lo desactiva', async () => {
    const antes = process.env.EQUIPOS_AUTORIZADOS;
    try {
      process.env.EQUIPOS_AUTORIZADOS = 'false';
      assert.equal((await deFuera().get('/login')).status, 200);
    } finally {
      if (antes === undefined) delete process.env.EQUIPOS_AUTORIZADOS; else process.env.EQUIPOS_AUTORIZADOS = antes;
    }
  });

  it('solo se cree la IP que manda el túnel si la conexión viene de esta laptop (no desde el wifi)', () => {
    const confia = require('../src/app').get('trust proxy fn');
    assert.equal(confia('127.0.0.1', 0), true, 'el túnel entra por la propia laptop');
    assert.equal(confia('::1', 0), true);
    assert.equal(confia('192.168.1.20', 0), false, 'un equipo del wifi no puede inventarse la IP con X-Forwarded-For');
  });
});
