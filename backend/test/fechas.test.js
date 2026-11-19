// Fechas (pedido del docente): ninguna fecha absurda (2030, 1800, 31 de febrero) entra al sistema, y cada tipo de
// campo tiene su propio límite (utils/constantes.js -> RANGOS_FECHA; el panel usa los mismos en nucleo/fechas.js)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { FECHA, fechaLocal, sumarDias, sumarAnios, rangoFecha, validarOferta } = require('../src/utils/constantes');
const validar = require('../src/utils/validar');
const { AppError } = require('../src/utils/errores');
const { iniciar } = require('./helpers/entorno');

const hoy = fechaLocal();
const error = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };

describe('Fechas: regla general', () => {
  it('solo fechas reales del calendario, de 1900 a 2 años desde hoy', () => {
    assert.equal(FECHA.test(hoy), true);
    assert.equal(FECHA.test('2030-01-01'), false, 'el ejemplo del docente');
    assert.equal(FECHA.test('2099-12-31'), false);
    assert.equal(FECHA.test('1899-12-31'), false);
    assert.equal(FECHA.test('2026-02-31'), false, 'el 31 de febrero no existe');
    assert.equal(FECHA.test('2026-13-01'), false);
    assert.equal(FECHA.test('20260-01-01'), false, 'año de 5 cifras');
    assert.equal(FECHA.test(sumarAnios(hoy, 2)), true);
    assert.equal(FECHA.test(sumarDias(sumarAnios(hoy, 2), 1)), false);
  });

  it('cada tipo tiene su límite y el mensaje dice entre qué fechas', () => {
    assert.match(error(() => validar.fecha(sumarDias(hoy, 1), { campo: 'La fecha "hasta"', tipo: 'filtro' })), /La fecha "hasta" debe estar entre el 01\/01\/2000 y el \d{2}\/\d{2}\/\d{4}/);
    assert.equal(validar.fecha(hoy, { tipo: 'filtro' }), hoy);
    assert.ok(error(() => validar.fecha(sumarDias(hoy, -1), { tipo: 'proximo' })), 'una clase no puede ser ayer');
    assert.ok(error(() => validar.fecha(sumarDias(sumarAnios(hoy, 1), 1), { tipo: 'proximo' })), 'ni de dentro de más de un año');
    assert.ok(error(() => validar.fecha(sumarDias(hoy, 61), { tipo: 'congelar' })));
    assert.equal(validar.fecha(sumarDias(hoy, 60), { tipo: 'congelar' }), sumarDias(hoy, 60));
    assert.ok(error(() => validar.fecha(sumarAnios(hoy, -111), { tipo: 'nacimiento' })));
    assert.equal(validar.fecha('', { obligatorio: false }), null);
    assert.match(error(() => validar.fecha('', { campo: 'La fecha' })), /obligatoria/);
    assert.deepEqual(rangoFecha('filtro'), ['2000-01-01', hoy]);
  });

  it('el fin de una oferta: desde ahora y hasta 1 año (una ya terminada igual se puede volver a guardar sin cambiarla)', () => {
    assert.match(error(() => validarOferta({ oferta_hasta: '2030-06-01' }, 100, AppError)), /máximo 1 año/);
    assert.match(error(() => validarOferta({ oferta_hasta: '2025-01-15' }, 100, AppError)), /más adelante/);
    const vencida = { oferta_hasta: '2025-01-15' };
    validarOferta(vencida, 100, AppError, new Date(2025, 0, 15, 23, 59)); // la que ya tenía guardada
    assert.equal(vencida.oferta_hasta, '2025-01-15 23:59:00');
  });
});

describe('Fechas: el servidor las rechaza aunque no se usen las pantallas', () => {
  let ctx, admin;
  before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
  after(() => ctx.cerrar());

  it('reportes, caja y auditoría no aceptan 2030 ni el futuro', async () => {
    for (const url of ['/api/reportes/ingresos?desde=2026-01-01&hasta=2030-01-01', `/api/caja?fecha=${sumarDias(hoy, 1)}`, '/api/caja?fecha=2030-01-01']) {
      const r = await admin.get(url);
      assert.equal(r.status, 400, `${url} -> ${r.status}`);
    }
  });

  it('una clase de un solo día en 2030 no se crea', async () => {
    const r = await admin.post('/api/clases', { nombre: 'Evento 2030', hora_inicio: '08:00', duracion_min: 60, cupos: 10, fecha: '2030-03-10' });
    assert.equal(r.status, 400);
  });
});
