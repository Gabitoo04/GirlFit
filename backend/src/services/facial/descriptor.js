// =============================================
// GIRL FIT - Formato en que se guarda cada patrón facial
// =============================================
// patrones_faciales.descriptor es binario: los 512 números del rostro como Float32 (4 bytes cada uno, little-endian)
// = 2 KB por patrón. Antes era texto JSON (descriptor_json, 5 a 10 KB) y había que leerlo con JSON.parse cada vez
// que se cargaba la galería. La comparación ya trabajaba en Float32, así que el reconocimiento da lo mismo.

function aBinario(numeros) {
  const b = Buffer.alloc(numeros.length * 4);
  for (let i = 0; i < numeros.length; i++) b.writeFloatLE(numeros[i], i * 4);
  return b;
}

const LITTLE_ENDIAN = require('os').endianness() === 'LE';

// Devuelve un Float32Array, o null si el dato no sirve (vacío o de largo raro)
function deBinario(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length % 4 !== 0) return null;
  const v = new Float32Array(buffer.length / 4);
  // En equipos little-endian (todas las PC comunes) se copian los bytes de una vez; si no, número por número
  if (LITTLE_ENDIAN) new Uint8Array(v.buffer).set(buffer);
  else for (let i = 0; i < v.length; i++) v[i] = buffer.readFloatLE(i * 4);
  return v;
}

module.exports = { aBinario, deBinario };
