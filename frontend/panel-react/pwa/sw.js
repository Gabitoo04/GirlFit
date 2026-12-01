// =============================================
// GIRL FIT - Service worker de la app instalable
// =============================================
// No guarda copias de las pantallas (los datos siempre vienen frescos del servidor). Solo cuando el
// servidor no responde, en vez del error del navegador muestra un aviso:
//   - Panel (personal): que no hay conexión con el servidor y que se reintenta solo.
//   - Página web (clientes): un aviso amable, sin nada técnico, que se reintenta solo.
const AVISO = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GIRL FIT</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FDF0F5;font-family:'Segoe UI',system-ui,sans-serif;color:#2E2E2E}
.caja{max-width:420px;padding:2.5rem 2rem;text-align:center;background:#fff;border-radius:20px;box-shadow:0 2px 10px rgba(101,12,53,.08)}
h1{color:#8A2F57;font-size:1.4rem;margin:.8rem 0 .5rem}p{color:#5B5B5B;line-height:1.5;margin:.4rem 0}
button{margin-top:1.2rem;background:#AD5577;color:#fff;border:0;border-radius:30px;padding:.7rem 1.6rem;font-weight:700;font-size:.95rem;cursor:pointer}
</style></head><body><div class="caja"><div style="font-size:2.6rem" id="i">💪</div><h1 id="t">No hay conexión con GIRL FIT</h1>
<p id="m">El sistema no responde en este momento.</p>
<p>Revisa tu internet o vuelve a intentar en unos minutos. La página se recargará sola.</p><button id="reintentar">Reintentar</button></div>
<script>if(!navigator.onLine){document.getElementById('i').textContent='📶';document.getElementById('t').textContent='Sin conexión';document.getElementById('m').textContent='Este equipo no tiene internet.'}
document.getElementById('reintentar').onclick=function(){location.reload()};setTimeout(function(){location.reload()},5000)</script>
</body></html>`;

const AVISO_WEB = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#AD5577"><title>GIRL FIT</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FDF0F5;font-family:'Segoe UI',system-ui,sans-serif;color:#2E2E2E;padding:1rem;box-sizing:border-box}
.caja{max-width:420px;padding:2.5rem 2rem;text-align:center;background:#fff;border-radius:20px;box-shadow:0 2px 10px rgba(101,12,53,.08)}
h1{color:#8A2F57;font-size:1.4rem;margin:.8rem 0 .5rem}p{color:#5B5B5B;line-height:1.5;margin:.4rem 0}
button{margin-top:1.2rem;background:#AD5577;color:#fff;border:0;border-radius:30px;padding:.7rem 1.6rem;font-weight:700;font-size:.95rem;cursor:pointer}
</style></head><body><div class="caja"><div style="font-size:2.6rem" id="i">💪</div><h1 id="t">Volvemos en un momento</h1>
<p id="m">Estamos haciendo mejoras en la página de GIRL FIT.</p>
<p>Inténtalo de nuevo en unos minutos. La página se recargará sola.</p><button id="reintentar">Reintentar</button></div>
<script>if(!navigator.onLine){document.getElementById('i').textContent='📶';document.getElementById('t').textContent='Sin conexión';document.getElementById('m').textContent='Revisa tu internet o tus datos móviles.'}
document.getElementById('reintentar').onclick=function(){location.reload()};setTimeout(function(){location.reload()},15000)</script>
</body></html>`;

// La página web: /web, /paginaweb/... y la raíz cuando se entra desde internet (en la laptop, la raíz abre el panel)
function esWeb(url) {
  const u = new URL(url);
  if (u.pathname === '/web' || u.pathname.startsWith('/paginaweb/')) return true;
  return u.pathname === '/' && !['localhost', '127.0.0.1'].includes(u.hostname);
}

self.addEventListener('install', () => self.skipWaiting());
// Precarga de navegación: el navegador pide la página con sus cabeceras normales (Sec-Fetch-Dest: document),
// que el servidor usa para la URL fija (marco.html). Si el service worker repitiera la petición, se perderían.
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // imágenes, datos, etc.: directo al servidor
  e.respondWith((async () => {
    try {
      const precargada = await e.preloadResponse;
      return precargada || await fetch(e.request);
    } catch (err) {
      return new Response(esWeb(e.request.url) ? AVISO_WEB : AVISO, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
  })());
});
