// App de las clientas: /app (Mi cuenta a pantalla completa, instalable) y "mantener mi sesión en este dispositivo"
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

async function socia() {
  const c = await ctx.crearClienta({ conMembresia: true });
  const correo = `app.${c.dni}@prueba.com`, celular = '9' + c.dni;
  await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, celular, c.id]);
  return { ...c, correo, celular };
}

// Navegador mínimo que guarda todas sus cookies (sesión y "mantener mi sesión")
function navegador(inicial = {}) {
  const galletas = { ...inicial };
  const pedir = async (metodo, url, cuerpo) => {
    const r = await fetch(ctx.base + url, {
      method: metodo, redirect: 'manual',
      headers: { 'content-type': 'application/json', cookie: Object.entries(galletas).map(([k, v]) => `${k}=${v}`).join('; ') },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
    });
    const puestas = r.headers.getSetCookie();
    for (const c of puestas) {
      const [par] = c.split(';');
      const [k, ...v] = par.split('=');
      if (/Expires=Thu, 01 Jan 1970/i.test(c) || /Max-Age=0\b/i.test(c)) delete galletas[k]; else galletas[k] = v.join('=');
    }
    return { status: r.status, datos: await r.json().catch(() => ({})), puestas };
  };
  return { galletas, get: (u) => pedir('GET', u), post: (u, c) => pedir('POST', u, c ?? {}) };
}

const entrar = (nav, s, recordar) => ctx.entrarMiCuenta(nav, s.dni, { recordar });

describe('Mantener mi sesión en este dispositivo', () => {
  it('con la casilla, el celular vuelve a entrar sin contraseña (aunque la sesión de 2 horas ya no exista)', async () => {
    const s = await socia();
    const celular = navegador();
    const r = await entrar(celular, s, true);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const cookie = r.puestas.find(c => c.startsWith('gf_cuenta='));
    assert.ok(cookie, 'pone la cookie del dispositivo');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Path=\/api\/publico\/mi-cuenta/);
    assert.match(cookie, /Max-Age=2592000/);

    // En la base solo queda la huella del token, no el token
    const token = celular.galletas.gf_cuenta;
    const [[fila]] = await ctx.pool.query('SELECT token_hash FROM mi_cuenta_dispositivos WHERE documento = ?', [s.dni]);
    assert.equal(fila.token_hash, crypto.createHash('sha256').update(token).digest('hex'));
    assert.notEqual(fila.token_hash, token);

    // Días después: sin la sesión, solo con la cookie del dispositivo
    const despues = navegador({ gf_cuenta: token });
    const resumen = await despues.get('/api/publico/mi-cuenta');
    assert.equal(resumen.status, 200, JSON.stringify(resumen.datos));
    assert.equal(resumen.datos.id, s.id);
    assert.equal((await despues.get('/api/publico/mi-cuenta/progreso')).status, 200, 'también sirve para el resto de Mi cuenta');
  });

  it('sin la casilla no se recuerda el dispositivo', async () => {
    const s = await socia();
    const r = await entrar(navegador(), s, false);
    assert.equal(r.status, 200);
    assert.ok(!r.puestas.some(c => c.startsWith('gf_cuenta=')));
  });

  it('"Salir" lo olvida: la cookie deja de servir', async () => {
    const s = await socia();
    const celular = navegador();
    await entrar(celular, s, true);
    const token = celular.galletas.gf_cuenta;
    assert.equal((await celular.post('/api/publico/mi-cuenta/salir')).status, 200);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM mi_cuenta_dispositivos WHERE documento = ?', [s.dni]);
    assert.equal(n, 0);
    assert.equal((await navegador({ gf_cuenta: token }).get('/api/publico/mi-cuenta')).status, 401);
  });

  it('si la dan de baja en recepción, el dispositivo ya no entra', async () => {
    const s = await socia();
    const celular = navegador();
    await entrar(celular, s, true);
    const token = celular.galletas.gf_cuenta;
    await ctx.pool.query("UPDATE clientes SET estado = 'Inactivo' WHERE id = ?", [s.id]);
    assert.equal((await navegador({ gf_cuenta: token }).get('/api/publico/mi-cuenta')).status, 401);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM mi_cuenta_dispositivos WHERE documento = ?', [s.dni]);
    assert.equal(n, 0, 'el token inválido se borra');
  });

  it('un token vencido o inventado no sirve', async () => {
    const s = await socia();
    const celular = navegador();
    await entrar(celular, s, true);
    await ctx.pool.query('UPDATE mi_cuenta_dispositivos SET vence_en = NOW() - INTERVAL 1 DAY WHERE documento = ?', [s.dni]);
    assert.equal((await navegador({ gf_cuenta: celular.galletas.gf_cuenta }).get('/api/publico/mi-cuenta')).status, 401);
    assert.equal((await navegador({ gf_cuenta: 'x'.repeat(43) }).get('/api/publico/mi-cuenta')).status, 401);
  });
});

