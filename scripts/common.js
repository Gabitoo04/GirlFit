// SEGURIDAD Y PERMISOS VISUALES
// =============================================
async function verificarYAplicarPermisos() {
  const isLoginPage = window.location.pathname.includes('login') || window.location.pathname.includes('recuperar') || window.location.pathname === '/';
  
  try {
    const res = await fetch('/api/session');
    const data = await res.json();
    
    if (!data.loggedIn && !isLoginPage) {
      window.location.href = 'login.html';
      return;
    }
    
    if (data.loggedIn && isLoginPage) {
      window.location.href = 'dashboard.html';
      return;
    }

    if (data.loggedIn) {
      // Aplicar restricciones según perfil
      const perfil = data.user.perfil.toLowerCase();
      
      // Mostrar el nombre en algún lado si existiera la clase
      const userDisplays = document.querySelectorAll('.user-display-name');
      userDisplays.forEach(el => el.textContent = data.user.nombre);
      const profileDisplays = document.querySelectorAll('#user-display-profile');
      profileDisplays.forEach(el => el.textContent = data.user.perfil);

      const links = document.querySelectorAll('.sidebar a');
      links.forEach(link => {
        const href = link.getAttribute('href')?.toLowerCase() || '';
        if (href.includes('dashboard') || href === '#' || link.classList.contains('logo-link')) return;

        if (perfil === 'cliente') {
           // Clientes solo ven Rutinas
           if (href.includes('usuarios') || href.includes('perfiles') || href.includes('productos')) {
               link.style.display = 'none';
           }
        } else if (perfil === 'entrenadora' || perfil === 'entrenador') {
           // Entrenadores no ven Perfiles ni Productos
           if (href.includes('perfiles') || href.includes('productos')) {
               link.style.display = 'none';
           }
        } else if (perfil === 'recepcionista') {
           // Recepcionistas solo ven Usuarios y Productos
           if (href.includes('perfiles') || href.includes('rutinas')) {
               link.style.display = 'none';
           }
        }
      });

      // Si es un cliente, quitarle botones de "Crear", "Editar" y "Eliminar" en las páginas que sí ve (ej. Rutinas)
      if (perfil === 'cliente') {
         const btnActions = document.querySelectorAll('.btn-gym, .btn-outline-primary, .btn-outline-danger');
         btnActions.forEach(btn => {
            // No ocultar botones de tema, logout o biometría
            if(btn.id !== 'btn-biometria' && !btn.id.includes('theme') && !btn.id.includes('logout') && !btn.classList.contains('w-100')) {
                btn.style.display = 'none';
            }
         });
      }
      
      // Expulsar si intenta entrar a una URL no permitida escribiéndola directamente
      const currentPage = window.location.pathname.toLowerCase();
      if (perfil === 'cliente' && (currentPage.includes('usuarios') || currentPage.includes('perfiles') || currentPage.includes('productos'))) {
         window.location.href = 'dashboard.html';
      }
    }
  } catch(e) {
     console.error('Error verificando sesión', e);
  }
}

document.addEventListener('DOMContentLoaded', verificarYAplicarPermisos);

// =============================================
// LOGOUT
// =============================================
async function handleLogout() {
  try {
    await fetch('/api/logout', { method: 'POST' });
  } catch (error) {
    console.error('Error al cerrar sesión:', error);
  }
  window.location.href = '/login.html';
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
    document.body.classList.add('dark-theme');
    updateThemeButton(true);
  }
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-theme');
  localStorage.setItem('girlfit_theme', isDark ? 'dark' : 'light');
  updateThemeButton(isDark);
}

function updateThemeButton(isDark) {
  const themeBtn = document.getElementById('theme-toggle-btn');
  if (themeBtn) {
    themeBtn.innerHTML = isDark 
      ? '<i="fas fa-sun me-2"></i> Tema Claro' 
      : '<i="fas fa-moon me-2"></i> Tema Oscuro';
  }
}

// Inicializar tema al cargar la página
document.addEventListener('DOMContentLoaded', initTheme);


// =============================================

document.addEventListener('DOMContentLoaded', () => {
  verificarYAplicarPermisos();
  initTheme();
});
