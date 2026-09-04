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

    if (data.loggedIn) {
      // Aplicar restricciones según perfil
      const perfil = data.user.perfil.toLowerCase();
      
      // Mostrar el nombre del usuario logueado
      const userDisplays = document.querySelectorAll('.user-display-name');
      userDisplays.forEach(el => el.textContent = data.user.nombre);
      const profileDisplays = document.querySelectorAll('#user-display-profile');
      profileDisplays.forEach(el => el.textContent = data.user.perfil);

      const links = document.querySelectorAll('.sidebar a');
      links.forEach(link => {
        const href = link.getAttribute('href')?.toLowerCase() || '';
        if (href.includes('dashboard') || href === '#' || link.classList.contains('logo-link')) return;

        if (perfil === 'cliente') {
           if (href.includes('usuarios') || href.includes('perfiles') || href.includes('productos')) {
               link.style.display = 'none';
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

      // Si es un cliente, quitarle botones de "Crear", "Editar" y "Eliminar"
      if (perfil === 'cliente') {
         const btnActions = document.querySelectorAll('.btn-gym, .btn-outline-primary, .btn-outline-danger');
         btnActions.forEach(btn => {
            if(btn.id !== 'btn-biometria' && !btn.id.includes('theme') && !btn.id.includes('logout') && !btn.classList.contains('w-100')) {
                btn.style.display = 'none';
            }
         });
      }
      
      // Expulsar si intenta entrar a una URL no permitida
      const currentPage = window.location.pathname.toLowerCase();
      if (perfil === 'cliente' && (currentPage.includes('usuarios') || currentPage.includes('perfiles') || currentPage.includes('productos'))) {
         window.location.href = 'dashboard.html';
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
