// CSV para Excel en español: separador ";", BOM UTF-8 (tildes y ñ) y protección contra fórmulas.
function celda(v) {
  let s = v == null ? '' : (v instanceof Date ? v.toLocaleString('es-PE') : String(v));
  if (/^[=+\-@]/.test(s)) s = "'" + s; // un texto que empieza con = se ejecutaría como fórmula al abrirlo
  return '"' + s.replace(/"/g, '""') + '"';
}

// columnas: [['Título', fila => valor], ...]
function generarCSV(columnas, filas) {
  const lineas = [columnas.map(([titulo]) => celda(titulo)).join(';')];
  for (const f of filas) lineas.push(columnas.map(([, valor]) => celda(valor(f))).join(';'));
  return '﻿' + lineas.join('\r\n');
}

function enviarCSV(res, nombre, contenido) {
  const hoy = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${nombre}_${hoy}.csv"`);
  res.send(contenido);
}

module.exports = { generarCSV, enviarCSV };
