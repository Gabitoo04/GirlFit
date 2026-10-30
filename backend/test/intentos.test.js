// Contadores de intentos con muchas peticiones a la vez (ráfaga en paralelo): los límites se respetan igual.
// Antes cada petición leía el contador, comparaba y recién después sumaba: una ráfaga probaba muchos códigos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { iniciar } = require('./helpers/entorno');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

const RAFAGA = 20;
const enParalelo = (n, fn) => Promise.allSettled(Array.from({ length: n }, (_, i) => fn(i)));
const mensajes = (rs) => rs.map(r => (r.status === 'rejected' ? r.reason.message : 'ok'));

async function trabajador() {
  const correo = `intentos${Date.now()}${Math.floor(Math.random() * 1000)}@girlfit.test`;
  const [r] = await ctx.pool.query("INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES ('Intentos Prueba', ?, ?, 'Recepcionista', 'Activo')",
    [correo, await bcrypt.hash('Clave12345', 10)]);
  return { id: r.insertId, correo };
}

describe('Código de correo (Mi cuenta, inscripción y compras web)', () => {
  const verificacion = require('../src/services/verificacionCorreoService');

  it('una ráfaga de códigos equivocados solo revisa 5; después ni el correcto sirve', async () => {
    const correo = `rafaga${Date.now()}@gmail.com`;
    await verificacion.solicitar(correo); // código fijo de pruebas: 123456
    const rs = mensajes(await enParalelo(RAFAGA, () => verificacion.verificar(correo, '000000')));
    assert.equal(rs.filter(m => /Código incorrecto/.test(m)).length, 5, rs.join(' | '));
    assert.equal(rs.filter(m => /Demasiados intentos/.test(m)).length, RAFAGA - 5);
    await assert.rejects(verificacion.verificar(correo, '123456'), /Demasiados intentos/);
  });

  it('dos aciertos a la vez dan una sola verificación', async () => {
    const correo = `doble${Date.now()}@gmail.com`;
    await verificacion.solicitar(correo);
    const rs = await enParalelo(2, () => verificacion.verificar(correo, '123456'));
    assert.equal(rs.filter(r => r.status === 'fulfilled').length, 1);
  });
});

describe('Código de recuperación del personal', () => {
  const recuperacion = require('../src/services/recuperacionService');
  const codigo = async (id) => (await ctx.pool.query('SELECT id, codigo, intentos, usado FROM codigos_recuperacion WHERE usuario_id = ? ORDER BY id DESC LIMIT 1', [id]))[0][0];

  it('una ráfaga de códigos equivocados solo revisa 5 y el código queda inutilizado', async () => {
    const t = await trabajador();
    await recuperacion.solicitar(t.correo);
    const c = await codigo(t.id);
    const malo = c.codigo === '000000' ? '111111' : '000000';
    const rs = mensajes(await enParalelo(RAFAGA, () => recuperacion.validar(t.correo, malo, false)));
    assert.equal(rs.filter(m => /Te quedan|Se agotaron/.test(m)).length, RAFAGA);
    const despues = await codigo(t.id);
    assert.equal(despues.intentos, 5, 'solo 5 intentos revisados');
    assert.equal(despues.usado, 1, 'código inutilizado');
    await assert.rejects(recuperacion.validar(t.correo, c.codigo, false), /inválido|agotaron|incorrecto/i);
  });

  it('quien se equivoca 4 veces y acierta puede igual cambiar su contraseña', async () => {
    const t = await trabajador();
    await recuperacion.solicitar(t.correo);
    const c = await codigo(t.id);
    const malo = c.codigo === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) await assert.rejects(recuperacion.validar(t.correo, malo, false));
    await recuperacion.validar(t.correo, c.codigo, false); // paso 1: verifica el código
    await recuperacion.restablecer(t.correo, c.codigo, 'Nueva12345'); // paso 2: cambia la contraseña
    assert.equal((await codigo(t.id)).usado, 1);
    await assert.rejects(recuperacion.restablecer(t.correo, c.codigo, 'Otra12345'), 'el código no sirve dos veces');
  });
});

describe('Contraseñas equivocadas a la vez', () => {
  it('personal: la ráfaga bloquea la cuenta y cuenta cada intento', async () => {
    const t = await trabajador();
    const auth = require('../src/services/authService');
    await enParalelo(8, () => auth.login(t.correo, 'Mala12345'));
    const [[u]] = await ctx.pool.query('SELECT intentos_fallidos, bloqueado_hasta > NOW() AS bloqueado FROM usuarios WHERE id = ?', [t.id]);
    assert.equal(u.intentos_fallidos, 8, 'cada intento cuenta');
    assert.equal(u.bloqueado, 1, 'cuenta bloqueada');
    await assert.rejects(auth.login(t.correo, 'Clave12345'), /bloqueada/, 'ni con la contraseña correcta mientras dura el bloqueo');
    const [[{ n }]] = await ctx.pool.query("SELECT COUNT(*) AS n FROM bitacora WHERE usuario_id = ? AND accion = 'BLOQUEO'", [t.id]);
    assert.equal(n, 1, 'un solo aviso de bloqueo');
  });

  it('Mi cuenta: la ráfaga bloquea el ingreso', async () => {
    const miCuenta = require('../src/services/miCuentaService');
    const c = await ctx.crearClienta();
    const [[{ documento }]] = await ctx.pool.query('SELECT documento FROM clientes WHERE id = ?', [c.id]);
    await ctx.pool.query('INSERT INTO mi_cuenta_claves (documento, password_hash) VALUES (?, ?)', [documento, await bcrypt.hash('MiClave2026', 10)]);
    await enParalelo(RAFAGA, () => miCuenta.ingresar({ usuario: documento, password: 'Mala2026' }));
    await assert.rejects(miCuenta.ingresar({ usuario: documento, password: 'MiClave2026' }), /Demasiados intentos/);
  });
});

describe('Límite de intentos por IP', () => {
  const express = require('express');
  const { limitarIntentos } = require('../src/middlewares/limitarIntentos');

  async function servidor(estado) {
    const app = express();
    let atendidas = 0;
    app.post('/x', limitarIntentos({ nombre: 'prueba', maxFallos: 3, ventanaMs: 60000, mensaje: 'Basta.' }), async (req, res) => {
      atendidas++;
      await new Promise(r => setTimeout(r, 50)); // como un bcrypt o una consulta lenta
      res.status(estado).json({});
    });
    const s = await new Promise(r => { const x = app.listen(0, () => r(x)); });
    const url = `http://localhost:${s.address().port}/x`;
    return { pedir: () => fetch(url, { method: 'POST' }).then(r => r.status), atendidas: () => atendidas, cerrar: () => s.close() };
  }

  it('una ráfaga de fallos: solo maxFallos llegan a atenderse', async () => {
    const s = await servidor(400);
    try {
      const estados = await Promise.all(Array.from({ length: 10 }, s.pedir));
      assert.equal(s.atendidas(), 3);
      assert.equal(estados.filter(e => e === 429).length, 7);
    } finally { s.cerrar(); }
  });

  it('las peticiones que salen bien no gastan intentos', async () => {
    const s = await servidor(200);
    try {
      for (let i = 0; i < 6; i++) assert.equal(await s.pedir(), 200);
      assert.equal(s.atendidas(), 6);
    } finally { s.cerrar(); }
  });
});
