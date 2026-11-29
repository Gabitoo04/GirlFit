// Avisos en el celular (notificaciones locales): se programan en el propio teléfono con los datos que la app
// ya tiene, así llegan aunque la app esté cerrada o el servidor apagado. No usa Firebase ni push del servidor.
//   - Clase reservada: 15 minutos antes de que empiece.
//   - Membresía: 3 días antes de vencer y el mismo día (9:00 a. m.).
// Cada aviso guarda su "grupo" (clases-<id> o membresia-<id>): al recibir datos nuevos se borran los avisos
// de ese grupo y se vuelven a programar, así una reserva cancelada o una renovación no dejan avisos viejos.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { expo } from '../app.json';
import { api } from './api';

const CANAL = 'recordatorios';
let listo = null; // promesa de preparar(): se pide el permiso una sola vez

// Con la app abierta también se muestra el aviso arriba
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false })
});

// Canal de Android (Android 13+ no muestra el pedido de permiso sin un canal creado) y permiso
export function preparar() {
  if (!listo) {
    listo = (async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CANAL, {
          name: 'Recordatorios de clases y membresía',
          importance: Notifications.AndroidImportance.HIGH,
          lightColor: '#AD5577'
        });
      }
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
      return status === 'granted';
    })().catch(() => false);
  }
  return listo;
}

// "2026-10-21" + "18:30" -> fecha local
const momento = (fecha, hora = '00:00') => {
  const [a, m, d] = String(fecha).slice(0, 10).split('-').map(Number);
  const [h, min] = String(hora).split(':').map(Number);
  return new Date(a, m - 1, d, h || 0, min || 0);
};

// Borra los avisos de un grupo y programa los nuevos (solo los que aún no pasaron)
async function reemplazar(grupo, avisos) {
  if (!(await preparar())) return;
  const programados = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(programados
    .filter(n => n.content && n.content.data && n.content.data.grupo === grupo)
    .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  const ahora = Date.now();
  for (const a of avisos) {
    if (a.cuando.getTime() <= ahora) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: a.titulo, body: a.texto, data: { grupo }, color: '#AD5577' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.cuando, channelId: CANAL }
    });
  }
}

// Nombre para el aviso: "tu" si es la propia cuenta, o el nombre de la menor si es un apoderado
const quien = (datos) => {
  const cuenta = (datos.cuentas || []).find(c => c.id === datos.id);
  const nombre = String(datos.nombre || '').split(' ')[0];
  return cuenta && cuenta.menor ? nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase() : null;
};

// Membresía: 3 días antes y el día del vencimiento, a las 9:00
export function programarMembresia(datos) {
  const m = datos && datos.membresia;
  const avisos = [];
  if (m && m.vence && m.situacion !== 'Vencida') {
    const de = quien(datos);
    const vence = momento(m.vence, '09:00');
    const tres = new Date(vence); tres.setDate(tres.getDate() - 3);
    avisos.push({ cuando: tres, titulo: 'Tu membresía vence pronto', texto: de ? `La membresía de ${de} vence en 3 días. Renuévala desde la app o en recepción.` : 'Tu membresía vence en 3 días. Renuévala desde la app o en recepción.' });
    avisos.push({ cuando: vence, titulo: 'Tu membresía vence hoy', texto: de ? `Hoy vence la membresía de ${de}.` : 'Hoy es el último día de tu membresía. ¡Renuévala para seguir entrenando!' });
  }
  return reemplazar('membresia-' + (datos && datos.id), avisos).catch(() => {});
}

// Clases reservadas (no las de lista de espera): 15 minutos antes
export function programarClases(clienteId, clases, datos) {
  const de = datos && datos.id === clienteId ? quien(datos) : null;
  const avisos = (clases || [])
    .filter(c => c.mi_reserva && c.mi_reserva.estado === 'Reservada')
    .map(c => {
      const cuando = momento(c.fecha, c.hora);
      cuando.setMinutes(cuando.getMinutes() - 15);
      return {
        cuando,
        titulo: `${c.nombre} empieza en 15 min`,
        texto: `${de ? de + ': ' : ''}${c.hora}${c.sede ? ' · ' + c.sede : ''}${c.entrenadora ? ' · con ' + c.entrenadora : ''}`
      };
    });
  return reemplazar('clases-' + clienteId, avisos).catch(() => {});
}

// ---------- Avisos del gimnasio (push del servidor) ----------
// Clase nueva, clase cancelada o cambiada, cupo confirmado, pedido en camino o entregado, rutina nueva.
// Llegan por Expo/Firebase aunque la app esté cerrada. Se apagan desde Mi perfil (se guarda en el celular).
const CANAL_AVISOS = 'avisos';
const CLAVE_TOKEN_PUSH = 'girlfit_push_token';
const CLAVE_APAGADO = 'girlfit_push_apagado';

export async function avisosActivados() {
  return (await SecureStore.getItemAsync(CLAVE_APAGADO).catch(() => null)) !== 'si';
}

// Al entrar a la cuenta (y cada vez que abre la app): pide permiso, saca el token del celular y se lo da al servidor
export async function registrarPush() {
  try {
    if (!(await avisosActivados())) return false;
    if (!(await preparar())) return false;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CANAL_AVISOS, {
        name: 'Avisos del gimnasio (clases, pedidos, rutinas)',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#AD5577'
      });
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: expo.extra.eas.projectId });
    await SecureStore.setItemAsync(CLAVE_TOKEN_PUSH, token);
    await api('/api/publico/mi-cuenta/push', { token, plataforma: Platform.OS });
    return true;
  } catch (e) { return false; } // sin Firebase configurado o sin internet: se reintenta la próxima vez
}

// Al salir de la cuenta o al apagar los avisos: el servidor deja de enviar a este celular
export async function quitarPush() {
  const token = await SecureStore.getItemAsync(CLAVE_TOKEN_PUSH).catch(() => null);
  if (token) await api('/api/publico/mi-cuenta/push/quitar', { token }).catch(() => {});
}

export async function cambiarAvisos(si) {
  await SecureStore.setItemAsync(CLAVE_APAGADO, si ? 'no' : 'si');
  if (si) return registrarPush();
  await quitarPush();
  return false;
}

// Tocar un aviso abre la pestaña que dice (clases, rutina, tienda...). También si la app estaba cerrada.
export function alTocarAviso(abrir) {
  // datos.abrir: algo dentro de la pestaña (por ejemplo "renovar" en Inicio, desde el aviso de vencimiento)
  const ir = (r) => { const d = (r && r.notification && r.notification.request.content.data) || {}; if (d.pestana) abrir(d.pestana, d.abrir); };
  Notifications.getLastNotificationResponseAsync().then(ir).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(ir);
  return () => sub.remove();
}
