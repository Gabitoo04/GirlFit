// =============================================
// GIRL FIT - El panel solo en la laptop del gimnasio o en equipos autorizados (services/equiposService.js)
// =============================================
// Libre para todos: página web, app de las clientas, Mi cuenta (/api/publico), portal del repartidor, archivos estáticos y /equipo
// (donde se canjea el código). Todo lo demás (login, pantallas del panel y API interna) exige el equipo.
// Desde fuera, la dirección principal lleva a la página web. EQUIPOS_AUTORIZADOS=false lo desactiva.
const { marca } = require('../utils/marca');
const equipos = require('../services/equiposService');
const { limitarSolicitudes } = require('./limitarIntentos');

const LIBRE = [
  /^\/paginaweb\//, /^\/web\/?$/, /^\/app(\/|$)/, /^\/api\/publico(\/|$)/, /^\/\.well-known\//,
  /^\/repartidor\/?$/, /^\/trabaja-con-nosotros$/, /^\/api\/repartidor(\/|$)/, /^\/panel-app\/assets\//,
  /^\/(img|css|js|vendor)\//,/^\/socket\.io\//, /^\/sw\.js$/, /^\/manifest\.webmanifest$/, /^\/favicon\.ico$/, /^\/equipo\/?$/
];
const esLibre = (req) => LIBRE.some(re => re.test(req.path)) || (req.method === 'GET' && req.path === '/api/config_web'); // contacto del pie de la web

const esc = (t) => String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function pagina({ error = '', ok = '' } = {}) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${marca()} · Equipo no autorizado</title><link rel="icon" href="/img/logo.png"><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FDF0F5;font-family:'Segoe UI',system-ui,sans-serif;color:#2E2E2E;padding:1rem;box-sizing:border-box}
.caja{max-width:420px;width:100%;padding:2.2rem 1.8rem;text-align:center;background:#fff;border-radius:20px;box-shadow:0 2px 12px rgba(101,12,53,.08)}
img{height:70px}h1{color:#8A2F57;font-size:1.3rem;margin:1rem 0 .5rem}p{color:#5B5B5B;line-height:1.5;margin:.4rem 0;font-size:.95rem}
form{margin-top:1.3rem;text-align:left}label{font-size:.85rem;font-weight:600}
input{width:100%;box-sizing:border-box;margin:.35rem 0 .9rem;padding:.75rem;border:1px solid #e3cfd8;border-radius:12px;font-size:1.3rem;letter-spacing:.2em;text-align:center;text-transform:uppercase}
button{width:100%;background:#AD5577;color:#fff;border:0;border-radius:30px;padding:.8rem;font-weight:700;font-size:1rem;cursor:pointer}
.error{background:#fdecec;color:#a12a2a;border-radius:10px;padding:.6rem;font-size:.9rem;margin-top:1rem}.ok{background:#e9f7ef;color:#1e7a46;border-radius:10px;padding:.6rem;font-size:.9rem;margin-top:1rem}
a{color:#AD5577;font-weight:600}</style></head><body><div class="caja">
<img src="/img/logo-web.png" alt="${marca()}"><h1>Este equipo no está autorizado</h1>
<p>El panel del personal solo se abre en los equipos del gimnasio.</p>
<p>¿Eres del personal? Pide al administrador un <b>código de autorización</b> y escríbelo aquí (sirve una sola vez).</p>
${error ? `<div class="error">${esc(error)}</div>` : ''}${ok ? `<div class="ok">${esc(ok)}</div>` : ''}
<form method="post" action="/equipo"><label for="codigo">Código de autorización</label>
<input id="codigo" name="codigo" maxlength="9" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX" required>
<button type="submit">Autorizar este equipo</button></form>
<p style="margin-top:1.2rem">¿Eres socia? Entra a <a href="/app/">Mi cuenta</a> o a la <a href="/web">página web</a>.</p>
</div></body></html>`;
}

const limiteCodigo = limitarSolicitudes({ max: 10, ventanaMs: 15 * 60 * 1000, mensaje: 'Demasiados intentos. Espera unos minutos.' });

function instalar(app) {
  // Canje del código (formulario sin JavaScript: funciona en cualquier equipo)
  app.get('/equipo', (req, res) => res.set('Cache-Control', 'no-store').type('html').send(pagina()));
  app.post('/equipo', limiteCodigo, async (req, res) => {
    try {
      const e = await equipos.vincular(req, res, req.body && req.body.codigo);
      res.set('Cache-Control', 'no-store').type('html').send(pagina({ ok: `Listo: "${e.nombre}" quedó autorizado. Entrando al panel…` })
        .replace('</head>', '<meta http-equiv="refresh" content="2;url=/login"></head>'));
    } catch (err) {
      res.status(err.status || 400).type('html').send(pagina({ error: err.message }));
    }
  });

  // El filtro
  app.use(async (req, res, next) => {
    try {
      if (esLibre(req) || await equipos.permitido(req)) return next();
      if (req.path === '/' && req.method === 'GET') return res.redirect('/web'); // desde fuera, la dirección principal es la web
      if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'Este equipo no está autorizado para el panel del personal.' });
      res.status(403).set('Cache-Control', 'no-store').type('html').send(pagina());
    } catch (e) { next(e); }
  });
}

module.exports = { instalar, pagina };
