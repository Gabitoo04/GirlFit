// Validación de datos de personas: reglas (unidad) y su aplicación en Clientes, Inscripción y Usuarios.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const v = require('../src/utils/validar');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan;
const dniNuevo = () => String(75000000 + Math.floor(Math.random() * 999999));

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
});
after(() => ctx.cerrar());

describe('Números (montos y enteros)', () => {
  it('monto: hasta 2 decimales, sin notación científica, negativos ni redondeos silenciosos', () => {
    assert.equal(v.monto('49.90'), 49.9);
    assert.equal(v.monto(49.9), 49.9);
    assert.equal(v.monto(0.1 + 0.2), 0.3, 'un número calculado con 2 decimales reales se acepta');
    // "12,50" sí vale (coma decimal); "12,505" no (3 decimales)
    for (const malo of ['1e3', '10.999', '12,505', '+5', 'abc', ' . ', 10.999]) assert.throws(() => v.monto(malo), /decimales/, String(malo));
    assert.throws(() => v.monto(-5), /mayor a 0/);
    assert.throws(() => v.monto('-5'), /mayor a 0/);
    assert.throws(() => v.monto(0), /mayor a 0/);
    assert.equal(v.monto(0, { min: 0, permiteMin: true }), 0, 'el efectivo contado en caja puede ser 0');
    assert.throws(() => v.monto(200000, { max: 100000 }), /no puede pasar/);
  });

  it('entero: sin decimales ni notación científica, dentro del rango', () => {
    assert.equal(v.entero('15'), 15);
    for (const malo of ['2.5', '1e3', '7.9', '+3', 'x']) assert.throws(() => v.entero(malo), /entero/, malo);
    assert.throws(() => v.entero(-4, { min: 0 }), /entre 0/);
    assert.equal(v.entero('', { porDefecto: 0 }), 0);
  });

  it('la API los aplica: productos, planes, sedes, espacios, pagos y caja', async () => {
    const rechazados = [
      ['/api/productos', { nombre: 'Num A', categoria: 'Suplementos', precio: '1e3', stock: 3 }],
      ['/api/productos', { nombre: 'Num B', categoria: 'Suplementos', precio: 10.999, stock: 1 }],
      ['/api/productos', { nombre: 'Num C', categoria: 'Suplementos', precio: 10, stock: 2.5 }],
      ['/api/productos', { nombre: 'Num D', categoria: 'Suplementos', precio: 10, precio_oferta: '5e0', stock: 1 }],
      ['/api/catalogo', { nombre: 'Plan Num', precio: 50, duracion_dias: '30.5' }],
      ['/api/sedes', { nombre: 'Sede Num', direccion: 'Av. 1', orden: 99999999 }],
      ['/api/espacios', { nombre: 'Espacio Num', orden: -5 }],
      ['/api/pagos', { cliente_id: 1, monto: '1e2', metodo_pago: 'Efectivo', concepto: 'x' }],
      ['/api/caja/cerrar', { fecha: '2026-01-01', declarado_efectivo: '-1' }]
    ];
    for (const [url, cuerpo] of rechazados) {
      const r = await admin.post(url, cuerpo);
      assert.equal(r.status, 400, `${url} ${JSON.stringify(cuerpo)} -> ${r.status} ${JSON.stringify(r.datos)}`);
    }
    // Lo correcto se sigue aceptando (texto con decimales y orden vacío = 0)
    const ok = await admin.post('/api/productos', { nombre: 'Num Válido', categoria: 'Suplementos', precio: '49.90', stock: '7' });
    assert.equal(ok.status, 201, JSON.stringify(ok.datos));
    assert.equal((await admin.post('/api/espacios', { nombre: 'Espacio Válido', orden: '' })).status, 201);
  });
});

describe('Reglas', () => {
  it('DNI: 8 dígitos', () => {
    assert.equal(v.dni(' 7123 4567 '), '71234567');
    for (const malo of ['1234567', '123456789', 'abcdefgh']) assert.throws(() => v.dni(malo), /8 dígitos/);
    assert.throws(() => v.dni(''), /obligatorio/);
    assert.equal(v.dni('', { obligatorio: false }), null);
  });

  it('celular: 9 dígitos empezando en 9, acepta +51 y espacios', () => {
    assert.equal(v.celular('987 654 321'), '987654321');
    assert.equal(v.celular('+51 987654321'), '987654321');
    for (const malo of ['87654321', '887654321', '98765432a']) assert.throws(() => v.celular(malo), /9 dígitos/);
    assert.equal(v.celular(''), null);
  });

  it('correo con dominio válido, se guarda en minúsculas', () => {
    assert.equal(v.correo(' Ana.Perez@Gmail.COM '), 'ana.perez@gmail.com');
    for (const malo of ['irvin@eduardo', 'sin-arroba.com', 'a@b.c', 'a b@gmail.com']) assert.throws(() => v.correo(malo), /no es válido/);
  });

  it('nombre: solo letras (con tildes, ñ, apóstrofo y guion)', () => {
    assert.equal(v.nombrePersona('  María   José  Ñahui-D\'Angelo '), "María José Ñahui-D'Angelo");
    for (const malo of ['Ana123', '<script>', 'Jo', '@@@']) assert.throws(() => v.nombrePersona(malo));
  });
});

