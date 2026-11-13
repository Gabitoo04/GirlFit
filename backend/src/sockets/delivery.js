// =============================================
// GIRL FIT - Delivery en vivo (WebSocket, canal "/delivery")
// =============================================
// Usa la misma sesión que la web (cookie): cada conexión es de UNO de estos tres:
//   - Repartidor (portal /repartidor): manda su ubicación ('ubicacion' { lat, lng }) cada pocos segundos mientras
//     lleva pedidos. Se guarda la última y se reenvía SOLO a quienes siguen esos pedidos.
//   - Clienta (Mi cuenta): pide seguir uno de SUS pedidos ('seguir' { venta_id }); se revisa que sea suyo y entra a
//     la sala de ese pedido. Solo recibe la ubicación mientras el pedido va "En camino".
//   - Personal con el módulo Delivery: ve en su mapa dónde va cada repartidor.
// Los cambios de estado (listo, en camino, entregado) siguen llegando por el canal "/web" (área 'delivery' y
// 'cuentas'): cada página vuelve a pedir sus datos con su sesión.
const repartidores = require('../services/repartidorService');
const { obtenerRutasPerfil } = require('../middlewares/authMiddleware');

const CADA_MS = 3000; // como mucho una ubicación cada 3 segundos por repartidor
let ns = null;

// La sesión puede haber cambiado desde que se conectó (salió, le reiniciaron el PIN): se vuelve a leer
const recargar = (socket) => new Promise((ok) => {
  const s = socket.request.session;
  if (!s || typeof s.reload !== 'function') return ok(s);
  s.reload(() => ok(socket.request.session));
});

async function puedeVerPanel(s) {
  if (!s || !s.userId) return false;
  if (s.userPerfil === 'Admin') return true;
  try { return (await obtenerRutasPerfil(s.userPerfil)).has('delivery'); } catch (e) { return false; }
}

function iniciarSocketDelivery(io, sessionMiddleware) {
  ns = io.of('/delivery');
  ns.use((socket, next) => sessionMiddleware(socket.request, {}, next));

  ns.on('connection', async (socket) => {
    const s = socket.request.session || {};
    if (await puedeVerPanel(s)) socket.join('panel');

    // ----- Repartidor -----
    let ultima = 0;
    socket.on('ubicacion', async (d) => {
      const ahora = Date.now();
      if (ahora - ultima < CADA_MS || !d || typeof d !== 'object') return;
      ultima = ahora;
      try {
        const r = await repartidores.deSesion(await recargar(socket));
        if (!r) return socket.emit('sin_sesion');
        const u = await repartidores.guardarUbicacion(r.id, d.lat, d.lng);
        if (!u) return;
        const en = new Date().toISOString();
        for (const id of u.pedidos) ns.to(`venta:${id}`).emit('ubicacion', { venta_id: id, lat: u.lat, lng: u.lng, en });
        ns.to('panel').emit('repartidor', { id: r.id, nombre: `${r.nombres} ${r.apellidos}`, lat: u.lat, lng: u.lng, en, pedidos: u.pedidos });
      } catch (e) { console.error('[delivery] Error guardando la ubicación:', e.message); }
    });

    // ----- Clienta -----
    socket.on('seguir', async (d) => {
      try {
        const sesion = await recargar(socket);
        let cuentas = (sesion && sesion.cuentas) || [];
        // App del celular: sin cookie, con el token que recibió al ingresar
        if (!cuentas.length && socket.handshake.auth && socket.handshake.auth.token) {
          cuentas = await require('../services/dispositivoMiCuentaService').cuentasDeToken(socket.handshake.auth.token, require('../services/miCuentaService').cuentasDe);
        }
        const seg = await repartidores.seguimiento(d && d.venta_id, cuentas);
        if (!seg) return socket.emit('seguimiento', { venta_id: d && d.venta_id, error: 'No encontramos ese pedido en tu cuenta.' });
        socket.join(`venta:${seg.id}`);
        socket.emit('seguimiento', seg);
      } catch (e) { console.error('[delivery] Error al seguir un pedido:', e.message); }
    });
    socket.on('dejar', (d) => { if (d && d.venta_id) socket.leave(`venta:${Number(d.venta_id)}`); });
  });
}

module.exports = { iniciarSocketDelivery };
