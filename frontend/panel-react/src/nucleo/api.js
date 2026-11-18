// Llamadas a la API del servidor. Devuelve el JSON o lanza un Error con el mensaje del servidor (error.estado = código).
// Sin sesión (401) lleva al login, igual que el panel antiguo (frontend/panel/js/common.js).
// Sin respuesta del servidor (se está reiniciando, se cortó el internet un momento): al LEER se reintenta solo unos
// segundos; al GUARDAR no (podría duplicar un cobro) y se avisa claro que no se guardó.
const ESPERAS = [700, 1500, 3000, 5000];
const esperar = (ms) => new Promise(r => setTimeout(r, ms));
const MSJ_LEER = 'No hay conexión con el servidor. Revisa el internet o espera unos segundos: se reintenta solo.';
const MSJ_GUARDAR = 'No hay conexión con el servidor: no se guardó. Revisa el internet e inténtalo otra vez.';

export async function api(url, { metodo, cuerpo, archivos } = {}) {
  const opciones = { method: metodo || (cuerpo || archivos ? 'POST' : 'GET'), credentials: 'same-origin', headers: { Accept: 'application/json' } };
  const leer = opciones.method === 'GET';
  if (archivos) opciones.body = archivos; // FormData (fotos): el navegador pone el Content-Type
  else if (cuerpo !== undefined) {
    opciones.headers['Content-Type'] = 'application/json';
    opciones.body = JSON.stringify(cuerpo);
  }
  let r;
  for (let intento = 0; ; intento++) {
    try { r = await fetch(url, opciones); break; } catch (e) {
      if (!leer || intento >= ESPERAS.length) {
        const error = new Error(leer ? MSJ_LEER : MSJ_GUARDAR);
        error.sinConexion = true;
        throw error;
      }
      await esperar(ESPERAS[intento]);
    }
  }
  // 502/503/504: el servidor se está reiniciando detrás del proxy (producción): también se reintenta al leer
  if (leer && [502, 503, 504].includes(r.status)) {
    for (const ms of ESPERAS) {
      await esperar(ms);
      try { const otra = await fetch(url, opciones); r = otra; if (![502, 503, 504].includes(otra.status)) break; } catch (e) { /* sigue */ }
    }
  }
  if (r.status === 401) {
    window.location.replace('/login.html');
    return new Promise(() => {}); // detiene el código que esperaba los datos
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    const error = new Error(datos.error || datos.mensaje || 'No se pudo completar la operación');
    error.estado = r.status;
    error.datos = datos;
    throw error;
  }
  return datos;
}

export const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);
// "2026-10-21..." -> "21/10/2026"
export const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '-');
