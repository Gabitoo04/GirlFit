// =============================================
// GIRL FIT - Service worker de la app de las clientas (Mi cuenta)
// =============================================
// Los datos siempre vienen frescos del servidor (no se guardan copias de la cuenta). Si no hay respuesta, en vez
// del error del navegador se muestra un aviso con el estilo de GIRL FIT que se reintenta solo: "Sin conexión" si
// el celular no tiene internet, o "Volvemos en un momento" si el que no responde es el servidor del gimnasio.
const AVISO = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#AD5577"><title>GIRL FIT</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FDF0F5;font-family:'Segoe UI',system-ui,sans-serif;color:#2E2E2E;padding:1rem;box-sizing:border-box}
.caja{max-width:380px;padding:2.2rem 1.6rem;text-align:center;background:#fff;border-radius:20px;box-shadow:0 2px 10px rgba(101,12,53,.08)}
h1{color:#8A2F57;font-size:1.3rem;margin:.8rem 0 .5rem}p{color:#5B5B5B;line-height:1.5;margin:.4rem 0}
button{margin-top:1.2rem;background:#AD5577;color:#fff;border:0;border-radius:30px;padding:.7rem 1.6rem;font-weight:700;font-size:.95rem}
</style></head><body><div class="caja"><div style="font-size:2.6rem" id="i">💪</div><h1 id="t">Volvemos en un momento</h1>
<p id="m">Estamos haciendo mejoras en GIRL FIT. Inténtalo de nuevo en unos minutos.</p>
<button id="r">Reintentar</button></div>
<script>if(!navigator.onLine){document.getElementById('i').textContent='📶';document.getElementById('t').textContent='Sin conexión';document.getElementById('m').textContent='Revisa tu internet o tus datos móviles.'}
document.getElementById('r').onclick=function(){location.reload()};setTimeout(function(){location.reload()},15000)</script>
</body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // imágenes y datos: directo al servidor
  e.respondWith(fetch(e.request).catch(() => new Response(AVISO, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
