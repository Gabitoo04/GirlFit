// Guía de ejercicios: fotos (inicio y final), pasos en español y músculos que trabaja cada ejercicio.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { iniciar } = require('./helpers/entorno');

const FRONT = path.join(__dirname, '../../frontend/compartido'); // img/ y js/data/
const catalogo = require(path.join(FRONT, 'js/data/ejercicios.json'));
const guias = require('../src/data/guias-ejercicios.json');
let ctx, admin;

before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

// Nombres de ejercicios que usan las plantillas del armador
function ejerciciosDePlantillas() {
  const global = {};
  // Es un módulo del panel React (termina en "export default"): se lee como script sin esa línea
  const fuente = fs.readFileSync(path.join(__dirname, '../../frontend/panel-react/src/datos/plantillas.js'), 'utf8')
    .replace(/export default PLANTILLAS;\s*$/, '');
  new Function('window', fuente + '\nwindow.P = PLANTILLAS;')(global);
  return [...new Set(global.P.flatMap(p => p.dias.flatMap(d => d.musculos.flatMap(m => m.ejercicios))))];
}

describe('Guía de ejercicios: datos', () => {
  it('cada ejercicio de las plantillas tiene 2 fotos y pasos en español', () => {
    const porNombre = new Map(catalogo.map(e => [e.nombre, e]));
    const nombres = ejerciciosDePlantillas();
    assert.ok(nombres.length >= 60, 'las 7 plantillas suman más de 60 ejercicios distintos');
    for (const n of nombres) {
      const e = porNombre.get(n);
      assert.ok(e, `"${n}" está en el catálogo`);
      const g = guias[e.id];
      assert.ok(g && g.fotos.length === 2, `"${n}" tiene fotos`);
      assert.ok(g.pasos && g.pasos.length >= 3, `"${n}" tiene pasos`);
    }
  });

  it('todos los ejercicios con fotos tienen pasos en español', () => {
    const sinPasos = Object.entries(guias).filter(([, g]) => !g.pasos || g.pasos.length < 3).map(([id]) => id);
    assert.deepEqual(sinPasos, []);
  });

  it('todas las fotos de la guía existen y son livianas', () => {
    for (const g of Object.values(guias)) {
      for (const f of g.fotos) {
        const archivo = path.join(FRONT, 'img/ejercicios', f);
        assert.ok(fs.existsSync(archivo), f);
        assert.ok(fs.statSync(archivo).size < 40 * 1024, `${f} pesa menos de 40 KB`);
      }
    }
  });

  it('el mapa del cuerpo conoce todos los músculos del catálogo', () => {
    const ventana = {};
    new Function('window', fs.readFileSync(path.join(FRONT, 'js/mapaCuerpo.js'), 'utf8'))(ventana);
    const conocidos = new Set(ventana.MapaCuerpo.conocidos);
    const faltan = [...new Set(catalogo.flatMap(e => [e.musculo, ...(e.secundarios || [])]))].filter(m => m !== 'Cardio' && !conocidos.has(m));
    assert.deepEqual(faltan, []);
    const svg = ventana.MapaCuerpo.svg('Glúteos', ['Cuádriceps']);
    assert.match(svg, /^<svg/);
    assert.match(svg, /#d6578f/, 'pinta el músculo principal');
    assert.match(svg, /#f4b6d0/, 'pinta los secundarios');
  });
});

describe('Guía de ejercicios: API pública', () => {
  it('entrega fotos, pasos, músculos y equipo (sin iniciar sesión)', async () => {
    const r = await ctx.cliente().get('/api/publico/ejercicios/guia?nombre=' + encodeURIComponent('Sentadilla con barra'));
    assert.equal(r.status, 200);
    assert.equal(r.datos.musculo, 'Glúteos');
    assert.ok(r.datos.secundarios.includes('Cuádriceps'));
    assert.equal(r.datos.fotos.length, 2);
    assert.ok(r.datos.pasos.length >= 3);
    assert.match(r.datos.fuente_fotos, /dominio público/);
    const foto = await ctx.cliente().crudo(r.datos.fotos[0]);
    assert.equal(foto.status, 200);
    assert.equal(foto.headers.get('content-type'), 'image/webp');
  });

  it('miniaturas para el armador y las plantillas: una foto por ejercicio con guía', async () => {
    const r = await ctx.cliente().get('/api/publico/ejercicios/fotos');
    assert.equal(r.status, 200);
    assert.equal(Object.keys(r.datos).length, Object.keys(guias).length);
    assert.deepEqual(r.datos['Sentadilla con barra'], { foto: '/img/ejercicios/43-0.webp', musculo: 'Glúteos' });
  });

  it('un ejercicio sin fotos igual muestra músculos y equipo; uno inexistente da 404', async () => {
    const sinGuia = catalogo.find(e => !guias[e.id]);
    const r = await ctx.cliente().get('/api/publico/ejercicios/guia?nombre=' + encodeURIComponent(sinGuia.nombre));
    assert.equal(r.status, 200);
    assert.deepEqual([r.datos.fotos, r.datos.pasos], [[], null]);
    assert.ok(r.datos.musculo);
    assert.equal((await ctx.cliente().get('/api/publico/ejercicios/guia?nombre=No%20existe')).status, 404);
  });

  it('el correo de la rutina invita a ver la guía en Mi cuenta; si es menor sin correo, le llega al apoderado', async () => {
    const email = require('../src/services/emailService');
    const rutina = (await admin.post('/api/rutinas', { nombre: 'Rutina Guía Prueba', dias_semana: 'Lunes', grupos_musculares: 'Piernas',
      ejercicios: JSON.stringify([{ diaSemana: 1, musculos: [{ nombre: 'Glúteos', ejercicios: ['Sentadilla con barra'] }] }]), estado: 'Activa' })).datos;
    const m = await ctx.crearClienta();
    const apoderado = `papa.guia.${m.dni}@prueba.com`;
    await ctx.pool.query('UPDATE clientes SET correo = NULL, apoderado_correo = ?, apoderado_nombre = ? WHERE id = ?', [apoderado, 'Luis Padre', m.id]);
    const r = await admin.post('/api/rutinas/asignaciones', { rutina_id: rutina.id, cliente_id: m.id });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    let c;
    for (let i = 0; i < 30 && !c; i++) { await new Promise(ok => setTimeout(ok, 50)); c = (email.enviados || []).find(x => x.to === apoderado); }
    assert.ok(c, 'la rutina le llegó al apoderado');
    assert.match(c.html, /Mi cuenta/);
    assert.match(c.html, /Hola, Luis/);
  });
});