describe('Clientes', () => {
  const base = () => ({ documento: dniNuevo(), nombre: 'Clienta Válida', telefono: '987654321', correo: `valida${Date.now()}@gmail.com`, direccion: 'Av. Lima 123' });

  it('rechaza DNI, celular, correo o nombre inválidos con un mensaje claro', async () => {
    const casos = [
      [{ documento: '123' }, /DNI/],
      [{ telefono: '12345' }, /teléfono/],
      [{ correo: 'ana@correo' }, /correo/],
      [{ nombre: 'Ana 123' }, /nombre/]
    ];
    for (const [cambio, mensaje] of casos) {
      const r = await admin.post('/api/clientes', { ...base(), ...cambio });
      assert.equal(r.status, 400, JSON.stringify(cambio));
      assert.match(r.datos.error, mensaje);
    }
  });

  it('guarda los datos limpios (espacios, +51, correo en minúsculas)', async () => {
    const d = { ...base(), nombre: '  Lucía   Ramos ', telefono: '+51 912 345 678', correo: `LUCIA.${Date.now()}@Gmail.com` };
    const r = await admin.post('/api/clientes', d);
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT nombre, telefono, correo FROM clientes WHERE id = ?', [r.datos.data.id]);
    assert.equal(c.nombre, 'Lucía Ramos');
    assert.equal(c.telefono, '912345678');
    assert.equal(c.correo, d.correo.toLowerCase());
  });

  it('al editar también valida', async () => {
    const r = await admin.post('/api/clientes', base());
    const e = await admin.put(`/api/clientes/${r.datos.data.id}`, { ...base(), documento: r.datos.data.documento, correo: 'malo@x' });
    assert.equal(e.status, 400);
  });
});

