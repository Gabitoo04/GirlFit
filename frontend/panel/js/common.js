// =============================================
// GIRL FIT - Lógica Común (common.js)
// =============================================

// =============================================
// SEGURIDAD Y PERMISOS VISUALES
// =============================================

// Sesión vencida o inexistente: cualquier 401 de la API lleva al login, en lugar de dejar
// la pantalla con tablas vacías y errores ("data.map is not a function").
(function redirigirSiNoHaySesion() {
  const fetchOriginal = window.fetch.bind(window);
  const PUBLICAS = ['/api/login', '/api/session', '/api/recuperar', '/api/verificar-codigo', '/api/reset-password', '/api/config_web'];
  window.fetch = async function (recurso, opciones) {
    const respuesta = await fetchOriginal(recurso, opciones);
    const url = typeof recurso === 'string' ? recurso : (recurso && recurso.url) || '';
    if (respuesta.status === 401 && url.includes('/api/') && !PUBLICAS.some(p => url.includes(p))) {
      if (!window.__redirigiendoLogin) {
        window.__redirigiendoLogin = true;
        window.top.location.replace('/login.html'); // top: sale del marco de la URL fija
      }
      return new Promise(() => {}); // detiene el código que esperaba los datos
    }
    return respuesta;
  };
})();

// Escapa texto para insertarlo en HTML (contenido o atributos entre comillas).
// Usar SIEMPRE con datos de la BD dentro de innerHTML / plantillas: evita que un nombre como
// <img src=x onerror=...> ejecute código. Para botones con acción, usar data-on-click + accionArgs().
const MAPA_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escaparHTML(texto) {
  return texto == null ? '' : String(texto).replace(/[&<>"']/g, (c) => MAPA_ESCAPE[c]);
}

// =============================================
// ACCIONES DEL HTML (en lugar de onclick="...")
// =============================================
// La política CSP del sistema bloquea el código en atributos (onclick, onchange...). Los botones declaran:
//   <button data-on-click="editarCliente" data-args="[5]">          -> editarCliente(5)
//   En plantillas JS: data-args="${accionArgs(c.id, c.nombre)}"     (escapa el JSON para el atributo)
// Eventos: data-on-click, data-on-change, data-on-input, data-on-submit.
// Argumentos especiales: "$event" (el evento) y "$el" (el elemento). data-prevenir = preventDefault().
function accionArgs(...valores) {
  return escaparHTML(JSON.stringify(valores));
}

function irA(pagina) {
  window.location.href = pagina;
}

(function delegarAcciones() {
  const buscarFuncion = (nombre) => nombre.split('.').reduce((obj, k) => (obj == null ? undefined : obj[k]), window);
  for (const tipo of ['click', 'change', 'input', 'submit']) {
    document.addEventListener(tipo, (evento) => {
      const el = evento.target.closest && evento.target.closest(`[data-on-${tipo}]`);
      if (!el) return;
      if (el.hasAttribute('data-prevenir')) evento.preventDefault();
      const nombre = el.getAttribute(`data-on-${tipo}`);
      if (!nombre) return;
      const fn = buscarFuncion(nombre);
      if (typeof fn !== 'function') { console.warn(`Acción no encontrada: ${nombre}`); return; }
      let args = [];
      try { args = JSON.parse(el.getAttribute('data-args') || '[]'); } catch (e) { console.warn('data-args inválido en', el); }
      return fn(...args.map(a => (a === '$event' ? evento : a === '$el' ? el : a)));
    });
  }
})();

// =============================================
// ENLACES SIN RUTA VISIBLE (URL fija)
// =============================================
// El navegador muestra abajo a la izquierda la dirección de cada enlace al pasar el mouse. Los enlaces internos
// pasan su dirección a data-ir y navegan con JavaScript (Enter y Ctrl+clic siguen funcionando). Es solo
// presentación: la protección real es que el servidor valida sesión y permiso de cada pantalla.
function ocultarRutasEnlaces(raiz) {
  const enlaces = raiz.matches && raiz.matches('a[href]') ? [raiz] : [...(raiz.querySelectorAll ? raiz.querySelectorAll('a[href]') : [])];
  enlaces.forEach((a) => {
    const href = a.getAttribute('href');
    if (!href || /^(mailto|tel):/i.test(href)) return;
    if (href === '#') { a.removeAttribute('href'); a.setAttribute('role', 'link'); if (!a.hasAttribute('tabindex')) a.tabIndex = 0; return; }
    let url;
    try { url = new URL(href, location.href); } catch (e) { return; }
    if (url.origin !== location.origin || href.startsWith('#')) return; // externos (mapas, redes) y anclas: se dejan
    a.dataset.ir = url.pathname + url.search + url.hash;
    if (a.target === '_blank') a.dataset.irNueva = '1';
    a.removeAttribute('href');
    a.removeAttribute('target');
    a.setAttribute('role', 'link');
    if (!a.hasAttribute('tabindex')) a.tabIndex = 0;
  });
}
(function enlacesSinRuta() {
  // Dentro del marco (URL fija) el módulo nuevo se carga detrás del actual, sin parpadeo (compartido/js/marco.js)
  const enMarco = (ruta) => { try { return window.top !== window && typeof window.top.GF_marcoIr === 'function' && window.top.GF_marcoIr(ruta); } catch (e) { return false; } };
  const abrir = (a, nueva) => (nueva || a.dataset.irNueva ? window.open(a.dataset.ir, '_blank', 'noopener') : (enMarco(a.dataset.ir) || window.location.assign(a.dataset.ir)));
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[data-ir]');
    if (!a) return;
    e.preventDefault();
    abrir(a, e.ctrlKey || e.metaKey || e.shiftKey);
  });
  document.addEventListener('auxclick', (e) => { const a = e.button === 1 && e.target.closest && e.target.closest('a[data-ir]'); if (a) { e.preventDefault(); abrir(a, true); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches && e.target.matches('a[role="link"]:not([href])')) e.target.click(); });
  ocultarRutasEnlaces(document);
  new MutationObserver((cambios) => cambios.forEach((c) => c.addedNodes.forEach((n) => { if (n.nodeType === 1) ocultarRutasEnlaces(n); })))
    .observe(document.documentElement, { childList: true, subtree: true });
})();

