// Robustez: alguien intenta romper el sistema mandando datos absurdos a TODAS las rutas de la API (las lee del
// código, así una ruta nueva también se prueba). Textos de 100 000 letras, números negativos o gigantes, listas donde
// va un número, objetos donde va un texto, "__proto__", fechas imposibles, ids que no son números...
// Ninguna puede responder 500 ("se cayó"): siempre un mensaje claro (400, 401, 403, 404, 409, 413, 429, o 503 si un
// servicio no está disponible a propósito).
// Corre como administrador (llega más lejos en cada ruta) y sin sesión. Va sobre la base de pruebas.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { iniciar } = require('./helpers/entorno');

const SRC = path.join(__dirname, '../src');
// Cerrarían la sesión de la prueba (no se prueban aquí: tienen las suyas)
const OMITIR = [/\/logout$/, /\/salir$/, /\/api\/mi-perfil\/password$/];

// Todas las rutas de la API: [método, ruta] leídas de app.js y de cada archivo de rutas
function rutas() {
  const app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
  const variables = Object.fromEntries([...app.matchAll(/const (\w+) = require\('\.\/routes\/([\w/]+)'\)/g)].map(m => [m[1], m[2]]));
  const montajes = [...app.matchAll(/app\.use\('(\/api[^']*)',[^\n]*?(?:require\('\.\/routes\/([\w/]+)'\)|(\w+Routes))\)/g)]
    .map(m => ({ prefijo: m[1], archivo: m[2] || variables[m[3]] })).filter(m => m.archivo);
  const lista = new Map();
  for (const { prefijo, archivo } of montajes) {
    const codigo = fs.readFileSync(path.join(SRC, 'routes', archivo + '.js'), 'utf8');
    for (const m of codigo.matchAll(/router\.(get|post|put|delete|patch)\(\s*'([^']+)'/g)) {
      const ruta = (prefijo + m[2]).replace(/\/+$/, '');
      if (!OMITIR.some(re => re.test(ruta))) lista.set(`${m[1].toUpperCase()} ${ruta}`, [m[1].toUpperCase(), ruta]);
    }
  }
  return [...lista.values()];
}

const LARGO = 'A'.repeat(100000);
// Cuerpos venenosos: los nombres de campo más usados del sistema, con tipos y valores que no corresponden
const CAMPOS = ['id', 'cliente_id', 'usuario_id', 'producto_id', 'clase_id', 'venta_id', 'repartidor_id', 'plan_id', 'membresia_id',
  'nombre', 'nombres', 'apellidos', 'documento', 'dni', 'correo', 'telefono', 'celular', 'password', 'pin', 'actual', 'nuevo',
  'monto', 'precio', 'cantidad', 'stock', 'cupos', 'costo', 'descuento_socias', 'fecha', 'desde', 'hasta', 'fecha_nacimiento',
  'hora_inicio', 'entrada', 'salida', 'estado', 'perfil', 'metodo_pago', 'partes', 'carrito', 'patrones', 'patrones_faciales',
  'envio', 'entrega', 'motivo', 'accion', 'opciones', 'codigo', 'token', 'verificacion', 'clave', 'foto', 'imagen', 'lat', 'lng'];
const VENENOS = [
  () => ({}),
  () => [1, 2, 3],
  () => Object.fromEntries(CAMPOS.map(c => [c, { $gt: '' }])),
  () => Object.fromEntries(CAMPOS.map(c => [c, ['x', 1, null]])),
  () => Object.fromEntries(CAMPOS.map(c => [c, LARGO])),
  () => Object.fromEntries(CAMPOS.map(c => [c, -1e308])),
  () => Object.fromEntries(CAMPOS.map(c => [c, '2026-02-31'])),
  () => Object.fromEntries(CAMPOS.map(c => [c, '<script>alert(1)</script>\' OR 1=1 --'])),
  () => JSON.parse('{"__proto__": {"admin": true}, "constructor": {"prototype": {"admin": true}}, "id": "1"}')
];
const IDS = ['1', 'abc', '-1', '99999999999999999999', "1' OR '1'='1"];

let ctx, admin, anonimo;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); anonimo = ctx.cliente(); });
after(() => ctx.cerrar());

async function probar(sesion, metodo, ruta, cuerpo) {
  const url = sesion === 'crudo' ? ruta : ruta;
  const r = await fetch(ctx.base + url, {
    method: metodo, redirect: 'manual',
    headers: { 'content-type': 'application/json', ...(sesion.cookie() ? { cookie: sesion.cookie() } : {}) },
    body: metodo === 'GET' || metodo === 'DELETE' ? undefined : JSON.stringify(cuerpo)
  });
  await r.arrayBuffer().catch(() => null);
  return r.status;
}

describe('Robustez: datos absurdos en todas las rutas', () => {
  it('ninguna ruta responde 500 (como administrador y sin sesión)', { timeout: 15 * 60 * 1000 }, async () => {
    const todas = rutas();
    assert.ok(todas.length > 150, `se encontraron solo ${todas.length} rutas: revisar la lectura de app.js`);
    const caidas = [];
    for (const [metodo, ruta] of todas) {
      const conIds = ruta.includes(':') ? IDS.map(id => ruta.replace(/:\w+/g, encodeURIComponent(id))) : [ruta];
      for (const url of conIds) {
        const cuerpos = metodo === 'GET' || metodo === 'DELETE' ? [null] : VENENOS.map(v => v());
        for (const cuerpo of cuerpos) {
          for (const [quien, sesion] of [['admin', admin], ['anónimo', anonimo]]) {
            const estado = await probar(sesion, metodo, url, cuerpo);
            // 503 es a propósito: "servicio no disponible" (p. ej., sin los modelos faciales en GitHub), no una caída
            if (estado >= 500 && estado !== 503) caidas.push(`${quien} ${metodo} ${url} ${cuerpo ? JSON.stringify(cuerpo).slice(0, 60) : ''} -> ${estado}`);
          }
        }
      }
      // Si una ruta cerró la sesión del admin, se vuelve a entrar para seguir probando las demás
      if ((await admin.get('/api/session')).datos.loggedIn === false) admin = await ctx.cliente().login('admin');
    }
    assert.deepEqual(caidas, [], `rutas que se caen con datos absurdos (${caidas.length})`);
  });
});