describe('Inscripción y Usuarios', () => {
  it('inscripción con celular inválido se rechaza', async () => {
    const r = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05',  documento: dniNuevo(), nombre: 'Nueva Socia', telefono: '12', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /teléfono/);
  });

  it('inscripción web con datos inválidos se rechaza antes de cobrar', async () => {
    const [[p]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const r = await ctx.cliente().post('/api/publico/inscripcion', { documento: '12', nombre: 'Nueva Socia', telefono: '912345678', correo: 'nueva@gmail.com', plan_id: p.id, acepta_terminos: true, token: 'x', clave: 'clave-de-prueba-123456' });
    assert.equal(r.status, 400);
    const [[{ n }]] = await ctx.pool.query("SELECT COUNT(*) n FROM transacciones_pasarela WHERE clave_idempotencia = 'clave-de-prueba-123456'");
    assert.equal(n, 0);
  });

  it('usuario del staff: correo y DNI se validan', async () => {
    const base = { nombre: 'Staff Prueba', correo: `staff${Date.now()}@girlfit.pe`, perfil: 'Recepcionista', password: 'Clave12345', dni: '45678912' };
    assert.equal((await admin.post('/api/usuarios', { ...base, correo: 'staff@sin' })).status, 400);
    assert.equal((await admin.post('/api/usuarios', { ...base, dni: '123' })).status, 400);
    const ok = await admin.post('/api/usuarios', base);
    assert.equal(ok.status, 201, JSON.stringify(ok.datos));
  });
});

// Lo que escribe una clienta de verdad (celular, copiar y pegar, teclado de iPhone)
describe('Campos como los escribe una persona', () => {
  const v = require('../src/utils/validar');
  it('apellidos cortos reales (Li, Wu) se aceptan', () => {
    assert.deepEqual(v.nombresApellidos({ nombres: 'Ana', apellidos: 'Li' }), { nombres: 'Ana', apellidos: 'Li', nombre: 'Ana Li' });
  });
  it('tildes escritas aparte (iPhone/Mac), espacios invisibles y de más: se limpian', () => {
    const r = v.nombresApellidos({ nombres: '  José   Ana​Maria ', apellidos: 'Pérez­' });
    assert.deepEqual([r.nombres, r.apellidos], ['José Ana Maria', 'Pérez']);
  });
  it('números de ancho completo y espacios en DNI y celular', () => {
    assert.equal(v.dni('１２３４５６７８'), '12345678');
    assert.equal(v.celular('987 654 321'), '987654321');
  });
  it('montos con coma decimal ("10,50") valen 10.50', () => {
    assert.equal(v.monto('10,50'), 10.5);
    assert.throws(() => v.monto('1,234,50'));
  });
  it('correos imposibles se rechazan (dos puntos seguidos, punto junto a la @)', () => {
    for (const c of ['ana..b@gmail.com', '.ana@gmail.com', 'ana.@gmail.com', 'ana@.gmail.com']) assert.throws(() => v.correo(c), c);
    assert.equal(v.correo(' Ana.B@Gmail.COM '), 'ana.b@gmail.com');
  });
});

describe('Nombres de cosas (productos, membresías, clases, rutinas, sedes, espacios)', () => {
  it('regla: mínimo 3 caracteres y 2 letras; los números pueden ir junto a letras', () => {
    for (const malo of ['1', 'x', 'B1', '123', '12 3', '--.', 'A 1']) assert.throws(() => v.nombreCosa(malo), JSON.stringify(malo));
    for (const bueno of ['Box 2', 'Proteína B12', 'Agua 1 L', 'Yoga']) assert.equal(v.nombreCosa(` ${bueno} `), bueno);
    assert.throws(() => v.nombreCosa(''), /obligatorio/);
    assert.equal(v.nombreCosa('', { obligatorio: false }), null);
  });

  it('el servidor rechaza "1" o "123" como nombre en cada módulo', async () => {
    const casos = [
      ['/api/productos', (n) => ({ nombre: n, categoria: 'Bebidas', precio: 5, stock: 1 })],
      ['/api/catalogo', (n) => ({ nombre: n, precio: 90, duracion_dias: 30 })],
      ['/api/clases', (n) => ({ nombre: n, dia_semana: 1, hora_inicio: '07:00', duracion_min: 60, cupos: 10, confirmar_cruce: true })],
      ['/api/rutinas', (n) => ({ nombre: n, dias_semana: 'Lunes', grupos_musculares: 'Pecho', ejercicios: 'Press', estado: 'Activa' })],
      ['/api/sedes', (n) => ({ nombre: n, direccion: 'Av. Balta 123' })],
      ['/api/espacios', (n) => ({ nombre: n, descripcion: 'Prueba' })]
    ];
    for (const [url, cuerpo] of casos) {
      for (const malo of ['1', '123']) {
        const r = await admin.post(url, cuerpo(malo));
        assert.equal(r.status, 400, `${url} con "${malo}": ${JSON.stringify(r.datos)}`);
        assert.match(JSON.stringify(r.datos), /al menos (3 caracteres|2 letras)/, url);
      }
    }
    // Al editar también: un producto no puede quedar con nombre "1"
    const p = await admin.post('/api/productos', { nombre: `Agua ${Date.now()}`, categoria: 'Bebidas', precio: 5, stock: 1 });
    assert.ok([200, 201].includes(p.status), JSON.stringify(p.datos));
    const id = (p.datos && (p.datos.id || (p.datos.producto && p.datos.producto.id)));
    assert.ok(id, JSON.stringify(p.datos));
    assert.equal((await admin.put(`/api/productos/${id}`, { nombre: '1' })).status, 400);
  });
});

describe('Textos que deben parecer reales (direcciones, motivos, reclamos)', () => {
  it('regla: rechaza ".", "aaa", "111" o una sola letra; acepta textos normales', () => {
    for (const malo of ['.', '...', 'aaa', 'AAA a', '111', 'A', '-- --']) assert.throws(() => v.textoLibre(malo, { campo: 'X', real: true }), JSON.stringify(malo));
    for (const bueno of ['Jr. Las Flores 456', 'Mz A Lt 5', 'Casa verde', 'Ok']) assert.equal(v.textoLibre(bueno, { campo: 'X', real: true }), bueno);
    assert.throws(() => v.textoLibre('Av. 1', { campo: 'La dirección', real: true, min: 6 }), /muy corto/);
    assert.equal(v.textoLibre('', { campo: 'X', real: true }), null, 'vacío y opcional sigue valiendo');
    assert.equal(v.textoLibre('.', { campo: 'X' }), '.', 'sin real: true no cambia nada');
  });

  it('el servidor lo aplica: sede con dirección "...", reclamo con detalle "aaa"', async () => {
    const sede = await admin.post('/api/sedes', { nombre: 'Sede Prueba Texto', direccion: '...' });
    assert.equal(sede.status, 400, JSON.stringify(sede.datos));
    assert.match(JSON.stringify(sede.datos), /dirección/i);
    const r = await ctx.cliente().post('/api/publico/reclamaciones', { nombre: 'Ana Torres', documento: dniNuevo(), domicilio: 'Av. Balta 123', correo: 'ana@gmail.com',
      tipo_bien: 'Servicio', bien_descripcion: 'Membresía', tipo: 'Reclamo', detalle: 'aaaaaaaaaaaa', pedido: 'Que me devuelvan', acepto: true });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
    assert.match(JSON.stringify(r.datos), /detalle/i);
  });
});