// Monto en soles con 2 decimales: soles(12.5) -> "S/ 12.50"
function soles(n) {
  return 'S/ ' + Number(n || 0).toFixed(2);
}

// Fecha local como "AAAA-MM-DD" (la de hoy si no se pasa ninguna)
function hoyTexto(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Edad cumplida a partir de "AAAA-MM-DD" (null si la fecha no es válida)
function edadDesde(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return null;
  const [a, m, d] = fecha.split('-').map(Number);
  const h = new Date();
  return h.getFullYear() - a - ((h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) ? 1 : 0);
}

// Tarjeta de indicador (Caja y Reportes)
function kpi(titulo, valor, detalle, icono, color = '#f192b9') {
  return `<div class="col-md-3"><div class="card rep-card p-3 h-100">
    <div class="d-flex justify-content-between"><span class="text-muted small fw-bold text-uppercase">${titulo}</span><i class="fas ${icono} fa-lg" style="color:${color}"></i></div>
    <div class="valor">${valor}</div><div class="small text-muted">${detalle}</div></div></div>`;
}

// Achica una foto en el navegador antes de subirla y la devuelve como data URL.
//   lado: medida máxima del lado mayor · maxMB: peso máximo del archivo original
//   tipos: formatos aceptados · transparencia: PNG/WEBP conservan el fondo transparente
function reducirFoto(archivo, { lado = 1200, maxMB = 15, calidad = 0.82, tipos = /^image\//, transparencia = false } = {}) {
  return new Promise((ok, falla) => {
    if (!tipos.test(archivo.type)) return falla(new Error(`"${archivo.name}" no es una imagen válida.`));
    if (archivo.size > maxMB * 1024 * 1024) return falla(new Error(`"${archivo.name}" es muy pesada (máx. ${maxMB} MB).`));
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      if (!(transparencia && /^image\/(png|webp)$/.test(archivo.type))) return ok(c.toDataURL('image/jpeg', calidad));
      const webp = c.toDataURL('image/webp', 0.9);
      ok(webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png'));
    };
    img.onerror = () => falla(new Error(`No se pudo abrir "${archivo.name}" (si es una foto HEIC del iPhone, compártela como JPG).`));
    img.src = URL.createObjectURL(archivo);
  });
}

// "/clientes.html", "clientes" o "/views/clientes" -> "clientes" (igual que opciones.ruta en la BD)
function nombrePagina(ruta) {
  return (ruta || '').split('?')[0].split('#')[0].split('/').pop().replace(/\.html$/, '').toLowerCase();
}

// Sesión recordada en la pestaña (nombre, perfil y módulos permitidos): al cambiar de módulo el menú se
// arma ya filtrado (menu.js) y el nombre aparece al instante, sin "Cargando..." ni módulos que se ocultan.
// No es seguridad: el servidor valida cada permiso igual; aquí solo se evita el parpadeo.
function guardarSesionMenu(datos) {
  try { sessionStorage.setItem('girlfit_sesion_menu', JSON.stringify(datos)); } catch (e) { /* sin almacenamiento */ }
}
(function mostrarUsuarioRecordado() {
  let s = null;
  try { s = JSON.parse(sessionStorage.getItem('girlfit_sesion_menu') || 'null'); } catch (e) { s = null; }
  if (!s) return;
  document.querySelectorAll('.user-display-name').forEach(el => { el.textContent = s.nombre || ''; });
  document.querySelectorAll('#user-display-profile, .user-display-profile').forEach(el => { el.textContent = s.perfil || ''; });
})();

async function verificarYAplicarPermisos() {
  const isLoginPage = window.location.pathname.includes('login') || window.location.pathname.includes('recuperar') || window.location.pathname.includes('registro') || window.location.pathname === '/';
  
  try {
    const res = await fetch('/api/session');
    const data = await res.json();
    
    if (!data.loggedIn) { try { sessionStorage.removeItem('girlfit_sesion_menu'); } catch (e) { /* sin almacenamiento */ } }
    if (!data.loggedIn && !isLoginPage) {
      window.top.location.href = '/login.html';
      return;
    }
    
    if (data.loggedIn && isLoginPage) {
      window.location.href = 'dashboard';
      return;
    }
    
    if (data.loggedIn && data.user) {
      const perfilRaw = data.user.perfil || data.perfil;
      const perfil = perfilRaw.toLowerCase();
      guardarSesionMenu({ nombre: data.user.nombre, perfil: data.user.perfil, foto: data.user.foto || null, opciones: perfil === 'admin' ? null : data.user.opciones });
      if (window.GF_pintarAvatar) window.GF_pintarAvatar(data.user.foto, data.user.nombre); // menu.js
      
      // Export profile globally so other scripts (like membresias.js) can use it easily
      window.userSessionProfile = (perfil === 'usuario' || perfil === 'cliente') ? 'Cliente' : perfilRaw;
      
      // Update UI names
      const nameDisplays = document.querySelectorAll('.user-display-name');
      const profileDisplays = document.querySelectorAll('#user-display-profile, .user-display-profile');
      nameDisplays.forEach(el => el.textContent = data.user.nombre);
      profileDisplays.forEach(el => el.textContent = data.user.perfil);

      // Handle Sidebar visibility using Database Opciones
      if (perfil === 'admin') {
        // Admin ve todo
      } else if (data.user.opciones && Array.isArray(data.user.opciones)) {
        const links = document.querySelectorAll('.sidebar a');
        
        // Let's also hide the category headers (Administración, Ventas, etc) if they have no visible links
        const headers = document.querySelectorAll('.sidebar .text-uppercase');
        
        links.forEach(link => {
          const href = link.dataset.ir || link.getAttribute('href'); // data-ir: enlace sin ruta visible
          if (!href) return;
          
          // Always allow these
          if (href === '#' || href.includes('index.html') || href === 'login.html' || link.classList.contains('logo-link')) return;
          
          // Comparación exacta (con includes, "asistencia" coincidiría con "asistencia_live")
          const isAllowed = data.user.opciones.includes(nombrePagina(href));
          if (!isAllowed) {
            link.style.display = 'none';
          } else {
            link.style.display = 'block';
          }
        });
        
        // Grupos del menú (menu.js) que quedan sin ningún módulo permitido
        headers.forEach(header => {
          const grupo = header.closest('.menu-grupo');
          if (!grupo) return;
          const hayVisible = [...grupo.querySelectorAll('a')].some(a => a.style.display !== 'none');
          grupo.style.display = hayVisible ? '' : 'none';
        });
      }

      // Protección de rutas: si el perfil no tiene esta página, redirigir a su primer módulo permitido
      if (perfil !== 'admin' && Array.isArray(data.user.opciones)) {
        const paginaActual = nombrePagina(window.location.pathname);
        if (paginaActual && !data.user.opciones.includes(paginaActual)) {
          const destino = data.user.opciones[0];
          document.body.style.display = 'none'; // No mostrar el módulo bloqueado ni un instante
          if (destino) {
            window.location.replace(destino);
          } else {
            alert('Tu perfil no tiene módulos asignados. Contacta al administrador.');
            handleLogout();
          }
          return;
        }
      }

      // Expulsar si intenta entrar a una URL no permitida (Dashboard o Modulos Admin)
      const currentPage = window.location.pathname.toLowerCase();
      if ((perfil === 'cliente' || perfil === 'usuario') && (currentPage.includes('usuarios') || currentPage.includes('perfiles') || currentPage.includes('dashboard'))) {
         window.location.href = 'membresias.html';
         return; // Stop execution
      }

      // Si es un cliente, inyectar reglas CSS para ocultar las columnas de "Acciones" y botones de admin
      if (perfil === 'cliente' || perfil === 'usuario') {
         const style = document.createElement('style');
         style.innerHTML = '.admin-action-col { display: none !important; } .admin-only { display: none !important; }';
         document.head.appendChild(style);
      }
    }
  } catch(e) {
     console.error('Error verificando sesión', e);
  }
}

// =============================================
// LOGOUT
// =============================================
async function handleLogout() {
  try { sessionStorage.removeItem('girlfit_sesion_menu'); } catch (e) { /* sin almacenamiento */ }
  try {
    await fetch('/api/logout', { method: 'POST' });
  } catch (error) {
    console.error('Error al cerrar sesión:', error);
  }
  window.top.location.replace('/login.html'); // top: con la URL fija la pantalla está dentro de un marco
}

// =============================================
// UTILIDADES
// =============================================

function showError(div, message) {
  if (div) {
    div.textContent = '⚠️ ' + message;
    div.style.display = 'block';
    div.classList.add('show', 'error');
  }
}

function hideError(div) {
  if (div) {
    div.textContent = '';
    div.style.display = 'none';
    div.classList.remove('show', 'error');
  }
}

function addInputError(inputId) {
  const input = document.getElementById(inputId);
  if (input) input.classList.add('input-error');
}

function removeInputError(inputId) {
  const input = document.getElementById(inputId);
  if (input) input.classList.remove('input-error');
}

// =============================================
// SEGURIDAD DE CONTRASEÑA (Barra de progreso)
// =============================================
function setupPasswordStrength() {
  const passInput = document.getElementById('reg-password');
  const strengthBar = document.getElementById('password-strength-bar');

  if (!passInput || !strengthBar) return;

  passInput.addEventListener('input', (e) => {
    const val = e.target.value;
    let score = 0;

    if (val.length > 0) score += 10;
    if (val.length >= 6) score += 30;
    if (/[A-Z]/.test(val)) score += 30;
    if (/[0-9]/.test(val)) score += 30;

    strengthBar.style.width = score + '%';

    strengthBar.classList.remove('bg-danger', 'bg-warning', 'bg-success');
    if (score <= 40) {
      strengthBar.classList.add('bg-danger');
    } else if (score <= 70) {
      strengthBar.classList.add('bg-warning');
    } else {
      strengthBar.classList.add('bg-success');
    }
  });
}

// =============================================
// MODO OSCURO (Dark Mode)
// =============================================
function initTheme() {
  const savedTheme = localStorage.getItem('girlfit_theme');
  if (savedTheme === 'dark') {
    document.documentElement.classList.add('dark-theme');
    document.body.classList.add('dark-theme');
    updateThemeButton(true);
  }
}

function toggleTheme() {
  const isDark = document.body.classList.contains('dark-theme');
  if (isDark) {
    document.documentElement.classList.remove('dark-theme');
    document.body.classList.remove('dark-theme');
  } else {
    document.documentElement.classList.add('dark-theme');
    document.body.classList.add('dark-theme');
  }
  localStorage.setItem('girlfit_theme', isDark ? 'light' : 'dark');
  updateThemeButton(!isDark);
}

function updateThemeButton(isDark) {
  const themeBtn = document.getElementById('theme-toggle-btn');
  if (themeBtn) {
    themeBtn.innerHTML = isDark 
      ? '<i class="fas fa-sun me-2"></i> Tema Claro' 
      : '<i class="fas fa-moon me-2"></i> Tema Oscuro';
  }
}



// =============================================
// FILTRO DE TABLA EN TIEMPO REAL
// =============================================
function filtrarTabla(inputId, tbodyId) {
  const query = document.getElementById(inputId)?.value.toLowerCase() || '';
  const rows = document.querySelectorAll(`#${tbodyId} tr`);
  rows.forEach(row => {
    row.style.display = row.textContent.toLowerCase().includes(query) ? '' : 'none';
  });
}

// =============================================
// INICIALIZACIÓN
// =============================================
document.addEventListener('DOMContentLoaded', () => {
  verificarYAplicarPermisos();
  initTheme();
});

// Detectar si la pagina se cargo desde la cache (BFCache) al usar la flecha de 'Atras'
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    verificarYAplicarPermisos();
  }
});


