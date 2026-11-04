// M11: los patrones faciales pasan de texto JSON (descriptor_json, 5 a 10 KB cada uno) a binario Float32
// (descriptor, 2 KB). Con más de 100 clientas y varios patrones por cada una, la galería carga más rápido y la
// base pesa menos. Es en JavaScript porque MySQL no sabe convertir el JSON a Float32.
// Se puede volver a correr si se cortó a medias: cada paso revisa si ya se hizo.
// Un patrón ilegible se borra (la cámara ya lo ignoraba; es biometría, la excepción al borrado lógico).
module.exports = async function migrar(conn, tabla = 'patrones_faciales') {
  const columna = async (nombre) => (await conn.query(
    'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [tabla, nombre]))[0][0].n > 0;

  if (!(await columna('descriptor_json'))) return; // ya estaba convertida
  if (!(await columna('descriptor'))) await conn.query(`ALTER TABLE \`${tabla}\` ADD COLUMN descriptor BLOB NULL AFTER origen`);

  const [filas] = await conn.query(`SELECT id, descriptor_json FROM \`${tabla}\` WHERE descriptor IS NULL`);
  for (const f of filas) {
    let v = null;
    try { v = JSON.parse(f.descriptor_json); } catch (e) { /* ilegible */ }
    if (!Array.isArray(v) || v.length === 0 || v.some(x => typeof x !== 'number' || !isFinite(x))) {
      await conn.query(`DELETE FROM \`${tabla}\` WHERE id = ?`, [f.id]);
      continue;
    }
    const b = Buffer.alloc(v.length * 4);
    v.forEach((x, i) => b.writeFloatLE(x, i * 4));
    await conn.query(`UPDATE \`${tabla}\` SET descriptor = ? WHERE id = ?`, [b, f.id]);
  }
  await conn.query(`ALTER TABLE \`${tabla}\` MODIFY descriptor BLOB NOT NULL, DROP COLUMN descriptor_json`);
};
