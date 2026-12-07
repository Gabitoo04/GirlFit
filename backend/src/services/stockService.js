// =============================================
// GIRL FIT - Alertas de stock bajo
// =============================================
// Cada producto tiene su mínimo (stock_minimo, 5 por defecto). Cuando el stock llega a ese mínimo (por una venta
// en recepción, una compra en la web o una edición), se avisa por correo a los administradores UNA sola vez
// (productos.alerta_stock_en). Al reponer el stock por encima del mínimo, la marca se borra y volverá a avisar.
// Se revisa después de cada venta y de editar un producto, y cada hora (tareas programadas).
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const emailService = require('./emailService');
const { escaparHtml } = require('../utils/html');

let revisando = null;

// Nunca lanza error: no debe afectar una venta
function revisar() {
  if (revisando) return revisando;
  revisando = (async () => {
    try {
      // Repuestos: se podrá volver a avisar
      await pool.query('UPDATE productos SET alerta_stock_en = NULL WHERE alerta_stock_en IS NOT NULL AND stock > stock_minimo');
      const [bajos] = await pool.query(
        `SELECT id, nombre, presentacion, stock, stock_minimo FROM productos
         WHERE estado = 'Activo' AND stock <= stock_minimo AND alerta_stock_en IS NULL ORDER BY stock, nombre`);
      if (!bajos.length) return 0;
      await require('./notificacionesService').stockBajo(bajos, require('../utils/constantes').fechaLocal()); // campana del panel
      const [admins] = await pool.query("SELECT correo FROM usuarios WHERE perfil = 'Admin' AND estado = 'Activo' AND correo IS NOT NULL");
      const destinos = admins.map(a => a.correo).filter(Boolean);
      if (!destinos.length) return 0;
      const filas = bajos.map(p => [`${p.nombre}${p.presentacion ? ' · ' + p.presentacion : ''}`, p.stock <= 0 ? 'AGOTADO' : `quedan ${p.stock} (mínimo ${p.stock_minimo})`]);
      const enviado = await emailService.enviar({
        to: destinos.join(', '),
        subject: `Stock bajo en la tienda: ${bajos.length} producto${bajos.length === 1 ? '' : 's'} · ${marca()}`,
        html: emailService.plantilla('Stock bajo en la tienda',
          '<p>Estos productos llegaron a su stock mínimo. Repón el stock en <strong>Productos</strong> para seguir vendiéndolos en recepción y en la web.</p>' +
          emailService.detalle(filas) +
          `<p style="font-size:12px; color:#777;">Solo se avisa una vez por producto; volverá a avisar si se repone y vuelve a bajar.${bajos.some(p => p.stock <= 0) ? ' Los agotados ya no se muestran como disponibles en la tienda web.' : ''}</p>`)
      });
      if (enviado) await pool.query('UPDATE productos SET alerta_stock_en = NOW() WHERE id IN (?)', [bajos.map(p => p.id)]);
      if (enviado) console.log(`[stock] aviso de stock bajo: ${bajos.map(p => escaparHtml(p.nombre)).join(', ')}`);
      return enviado ? bajos.length : 0;
    } catch (e) {
      console.error('[stock] Error al revisar el stock:', e.message);
      return 0;
    }
  })().finally(() => { revisando = null; });
  return revisando;
}

// Productos en su mínimo o agotados (dashboard)
async function bajos() {
  const [filas] = await pool.query(
    "SELECT id, nombre, presentacion, stock, stock_minimo FROM productos WHERE estado = 'Activo' AND stock <= stock_minimo ORDER BY stock, nombre");
  return filas;
}

module.exports = { revisar, bajos };