// =============================================
// SIDEBAR DINÁMICO
// =============================================

function filtrarTarjetas(inputId, containerId) {
  const query = document.getElementById(inputId)?.value.toLowerCase() || '';
  // Selecciona las tarjetas (col-md-6 o similar que contengan la clase card)
  const cards = document.querySelectorAll(`#${containerId} > div.col-md-6, #${containerId} > div.col-12`);
  cards.forEach(card => {
    // Si la tarjeta dice "Cargando rutinas..." no la filtramos, aunque en teoria desaparece al cargar
    if(card.textContent.toLowerCase().includes('cargando')) return;
    card.style.display = card.textContent.toLowerCase().includes(query) ? '' : 'none';
  });
}


// =============================================
// SIDEBAR SCROLL PERSISTENCE
// =============================================
document.addEventListener('DOMContentLoaded', () => {
  const sidebar = document.querySelector('.sidebar');
  if (sidebar) {
    // 1. Restaurar scroll al cargar
    const savedScroll = sessionStorage.getItem('sidebarScrollTop');
    if (savedScroll) {
      sidebar.scrollTop = parseInt(savedScroll, 10);
    }

    // 2. Guardar scroll al desplazarse (throttled) o al salir de la página
    sidebar.addEventListener('scroll', () => {
      sessionStorage.setItem('sidebarScrollTop', sidebar.scrollTop);
    });
  }
});

