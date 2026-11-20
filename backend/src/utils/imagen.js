// ¿Una imagen "data:image/...;base64,..." es de verdad una imagen? Se revisan los primeros bytes (la firma del
// formato), no solo el texto del inicio: así no se guarda como foto un texto u otro archivo con nombre de imagen.
function bytesDe(dataUrl) {
  const i = String(dataUrl || '').indexOf('base64,');
  if (i < 0) return null;
  return Buffer.from(String(dataUrl).slice(i + 7, i + 7 + 64), 'base64');
}
function esImagenReal(dataUrl) {
  const b = bytesDe(dataUrl);
  if (!b || b.length < 12) return false;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const webp = b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  const gif = b.toString('ascii', 0, 4) === 'GIF8';
  return png || jpg || webp || gif;
}

// Foto tomada con el celular (entrega de un pedido, recibo de un gasto): se gira según cómo se tomó, se achica a
// máximo 1280 px y se guarda como JPG sin metadatos (sin GPS ni datos del celular)
const { AppError } = require('./errores');
async function fotoJpeg(buffer, { lado = 1280 } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 100) throw new AppError('No llegó ninguna foto.');
  try {
    return await require('sharp')(buffer, { failOn: 'error' })
      .rotate()
      .resize(lado, lado, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
  } catch (e) {
    throw new AppError('Esa imagen no se pudo leer. Toma otra foto o elige una JPG o PNG.');
  }
}
module.exports = { esImagenReal, fotoJpeg };
