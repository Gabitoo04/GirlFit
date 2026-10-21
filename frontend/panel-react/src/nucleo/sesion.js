// Sesión del personal: quién es, su perfil y qué módulos puede usar (perfiles -> perfil_opciones -> opciones).
// El servidor valida igual cada pantalla y cada API: esto es solo para armar el menú.
export async function cargarSesion() {
  const r = await fetch('/api/session', { credentials: 'same-origin' });
  const d = await r.json();
  if (!d.loggedIn || !d.user) {
    try { sessionStorage.removeItem('girlfit_sesion_menu'); } catch (e) { /* sin almacenamiento */ }
    window.location.replace('/login.html');
    return null;
  }
  const perfil = String(d.user.perfil || d.perfil || '');
  const esAdmin = perfil.toLowerCase() === 'admin';
  const sesion = { nombre: d.user.nombre, perfil, foto: d.user.foto || null, opciones: esAdmin ? null : (d.user.opciones || []) };
  // Lo mismo que guarda common.js: los módulos antiguos lo usan para pintar el avatar sin parpadeo
  try { sessionStorage.setItem('girlfit_sesion_menu', JSON.stringify(sesion)); } catch (e) { /* sin almacenamiento */ }
  return sesion;
}

export const puede = (sesion, pantalla) => !sesion.opciones || sesion.opciones.includes(pantalla);