const esCelular = () => window.matchMedia('(max-width: 767.98px)').matches;

// Modo del menú en escritorio (tema.js lo aplica al cargar; menu.js dibuja los 3 botones):
//   fijo   = abierto con textos | iconos = angosto, solo íconos
//   oculto = no ocupa espacio; aparece al acercar el mouse al borde izquierdo ("menu-asomado")
function modoMenu() {
  const html = document.documentElement.classList;
  return html.contains('menu-oculto') ? 'oculto' : html.contains('menu-iconos') ? 'iconos' : 'fijo';
}

function cambiarModoMenu(modo) {
  const html = document.documentElement.classList;
  html.remove('menu-iconos', 'menu-oculto', 'menu-asomado');
  if (modo === 'iconos' || modo === 'oculto') html.add('menu-' + modo);
  // El botón pulsado queda con foco y :focus-within mantendría visible el menú oculto
  if (modo === 'oculto' && document.activeElement) document.activeElement.blur();
  try { localStorage.setItem('girlfit_menu_modo', modo); localStorage.removeItem('girlfit_sidebar_collapsed'); } catch (e) { /* sin almacenamiento */ }
}

// Dentro del panel React el menú es de esa página: el ☰ y "tocar fuera" se le piden a ella
const menuDeArriba = (accion) => { try { const f = window.top !== window && window.top['GF_' + accion]; if (typeof f === 'function') { f(); return true; } } catch (e) { /* otro origen */ } return false; };

