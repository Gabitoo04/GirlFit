// =============================================
// GIRL FIT - Lógica Común (common.js)
// =============================================

// =============================================
// SEGURIDAD Y PERMISOS VISUALES
// =============================================
async function verificarYAplicarPermisos() {
  const isLoginPage = window.location.pathname.includes('login') || window.location.pathname.includes('recuperar') || window.location.pathname.includes('registro') || window.location.pathname === '/';
  
  try {
    const res = await fetch('/api/session');
    const data = await res.json();
    
    if (!data.loggedIn && !isLoginPage) {
      window.location.replace('login.html');
      return;
    }
    
    if (data.loggedIn && isLoginPage) {
      window.location.href = 'dashboard.html';
      return;
    }
    
    if (data.loggedIn && data.user) {
      const perfilRaw = data.user.perfil || data.perfil;
      const perfil = perfilRaw.toLowerCase();
      
      // Export profile globally so other scripts (like membresias.js) can use it easily
      window.userSessionProfile = (perfil === 'usuario' || perfil === 'cliente') ? 'Cliente' : perfilRaw;
      
      // Update UI names
      const nameDisplays = document.querySelectorAll('.user-display-name');
      const profileDisplays = document.querySelectorAll('#user-display-profile, .user-display-profile');
      nameDisplays.forEach(el => el.textContent = data.user.nombre);
      profileDisplays.forEach(el => el.textContent = data.user.perfil);

      // Handle Sidebar visibility
      const links = document.querySelectorAll('.sidebar a');
      links.forEach(link => {
        const href = link.getAttribute('href')?.toLowerCase() || '';
        if (href === '#' || link.classList.contains('logo-link')) return;

        if (perfil === 'cliente' || perfil === 'usuario') {
           // Ocultar admin links para clientes
           if (href.includes('usuarios') || href.includes('perfiles') || href.includes('dashboard')) {
               link.style.display = 'none';
           }
           // Asegurar que productos sí se vea
           if (href.includes('productos')) {
               link.style.display = 'block';
           }
        } else if (perfil === 'entrenadora' || perfil === 'entrenador') {
           if (href.includes('perfiles') || href.includes('productos')) {
               link.style.display = 'none';
           }
        } else if (perfil === 'recepcionista') {
           if (href.includes('perfiles') || href.includes('rutinas')) {
               link.style.display = 'none';
           }
        }
      });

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
  try {
    await fetch('/api/logout', { method: 'POST' });
  } catch (error) {
    console.error('Error al cerrar sesión:', error);
  }
  window.location.replace('login.html');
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
// SISTEMA DE TOASTS (Notificaciones)
// =============================================
function showToast(message, type = 'success') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = 'position:fixed;top:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:10px;';
    document.body.appendChild(container);
  }

  const colors = {
    success: { bg: '#f192b9', icon: 'fa-check-circle', color: '#333' },
    error: { bg: '#dc3545', icon: 'fa-times-circle', color: '#fff' },
    warning: { bg: '#f5d03a', icon: 'fa-exclamation-circle', color: '#333' },
    info: { bg: '#333335', icon: 'fa-info-circle', color: '#fff' }
  };
  const c = colors[type] || colors.info;

  const toast = document.createElement('div');
  toast.style.cssText = `background:${c.bg};color:${c.color};padding:12px 18px;border-radius:10px;font-weight:600;font-size:0.9rem;font-family:'Montserrat',sans-serif;box-shadow:0 4px 15px rgba(0,0,0,0.2);display:flex;align-items:center;gap:10px;min-width:250px;max-width:350px;opacity:0;transform:translateX(50px);transition:all 0.3s ease;`;
  toast.innerHTML = `<i class="fas ${c.icon}"></i><span>${message}</span>`;

  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(50px)';
    setTimeout(() => toast.remove(), 350);
  }, 3500);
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
function marcarSidebarActivo() {
  const links = document.querySelectorAll('.sidebar a[href$=".html"]');
  const path = window.location.pathname.split('/').pop() || 'dashboard.html';
  
  links.forEach(link => {
    link.classList.remove('active');
    if (link.getAttribute('href') === path) {
      link.classList.add('active');
    }
  });
}

document.addEventListener('DOMContentLoaded', marcarSidebarActivo);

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
