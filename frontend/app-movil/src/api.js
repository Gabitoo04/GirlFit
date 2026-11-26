// Conexión con el servidor de GIRL FIT.
// La app usa los mismos servicios que "Mi cuenta" de la web (/api/publico/mi-cuenta/...). En vez de cookies,
// manda un token en la cabecera "Authorization: Bearer ..." que el servidor le dio al ingresar. El token se guarda
// cifrado en el celular con SecureStore.
import * as SecureStore from 'expo-secure-store';
import { API_URL } from './config';

const CLAVE_TOKEN = 'girlfit_token';

export const guardarToken = (token) => SecureStore.setItemAsync(CLAVE_TOKEN, token);
export const leerToken = () => SecureStore.getItemAsync(CLAVE_TOKEN);
export const borrarToken = () => SecureStore.deleteItemAsync(CLAVE_TOKEN);

// Error con el código HTTP (401 = la sesión ya no es válida)
// titulo: solo cuando no hubo respuesta ("Sin conexión" o "Volvemos en un momento")
export class ErrorApi extends Error {
  constructor(mensaje, estado, titulo = null) { super(mensaje); this.estado = estado; this.titulo = titulo; }
}

// Sin respuesta de GIRL FIT: ¿el celular tiene internet? Así no se culpa al internet de la clienta
// cuando el que no responde es el servidor del gimnasio.
async function hayInternet() {
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), 4000);
  try {
    const r = await fetch('https://clients3.google.com/generate_204', { method: 'HEAD', signal: control.signal });
    return r.status === 204 || r.ok;
  } catch (e) { return false; } finally { clearTimeout(limite); }
}
async function errorSinRespuesta() {
  return await hayInternet()
    ? new ErrorApi('Estamos haciendo mejoras en GIRL FIT. Inténtalo de nuevo en unos minutos.', 0, 'Volvemos en un momento')
    : new ErrorApi('Revisa tu internet o tus datos móviles e inténtalo de nuevo.', 0, 'Sin conexión');
}