function toggleSidebar() {
  if (menuDeArriba('alternarMenu')) return;
  // En celular el menú es un panel que se abre y se cierra (no se guarda la preferencia)
  if (esCelular()) { document.body.classList.toggle('menu-movil-abierto'); return; }
  // ☰ en escritorio: en modo oculto muestra/esconde el menú; si no, alterna fijo ↔ íconos
  const modo = modoMenu();
  if (modo === 'oculto') document.documentElement.classList.toggle('menu-asomado');
  else cambiarModoMenu(modo === 'fijo' ? 'iconos' : 'fijo');
}

// Tocar fuera del menú lo cierra: el panel en celular y el menú asomado en escritorio
document.addEventListener('click', (e) => {
  if (e.target.closest('.sidebar') || e.target.closest('#btn-toggle-sidebar')) return;
  menuDeArriba('cerrarMenu');
  document.body.classList.remove('menu-movil-abierto');
  document.documentElement.classList.remove('menu-asomado');
});

// Modo oculto: el menú sale al acercar el mouse al borde izquierdo y se esconde al alejarse
document.addEventListener('DOMContentLoaded', () => {
  const sidebar = document.querySelector('.sidebar');
  if (!sidebar) return;
  const zona = document.createElement('div');
  zona.className = 'zona-menu';
  zona.setAttribute('aria-hidden', 'true');
  document.body.appendChild(zona);
  const html = document.documentElement.classList;
  let temporizador = null;
  zona.addEventListener('mouseenter', () => { if (html.contains('menu-oculto')) html.add('menu-asomado'); });
  sidebar.addEventListener('mouseenter', () => clearTimeout(temporizador));
  const esconder = () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { if (!sidebar.matches(':hover')) html.remove('menu-asomado'); }, 300);
  };
  sidebar.addEventListener('mouseleave', esconder);
  // Si el mouse salta del borde al contenido sin pasar por el menú, mouseleave no ocurre: se esconde igual
  document.addEventListener('mousemove', (e) => {
    if (html.contains('menu-asomado') && e.clientX > sidebar.getBoundingClientRect().right + 20) esconder();
  }, { passive: true });
});


// =============================================
// SWEETALERT2 TOAST WRAPPER
// =============================================
function showToast(message, type) {
  const iconMap = { success: 'success', error: 'error', warning: 'warning', info: 'info' };
  Swal.fire({
    toast: true,
    position: 'top-end',
    icon: iconMap[type] || 'info',
    title: message,
    showConfirmButton: false,
    timer: 3000,
    timerProgressBar: true,
    customClass: { popup: 'swal2-girlfit-toast' }
  });
}

