// Registro de migraciones: cada archivo se aplica una vez, en la base elegida (aunque traiga "USE girlfit_db;")
// y se nota si alguien lo cambia después. Usa una carpeta temporal con migraciones de juguete.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
require('./helpers/entorno'); // .env y base de pruebas
const mysql = require('mysql2/promise');
const { BD_PRUEBA } = require('./preparar-bd-prueba');

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'girlfit-migraciones-'));
const tabla = `prueba_migracion_${Date.now()}`;
let conn, antes;
const migraciones = require('../src/config/migraciones');
const existe = async (bd) => (await conn.query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [bd, tabla]))[0][0].n > 0;

before(async () => {
  antes = process.env.MIGRACIONES_DIR;
  process.env.MIGRACIONES_DIR = carpeta;
  conn = await mysql.createConnection({ host: process.env.DB_HOST || 'localhost', port: process.env.DB_PORT || 3306, user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '', database: BD_PRUEBA, multipleStatements: true, charset: 'utf8mb4' });
  // Como las migraciones antiguas: con "USE girlfit_db;" adentro
  fs.writeFileSync(path.join(carpeta, '2099-01-01_prueba.sql'), `-- prueba\nUSE girlfit_db;\nCREATE TABLE ${tabla} (id INT);\nINSERT INTO ${tabla} VALUES (1);\n`);
});
after(async () => {
  process.env.MIGRACIONES_DIR = antes;
  try { await conn.query(`DROP TABLE IF EXISTS ${tabla}`); await conn.query("DELETE FROM migraciones_aplicadas WHERE archivo LIKE '2099-%'"); } finally { await conn.end(); }
});

describe('Registro de migraciones', () => {
  it('la nueva aparece pendiente', async () => {
    const e = await migraciones.estado(conn);
    assert.deepEqual(e.pendientes, ['2099-01-01_prueba.sql']);
  });

  it('se aplica SOLO en la base elegida (ignora el USE girlfit_db) y queda anotada', async () => {
    await migraciones.aplicar(conn, '2099-01-01_prueba.sql');
    assert.equal(await existe(BD_PRUEBA), true);
    assert.equal(await existe('girlfit_db'), false, 'la base real no se tocó');
    const e = await migraciones.estado(conn);
    assert.deepEqual(e.pendientes, []);
    assert.deepEqual(e.aplicadas, ['2099-01-01_prueba.sql']);
  });

  it('si alguien cambia el archivo después de aplicarlo, se nota', async () => {
    fs.appendFileSync(path.join(carpeta, '2099-01-01_prueba.sql'), '-- cambio\n');
    assert.deepEqual((await migraciones.estado(conn)).cambiadas, ['2099-01-01_prueba.sql']);
  });

  it('las de documentacion/migraciones están todas anotadas en la base de pruebas', async () => {
    process.env.MIGRACIONES_DIR = '';
    const e = await migraciones.estado(conn);
    process.env.MIGRACIONES_DIR = carpeta;
    assert.ok(e.aplicadas.length >= 50);
    assert.deepEqual(e.pendientes, []);
  });
});