// Petición a la API: GET si no hay cuerpo, POST si lo hay. Devuelve el JSON o lanza ErrorApi con el mensaje del servidor.
export async function api(ruta, cuerpo) {
  const token = await leerToken();
  let respuesta;
  try {
    respuesta = await fetch(API_URL + ruta, {
      method: cuerpo ? 'POST' : 'GET',
      headers: {
        Accept: 'application/json',
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    });
  } catch (e) {
    throw await errorSinRespuesta();
  }
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new ErrorApi(datos.error || 'Algo salió mal. Inténtalo de nuevo.', respuesta.status);
  return datos;
}

// Atajos para cada servicio de Mi cuenta
export const miCuenta = {
  // usuario: DNI o correo. app: true -> el servidor devuelve un token de 30 días (renovable con el uso)
  ingresar: (usuario, password) => api('/api/publico/mi-cuenta/ingresar', { usuario, password, app: true }),
  // Primera vez u olvidó su contraseña: código al correo registrado y luego la crea
  pedirCodigo: (usuario) => api('/api/publico/mi-cuenta/codigo', { usuario }),
  crearClave: (usuario, codigo, password) => api('/api/publico/mi-cuenta/clave', { usuario, codigo, password, app: true }),
  resumen: (clienteId) => api('/api/publico/mi-cuenta' + (clienteId ? `?cliente=${clienteId}` : '')),
  // Cambiar su correo y su celular: si cambia el correo, primero se confirma con un código que le llega
  pedirCodigoCorreo: (correo) => api('/api/publico/correo/codigo', { correo }),
  verificarCorreo: (correo, codigo) => api('/api/publico/correo/verificar', { correo, codigo }),
  guardarDatos: (clienteId, cuerpo) => api('/api/publico/mi-cuenta/datos', { ...cuerpo, cliente_id: clienteId }),
  clases: (clienteId) => api('/api/publico/mi-cuenta/clases' + (clienteId ? `?cliente=${clienteId}` : '')),
  reservar: (clienteId, clase_id, fecha) => api('/api/publico/mi-cuenta/reservas', { cliente_id: clienteId, clase_id, fecha }),
  cancelar: (clienteId, reservaId) => api(`/api/publico/mi-cuenta/reservas/${reservaId}/cancelar`, { cliente_id: clienteId }),
  progreso: (clienteId) => api('/api/publico/mi-cuenta/progreso' + (clienteId ? `?cliente=${clienteId}` : '')),
  comunidad: (clienteId) => api(`/api/publico/mi-cuenta/comunidad?cliente=${clienteId}`), // racha, retos, cupones y Trae a tu amiga
  // Rutina según su ciclo (solo lo ve ella): fase de hoy, activarlo/ajustar, "me llegó el periodo", corregir y borrar todo
  ciclo: (clienteId) => api(`/api/publico/mi-cuenta/ciclo?cliente=${clienteId}`),
  guardarCiclo: (clienteId, cuerpo) => api('/api/publico/mi-cuenta/ciclo', { ...cuerpo, cliente_id: clienteId }),
  registrarPeriodo: (clienteId, fecha) => api('/api/publico/mi-cuenta/ciclo/periodo', { cliente_id: clienteId, fecha }),
  quitarPeriodo: (clienteId, fecha) => api('/api/publico/mi-cuenta/ciclo/periodo/quitar', { cliente_id: clienteId, fecha }),
  borrarCiclo: (clienteId) => api('/api/publico/mi-cuenta/ciclo/borrar', { cliente_id: clienteId }),
  marcarEntrenamiento: (clienteId, minutos) => api('/api/publico/mi-cuenta/entrenamientos', { cliente_id: clienteId, minutos }),
  deshacerEntrenamiento: (clienteId) => api('/api/publico/mi-cuenta/entrenamientos/deshacer', { cliente_id: clienteId }),
  // Historial de pagos (10 por página) y enlace de 10 minutos para descargar el váucher en el navegador
  pagos: (clienteId, pagina = 1) => api(`/api/publico/mi-cuenta/pagos?cliente=${clienteId}&pagina=${pagina}`),
  // App: por periodo y de a pocos, como las asistencias (se ven 5 y "Ver más" trae 10 más)
  pagosPeriodo: (clienteId, periodo, desde = 0, cantidad = 5) =>
    api(`/api/publico/mi-cuenta/pagos?cliente=${clienteId}&periodo=${periodo}&desde=${desde}&cantidad=${cantidad}`),
  enlaceVoucher: (clienteId, pagoId) => api(`/api/publico/mi-cuenta/pagos/${pagoId}/enlace`, { cliente_id: clienteId }),
  // Asistencias por periodo (semana, mes, mes_pasado, todo): desde = cuántas ya se muestran
  asistencias: (clienteId, periodo, desde = 0, cantidad = 5) =>
    api(`/api/publico/mi-cuenta/asistencias?cliente=${clienteId}&periodo=${periodo}&desde=${desde}&cantidad=${cantidad}`),
  // Pedidos de la tienda con su seguimiento (Por enviar -> En camino -> Entregado)
  pedidos: (clienteId) => api(`/api/publico/mi-cuenta/pedidos?cliente=${clienteId}`),
  cancelarPedido: (pedidoId) => api(`/api/publico/mi-cuenta/pedidos/${pedidoId}/cancelar`, {}),
  seguimiento: (pedidoId) => api(`/api/publico/mi-cuenta/pedidos/${pedidoId}/seguimiento`),
  // Rutinas propias (aparte de la de la entrenadora), plantillas del gimnasio y catálogo de ejercicios
  rutinasPropias: (clienteId) => api(`/api/publico/mi-cuenta/rutinas-propias?cliente=${clienteId}`),
  plantillasRutina: () => api('/api/publico/mi-cuenta/rutinas-propias/plantillas'),
  catalogoEjercicios: () => api('/api/publico/ejercicios/catalogo'),
  crearRutina: (clienteId, cuerpo) => api('/api/publico/mi-cuenta/rutinas-propias', { ...cuerpo, cliente_id: clienteId }),
  guardarRutina: (clienteId, id, cuerpo) => api(`/api/publico/mi-cuenta/rutinas-propias/${id}`, { ...cuerpo, cliente_id: clienteId }),
  eliminarRutina: (clienteId, id) => api(`/api/publico/mi-cuenta/rutinas-propias/${id}/eliminar`, { cliente_id: clienteId }),
  // Fotos de progreso (privadas: solo las ve ella). Subir va por subidas.js, con progreso.
  fotosProgreso: (clienteId) => api(`/api/publico/mi-cuenta/fotos-progreso?cliente=${clienteId}`),
  eliminarFoto: (clienteId, id) => api(`/api/publico/mi-cuenta/fotos-progreso/${id}/eliminar`, { cliente_id: clienteId }),
  // Tienda dentro de la app: catálogo, costo del envío, precio con su descuento de socia y el pedido
  productos: () => api('/api/publico/productos'),
  combos: () => api('/api/publico/combos'),
  delivery: () => api('/api/publico/delivery'),
  planes: () => api('/api/publico/planes'), // membresías a la venta (para renovar en la app)
  cotizarTienda: (clienteId, cuerpo) => api('/api/publico/mi-cuenta/tienda/cotizar', { ...cuerpo, cliente_id: clienteId }),
  pedirTienda: (clienteId, cuerpo) => api('/api/publico/mi-cuenta/tienda/pedido', { ...cuerpo, cliente_id: clienteId }),
  // Calle y distrito de un punto del mapa, y al revés (el punto de una dirección escrita)
  direccionDe: (lat, lng) => api(`/api/publico/direccion?lat=${lat}&lng=${lng}`),
  buscarDireccion: (direccion, distrito) => api(`/api/publico/direccion/buscar?direccion=${encodeURIComponent(direccion)}&distrito=${encodeURIComponent(distrito)}`),
  // Sugerencias mientras escribe la dirección (calles con su distrito, cerca del gimnasio) y dónde abre el mapa
  sugerirDireccion: (q, cerca) => api(`/api/publico/direccion/sugerir?q=${encodeURIComponent(q)}${cerca ? `&lat=${cerca.lat}&lng=${cerca.lng}` : ''}`),
  centroMapa: () => api('/api/publico/direccion/centro'),
  contactoGimnasio: () => api('/api/config_web'),
  guiaEjercicio: (nombre) => api('/api/publico/ejercicios/guia?nombre=' + encodeURIComponent(nombre)),
  // Mi perfil: paleta de colores, foto (la sube subidas.js; la ve ella y recepción) y eliminar la cuenta (30 días
  // desactivada; si vuelve a ingresar antes, la recupera)
  guardarPaleta: (clienteId, paleta) => api(`/api/publico/mi-cuenta/perfil/paleta?cliente=${clienteId}`, { paleta }),
  quitarFotoPerfil: (clienteId) => api(`/api/publico/mi-cuenta/perfil/foto/quitar?cliente=${clienteId}`, {}),
  eliminarCuenta: (password) => api('/api/publico/mi-cuenta/eliminar', { password, confirmacion: 'ELIMINAR' }),
  salir: () => api('/api/publico/mi-cuenta/salir', {})
};