// =============================================
// Validación de campos al escribir (mismas reglas que backend/src/utils/validar.js)
// Uso: <input data-validar="dni|celular|correo|nombre">. El servidor vuelve a validar siempre.
// =============================================
// =============================================
// NOMBRES Y APELLIDOS EN DOS CAMPOS
// =============================================
// <input data-nombre-de="nombre" data-parte="nombres">, <input data-nombre-de="nombre" data-parte="apellidos"> y
// <input type="hidden" id="nombre">: el oculto lleva siempre el nombre completo (lo leen los formularios).
const PARTICULAS_APELLIDO = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'santa', 'mc', 'van', 'von', 'da', 'do', 'dos']);
// Nombre completo en un campo -> { nombres, apellidos } (las dos últimas palabras son apellidos, con sus partículas)
function dividirNombre(completo) {
  const p = String(completo || '').trim().split(/\s+/).filter(Boolean);
  if (p.length <= 1) return { nombres: p[0] || '', apellidos: '' };
  if (p.length === 2) return { nombres: p[0], apellidos: p[1] };
  let i = p.length;
  for (let apellido = 0; apellido < 2 && i > 1; apellido++) {
    i--;
    while (i > 1 && PARTICULAS_APELLIDO.has(p[i - 1].toLowerCase())) i--;
  }
  return { nombres: p.slice(0, i).join(' '), apellidos: p.slice(i).join(' ') };
}
function parteNombre(id, parte) { return document.querySelector(`[data-nombre-de="${id}"][data-parte="${parte}"]`); }
function unirNombre(id) {
  const n = parteNombre(id, 'nombres'), a = parteNombre(id, 'apellidos'), oculto = document.getElementById(id);
  if (n && a && oculto) oculto.value = [n.value.trim(), a.value.trim()].filter(Boolean).join(' ');
}
function ponerNombre(id, nombres, apellidos) {
  const n = parteNombre(id, 'nombres'), a = parteNombre(id, 'apellidos');
  if (n) n.value = nombres || '';
  if (a) a.value = apellidos || '';
  unirNombre(id);
}
document.addEventListener('input', (e) => {
  const el = e.target.closest && e.target.closest('[data-nombre-de]');
  if (el) unirNombre(el.dataset.nombreDe);
});

