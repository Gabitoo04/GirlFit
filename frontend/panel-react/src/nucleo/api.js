// Llamadas a la API del servidor. Devuelve el JSON o lanza un Error con el mensaje del servidor (error.estado = código).
// Sin sesión (401) lleva al login, igual que el panel antiguo (frontend/panel/js/common.js).
export async function api(url, { metodo, cuerpo, archivos } = {}) {
  const opciones = { method: metodo || (cuerpo || archivos ? 'POST' : 'GET'), credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (archivos) opciones.body = archivos; // FormData (fotos): el navegador pone el Content-Type
  else if (cuerpo !== undefined) {
    opciones.headers['Content-Type'] = 'application/json';
    opciones.body = JSON.stringify(cuerpo);
  }
  const r = await fetch(url, opciones);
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
