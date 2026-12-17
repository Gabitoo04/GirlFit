// =============================================
// GIRL FIT - Notificaciones push de la app de las clientas
// =============================================
// La app registra el token de Expo de cada celular (por cuenta: un apoderado recibe los de las menores a su cargo).
// El servidor envía por el servicio gratuito de Expo (https://exp.host), que entrega por Firebase en Android.
// Avisos: clase nueva, clase cancelada o cambiada, cupo confirmado, pedido en camino o entregado, rutina nueva.
// Enviar nunca debe hacer fallar la acción que lo origina (crear la clase, marcar el pedido...).
// PUSH_SIMULADO=1 (pruebas automáticas): no envía nada, guarda los avisos en `enviados`.
const { pool } = require('../config/db');

const URL_EXPO = 'https://exp.host/--/api/v2/push/send';
const TOKEN_VALIDO = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$/;
const LOTE = 100; // Expo acepta hasta 100 mensajes por pedido
const enviados = [];

// ---------- Registro del celular ----------
async function registrar(cuentas, token, plataforma) {
  const t = String(token || '').trim();
  if (!TOKEN_VALIDO.test(t)) return { ok: false };
  const ids = [...new Set((cuentas || []).map(Number).filter(Boolean))];
  for (const id of ids) {
    await pool.query(
      `INSERT INTO push_dispositivos (cliente_id, token, plataforma) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE usado_en = NOW(), plataforma = VALUES(plataforma)`, [id, t, String(plataforma || '').slice(0, 20) || null]);
  }
  return { ok: true, cuentas: ids.length };
}

// Al salir de la app o al apagar los avisos: ese celular deja de recibir (de todas sus cuentas)
async function quitar(token) {
  const t = String(token || '').trim();
  if (!t) return { ok: true };
  await pool.query('DELETE FROM push_dispositivos WHERE token = ?', [t]);
  return { ok: true };
}

// ---------- Envío ----------
async function tokensDe(clienteIds) {
  const ids = [...new Set((clienteIds || []).map(Number).filter(Boolean))];
  if (!ids.length) return [];
  const [filas] = await pool.query(
    "SELECT DISTINCT d.token FROM push_dispositivos d JOIN clientes c ON c.id = d.cliente_id WHERE d.cliente_id IN (?) AND c.estado = 'Activo'", [ids]);
  return filas.map(f => f.token);
}

// datos.pestana: la pestaña que abre la app al tocar el aviso (inicio, clases, rutina, tienda)
async function aClientes(clienteIds, { titulo, cuerpo, datos = {} }) {
  try {
    const tokens = await tokensDe(clienteIds);
    if (!tokens.length) return 0;
    const { adaptar } = require('../utils/marca'); // gimnasio mixto: sin trato en femenino
    const mensajes = tokens.map(to => ({ to, title: adaptar(String(titulo)).slice(0, 100), body: adaptar(String(cuerpo || '')).slice(0, 300), data: datos, sound: 'default', channelId: 'avisos', priority: 'high' }));
    if (process.env.PUSH_SIMULADO === '1') { enviados.push(...mensajes); return mensajes.length; }
    for (let i = 0; i < mensajes.length; i += LOTE) await enviarLote(mensajes.slice(i, i + LOTE));
    return mensajes.length;
  } catch (e) {
    console.error('[push] No se pudo enviar el aviso:', e.message);
    return 0;
  }
}

async function enviarLote(lote) {
  const r = await fetch(URL_EXPO, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(lote),
    signal: AbortSignal.timeout(15000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('[push] Expo respondió', r.status, JSON.stringify(j).slice(0, 200)); return; }
  // Celulares que ya no existen (desinstalaron la app): se borran para no seguir enviándoles
  const muertos = (j.data || []).map((x, i) => (x && x.status === 'error' && x.details && x.details.error === 'DeviceNotRegistered' ? lote[i].to : null)).filter(Boolean);
  if (muertos.length) await pool.query('DELETE FROM push_dispositivos WHERE token IN (?)', [muertos]);
}

// Socias con membresía vigente hoy (para avisar una clase nueva)
async function sociasVigentes() {
  const [filas] = await pool.query(
    `SELECT DISTINCT cm.cliente_id FROM clientes_membresias cm JOIN push_dispositivos d ON d.cliente_id = cm.cliente_id
     WHERE cm.estado = 'Activa' AND cm.fecha_inicio <= CURDATE() AND cm.fecha_vencimiento >= CURDATE()`);
  return filas.map(f => f.cliente_id);
}

module.exports = { registrar, quitar, aClientes, sociasVigentes, enviados };
