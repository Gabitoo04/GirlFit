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
module.exports = { esImagenReal };