const Validar = {
  reglas: {
    dni: { filtro: /\D/g, max: 8, ok: (v) => /^\d{8}$/.test(v) && !/^(\d)\1{7}$/.test(v), msg: 'El DNI debe tener 8 dígitos y ser real.' },
    celular: { filtro: /\D/g, max: 9, ok: (v) => /^9\d{8}$/.test(v), msg: 'El celular debe tener 9 dígitos y empezar con 9.' },
    correo: { max: 150, ok: (v) => /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v), msg: 'Correo no válido (ejemplo: nombre@gmail.com).' },
    nombre: { filtro: /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]/g, max: 150, ok: (v) => v.trim().length >= 3 && /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(v), msg: 'Escribe el nombre completo (solo letras).' },
    parteNombre: { filtro: /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]/g, max: 75, ok: (v) => v.trim().length >= 3 && /[aeiouáéíóúü]/i.test(v) && !/(\p{L})\1\1/iu.test(v.replace(/[\s'.\-]/g, '')), msg: 'Como figura en el DNI (mínimo 3 letras).' }
  },
  revisar(input, mostrar) {
    const regla = Validar.reglas[input.dataset.validar];
    if (!regla) return true;
    const v = input.value.trim();
    const valido = (!v && !input.required) || (v && regla.ok(v));
    input.setCustomValidity(valido ? '' : regla.msg);
    let aviso = input.nextElementSibling;
    if (!aviso || !aviso.classList.contains('invalid-feedback')) {
      aviso = document.createElement('div');
      aviso.className = 'invalid-feedback';
      input.insertAdjacentElement('afterend', aviso);
    }
    aviso.textContent = valido ? '' : (v ? regla.msg : 'Este campo es obligatorio.');
    if (mostrar || input.dataset.tocado) input.classList.toggle('is-invalid', !valido);
    return valido;
  },
  activar(raiz = document) {
    raiz.querySelectorAll('[data-validar]').forEach((input) => {
      if (input.dataset.validarListo) return;
      input.dataset.validarListo = '1';
      const regla = Validar.reglas[input.dataset.validar];
      if (!regla) return;
      if (regla.max) input.maxLength = regla.max;
      if (input.dataset.validar === 'dni' || input.dataset.validar === 'celular') input.inputMode = 'numeric';
      input.addEventListener('input', () => {
        if (regla.filtro) { const limpio = input.value.replace(regla.filtro, ''); if (limpio !== input.value) input.value = limpio; }
        Validar.revisar(input, false);
      });
      input.addEventListener('blur', () => { input.dataset.tocado = '1'; Validar.revisar(input, true); });
      Validar.revisar(input, false);
      // Al pulsar "Guardar" (antes de la validación nativa) se revisan todos los campos, también los
      // llenados por código al editar, y se marcan los que tienen error
      if (input.form && !input.form.dataset.validarListo) {
        input.form.dataset.validarListo = '1';
        input.form.addEventListener('click', (e) => {
          if (!e.target.closest('button[type=submit], input[type=submit], button:not([type])')) return;
          input.form.querySelectorAll('[data-validar]').forEach(i => { i.dataset.tocado = '1'; Validar.revisar(i, true); });
        }, true);
      }
    });
  },
  // Para formularios que se llenan por código (editar): revisa sin marcar en rojo hasta que se toque
  refrescar(raiz = document) {
    raiz.querySelectorAll('[data-validar]').forEach(i => { delete i.dataset.tocado; i.classList.remove('is-invalid'); Validar.revisar(i, false); });
  }
};
document.addEventListener('DOMContentLoaded', () => Validar.activar());
// Al abrir un formulario en ventana (nuevo o editar), se limpian las marcas rojas anteriores
document.addEventListener('shown.bs.modal', (e) => { if (e.target.querySelector('[data-validar]')) Validar.refrescar(e.target); });

// =============================================
// Campos numéricos (<input type="number">): el navegador deja escribir e, E, +, - y "." porque forman
// números válidos (1e5 = 100000). Aquí solo se permite lo que cada campo necesita:
//   - decimales solo si step tiene decimales (step="0.01" precios, "0.000001" coordenadas), con ese máximo
//   - negativo solo con data-negativos (latitud/longitud) o min negativo
// También al pegar o arrastrar texto, y la rueda del mouse no cambia el valor por accidente.
// Aplica a todos los campos, también a los que se crean después (por ejemplo, en ventanas emergentes).
// =============================================
(function camposNumericos() {
  const decimalesDe = (input) => { const s = String(input.getAttribute('step') || ''); return s.includes('.') ? s.split('.')[1].length : 0; };
  const permiteNegativo = (input) => input.hasAttribute('data-negativos') || Number(input.getAttribute('min')) < 0;
  // ¿El texto (completo) es un número aceptable para este campo? Vale también a medio escribir ("12." o "-")
  const valido = (input, texto) => {
    const dec = decimalesDe(input);
    const signo = permiteNegativo(input) ? '-?' : '';
    const decimales = dec ? `(\\.\\d{0,${dec}})?` : '';
    return new RegExp(`^${signo}\\d*${decimales}$`).test(texto);
  };
  const esNumerico = (el) => el && el.tagName === 'INPUT' && el.type === 'number' && !el.readOnly;

  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!esNumerico(el) || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return; // teclas de control: libres
    if (/[eE+,]/.test(e.key)) return e.preventDefault();
    if (e.key === '-' && !permiteNegativo(el)) return e.preventDefault();
    if (e.key === '.' && !decimalesDe(el)) return e.preventDefault();
    if (!/[\d.\-]/.test(e.key)) e.preventDefault();
  });
  // Pegar o arrastrar: se acepta solo si el resultado sigue siendo válido (el campo number no expone la
  // selección, así que se valida el texto pegado tal cual: "1e5", "-20" o "12,50" se rechazan)
  document.addEventListener('beforeinput', (e) => {
    const el = e.target;
    if (!esNumerico(el) || !e.data || !/^insert(FromPaste|FromDrop|Text|ReplacementText)$/.test(e.inputType)) return;
    const texto = e.data.trim();
    if (e.inputType === 'insertText' ? !/^[\d.\-]$/.test(texto) : !valido(el, texto)) e.preventDefault();
  });
  // Si algo se coló igual (tercer decimal, autocompletar, otro navegador) se corta, sin redondear:
  // 12.345 -> 12.34. Mientras se escribe ("12.") el navegador da value "" y no se toca.
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!esNumerico(el) || el.value === '' || valido(el, el.value)) return;
    let v = el.value;
    if (!permiteNegativo(el)) v = v.replace(/-/g, '');
    const dec = decimalesDe(el);
    const [entero, fraccion = ''] = v.split('.');
    v = dec ? (fraccion ? `${entero}.${fraccion.slice(0, dec)}` : entero) : entero;
    el.value = valido(el, v) ? v : '';
  });
  // La rueda del mouse sobre un campo enfocado cambiaba el valor sin querer al bajar por el formulario
  document.addEventListener('wheel', (e) => { if (esNumerico(e.target) && document.activeElement === e.target) e.target.blur(); }, { passive: true });
})();

