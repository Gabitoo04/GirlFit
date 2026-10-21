// Avisos en el celular (notificaciones locales): se programan en el propio teléfono con los datos que la app
// ya tiene, así llegan aunque la app esté cerrada o el servidor apagado. No usa Firebase ni push del servidor.
//   - Clase reservada: 15 minutos antes de que empiece.
//   - Membresía: 3 días antes de vencer y el mismo día (9:00 a. m.).
// Cada aviso guarda su "grupo" (clases-<id> o membresia-<id>): al recibir datos nuevos se borran los avisos
// de ese grupo y se vuelven a programar, así una reserva cancelada o una renovación no dejan avisos viejos.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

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