describe('App nativa (React Native): token en vez de cookies', () => {
  it('al ingresar con app: true recibe un token; con él entra sin cookies y "Salir" lo anula', async () => {
    const s = await socia();
    const nav = navegador();
    const ingreso = await ctx.entrarMiCuenta(nav, s.dni, { app: true });
    assert.equal(ingreso.status, 200, JSON.stringify(ingreso.datos));
    const token = ingreso.datos.token;
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    const conToken = (url, metodo = 'GET') => fetch(ctx.base + url, { method: metodo, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: metodo === 'POST' ? '{}' : undefined });
    const resumen = await conToken('/api/publico/mi-cuenta');
    assert.equal(resumen.status, 200);
    assert.equal((await resumen.json()).id, s.id);
    assert.equal((await conToken('/api/publico/mi-cuenta/clases')).status, 200);
    assert.equal((await conToken('/api/publico/mi-cuenta/salir', 'POST')).status, 200);
    assert.equal((await conToken('/api/publico/mi-cuenta')).status, 401, 'después de salir el token ya no sirve');
  });
});

describe('App de las clientas (/app)', () => {
  it('abre Mi cuenta en modo app con su manifiesto y service worker', async () => {
    const r = await fetch(ctx.base + '/app', { redirect: 'manual' });
    assert.equal(r.status, 302);
    const html = await (await fetch(ctx.base + '/app/')).text();
    assert.match(html, /<html lang="es" class="modo-app">/);
    assert.match(html, /<base href="\/paginaweb\/pages\/">/);
    assert.match(html, /rel="manifest" href="\/app\/manifest.webmanifest"/);
    assert.match(html, /id="mcRecordar"/);
    // La web pública (/web) nunca ofrece instalar la app del panel del personal: si la instalan, es la de las clientas
    const antesUrl = process.env.URL_FIJA;
    process.env.URL_FIJA = 'true';
    try {
      const web = await (await fetch(ctx.base + '/web', { headers: { 'Sec-Fetch-Dest': 'document' } })).text();
      assert.match(web, /rel="manifest" href="\/app\/manifest.webmanifest"/, 'la web ofrece la app de las clientas');
      assert.doesNotMatch(web, /rel="manifest" href="\/manifest.webmanifest"/, 'la web no ofrece la app del panel');
    } finally { if (antesUrl === undefined) delete process.env.URL_FIJA; else process.env.URL_FIJA = antesUrl; }

    const m = await (await fetch(ctx.base + '/app/manifest.webmanifest')).json();
    assert.equal(m.start_url, '/app/');
    assert.equal(m.display, 'standalone');
    assert.ok(m.icons.some(i => i.sizes === '512x512'));
    const sw = await fetch(ctx.base + '/app/sw.js');
    assert.match(sw.headers.get('content-type'), /javascript/);
  });

  it('descarga del APK: solo si está configurado, con el tipo de Android y como adjunto', async () => {
    const fs = require('fs'), os = require('os'), path = require('path');
    const antes = process.env.APK_ARCHIVO;
    const archivo = path.join(os.tmpdir(), `girlfit-prueba-${Date.now()}.apk`);
    try {
      delete process.env.APK_ARCHIVO;
      assert.deepEqual(await (await fetch(ctx.base + '/api/publico/app')).json(), { android: false, tamano_mb: null, version: null, web: '/app/' });
      assert.equal((await fetch(ctx.base + '/app/girlfit.apk')).status, 404);

      fs.writeFileSync(archivo, Buffer.alloc(2 * 1048576, 1));
      process.env.APK_ARCHIVO = archivo;
      assert.deepEqual(await (await fetch(ctx.base + '/api/publico/app')).json(), { android: true, tamano_mb: 2, version: null, web: '/app/' });
      // La versión publicada (la deja recibir-apk.sh junto al APK) la usa la app para avisar "Hay una nueva versión"
      fs.writeFileSync(archivo + '.version', '1.2.21\n');
      assert.equal((await (await fetch(ctx.base + '/api/publico/app')).json()).version, '1.2.21');
      fs.writeFileSync(archivo + '.version', '<script>');
      assert.equal((await (await fetch(ctx.base + '/api/publico/app')).json()).version, null, 'una versión rara no se entrega');
      const r = await fetch(ctx.base + '/app/girlfit.apk');
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-type'), 'application/vnd.android.package-archive');
      assert.match(r.headers.get('content-disposition'), /attachment; filename="GIRLFIT.apk"/); // nombre del gimnasio sin espacios ni tildes
      assert.equal((await r.arrayBuffer()).byteLength, 2 * 1048576);
    } finally {
      if (antes === undefined) delete process.env.APK_ARCHIVO; else process.env.APK_ARCHIVO = antes;
      fs.rmSync(archivo, { force: true });
      fs.rmSync(archivo + '.version', { force: true });
    }
  });

  it('assetlinks.json para el APK (vacío hasta configurar el paquete y la huella del certificado)', async () => {
    const antes = { p: process.env.APK_PAQUETE, h: process.env.APK_SHA256 };
    try {
      delete process.env.APK_PAQUETE; delete process.env.APK_SHA256;
      assert.deepEqual(await (await fetch(ctx.base + '/.well-known/assetlinks.json')).json(), []);
      process.env.APK_PAQUETE = 'pe.girlfit.app'; process.env.APK_SHA256 = 'AA:BB:CC';
      const [d] = await (await fetch(ctx.base + '/.well-known/assetlinks.json')).json();
      assert.equal(d.target.package_name, 'pe.girlfit.app');
      assert.deepEqual(d.target.sha256_cert_fingerprints, ['AA:BB:CC']);
    } finally {
      if (antes.p === undefined) delete process.env.APK_PAQUETE; else process.env.APK_PAQUETE = antes.p;
      if (antes.h === undefined) delete process.env.APK_SHA256; else process.env.APK_SHA256 = antes.h;
    }
  });
});