// =============================================
// Campos de texto que solo aceptan ciertos caracteres: <input data-solo="...">
//   digitos   -> solo números (códigos, RUC, celular, CVV)
//   documento -> letras y números sin espacios ni signos (DNI o carné de extranjería), en mayúsculas
//   telefono  -> números, espacios, guiones y "+" (teléfonos fijos o con +51)
//   decimal   -> monto con punto y hasta 2 decimales (sin "e", signos ni negativos)
// Se aplica al escribir, pegar o autocompletar, también en ventanas que se crean después (SweetAlert).
// El servidor vuelve a validar siempre.
// =============================================
(function soloCaracteres() {
  const limpiar = {
    digitos: (v) => v.replace(/\D/g, ''),
    documento: (v) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
    telefono: (v) => v.replace(/[^\d+\s-]/g, ''),
    decimal: (v) => { const [e, ...d] = v.replace(/[^\d.]/g, '').split('.'); return d.length ? `${e}.${d.join('').slice(0, 2)}` : e; }
  };
  document.addEventListener('input', (e) => {
    const el = e.target, regla = el && el.dataset && limpiar[el.dataset.solo];
    if (!regla) return;
    const limpio = regla(el.value);
    if (limpio !== el.value) el.value = limpio;
  });
})();

// =============================================
// Listados paginados (Clientes, Pagos, Membresías): la API recibe ?pagina=&por_pagina=&q=
// y devuelve { filas, total, pagina, paginas }. La búsqueda se hace en el servidor (todas las páginas).
// =============================================
function crearListadoPaginado({ url, buscadorId, contenedorId, porPagina = 25, pintar }) {
  const estado = { pagina: 1, q: '' };
  const contenedor = document.getElementById(contenedorId);

  async function cargar(pagina = estado.pagina) {
    estado.pagina = Math.max(1, pagina);
    const params = new URLSearchParams({ pagina: estado.pagina, por_pagina: porPagina, q: estado.q });
    const res = await fetch(`${url}?${params}`);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudieron cargar los datos');
    if (!d.filas.length && d.total > 0 && estado.pagina > 1) return cargar(d.paginas); // la página quedó vacía (p. ej. tras eliminar)
    pintar(d.filas, d);
    pintarControles(d);
    return d;
  }

  function pintarControles(d) {
    if (!contenedor) return;
    const desde = d.total ? (d.pagina - 1) * d.por_pagina + 1 : 0;
    const hasta = Math.min(d.total, d.pagina * d.por_pagina);
    contenedor.innerHTML = `
      <small class="text-muted">${d.total ? `Mostrando ${desde}–${hasta} de ${d.total}` : 'Sin resultados'}${estado.q ? ` para "${escaparHTML(estado.q)}"` : ''}</small>
      <div class="btn-group btn-group-sm">
        <button type="button" class="btn btn-outline-secondary" data-pagina="${d.pagina - 1}" ${d.pagina <= 1 ? 'disabled' : ''}><i class="fas fa-chevron-left"></i> Anterior</button>
        <span class="btn btn-outline-secondary disabled">Página ${d.pagina} de ${d.paginas}</span>
        <button type="button" class="btn btn-outline-secondary" data-pagina="${d.pagina + 1}" ${d.pagina >= d.paginas ? 'disabled' : ''}>Siguiente <i class="fas fa-chevron-right"></i></button>
      </div>`;
  }

  if (contenedor) {
    contenedor.classList.add('d-flex', 'justify-content-between', 'align-items-center', 'flex-wrap', 'gap-2', 'mt-3');
    contenedor.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-pagina]');
      if (b && !b.disabled) cargar(Number(b.dataset.pagina)).catch(err => showToast(err.message, 'error'));
    });
  }
  const buscador = document.getElementById(buscadorId);
  if (buscador) {
    let espera;
    buscador.addEventListener('input', () => {
      clearTimeout(espera);
      espera = setTimeout(() => { estado.q = buscador.value.trim(); cargar(1).catch(err => showToast(err.message, 'error')); }, 350);
    });
  }
  return { cargar, recargar: () => cargar(estado.pagina) };
}

// App instalable (PWA): registra el service worker (backend/src/app.js -> /sw.js). Si el servidor está
// apagado, la app muestra cómo encenderlo en vez del error del navegador.
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// =============================================
// EQUIPO REVOCADO: sale del panel al instante
// =============================================
// Si el administrador revoca o elimina un equipo autorizado, sus pantallas abiertas se recargan y muestran
// "Este equipo no está autorizado" (el aviso solo dice que cambió la lista; cada equipo pregunta por sí mismo).
(function vigilarEquipo() {
  if (/login|recuperar/.test(location.pathname)) return;
  const conectar = () => window.io('/web', { transports: ['websocket', 'polling'] }).on('actualizado', (d) => {
    if (!d || !d.areas || !d.areas.includes('equipos')) return;
    fetch('/api/session').then(r => { if (r.status === 403) window.top.location.reload(); }).catch(() => {});
  });
  if (window.io) return conectar();
  const s = document.createElement('script');
  s.src = '/socket.io/socket.io.js';
  s.onload = () => window.io && conectar();
  document.head.appendChild(s);
})();