describe('Baja y reactivación: Mi cuenta pide ingresar de nuevo', () => {
  const dispositivos = async (dni) => (await ctx.pool.query('SELECT COUNT(*) AS n FROM mi_cuenta_dispositivos WHERE documento = ?', [dni]))[0][0].n;

  it('al eliminarla, su celular sale de Mi cuenta al instante (sesión y "mantener mi sesión")', async () => {
    const admin = await ctx.cliente().login('admin');
    const s = await socia();
    const celular = navegador();
    assert.equal((await entrar(celular, s, true)).status, 200);
    assert.equal((await celular.get('/api/publico/mi-cuenta')).status, 200);
    const token = celular.galletas.gf_cuenta;
    assert.equal((await admin.del(`/api/clientes/${s.id}`)).status, 200);
    const r = await celular.get('/api/publico/mi-cuenta');
    assert.equal(r.status, 401, 'la app vuelve a la pantalla de ingreso');
    assert.equal((await navegador({ gf_cuenta: token }).get('/api/publico/mi-cuenta')).status, 401, 'el token guardado ya no sirve');
    assert.equal(await dispositivos(s.dni), 0);
  });

  it('al reactivarla, la sesión de antes no vale: entra de nuevo con su DNI y contraseña', async () => {
    const admin = await ctx.cliente().login('admin');
    const s = await socia();
    const celular = navegador();
    assert.equal((await entrar(celular, s, true)).status, 200);
    const token = celular.galletas.gf_cuenta;
    assert.equal((await admin.del(`/api/clientes/${s.id}`)).status, 200);
    // Vuelve antes de que su celular haga otra petición (por ejemplo, en recepción)
    const re = await admin.post('/api/clientes', { documento: s.dni, nombres: 'Vuelve', apellidos: 'Al Gimnasio', telefono: s.celular });
    assert.ok(re.status < 300, JSON.stringify(re.datos));
    assert.equal((await celular.get('/api/publico/mi-cuenta')).status, 401, 'la sesión vieja no sirve');
    assert.equal((await navegador({ gf_cuenta: token }).get('/api/publico/mi-cuenta')).status, 401, 'el token viejo tampoco');
    // Su contraseña anterior ya no existe: la app le pide crear una nueva (con el código a su correo)
    const sinClave = await navegador().post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'MiClave2026' });
    assert.equal(sinClave.status, 409);
    assert.match(sinClave.datos.error, /contraseña nueva/);
    const nuevo = navegador();
    assert.equal((await entrar(nuevo, s, false)).status, 200);
    assert.equal((await nuevo.get('/api/publico/mi-cuenta')).status, 200, 'ingresando de nuevo, sí');
  });
});
