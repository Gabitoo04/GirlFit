// =============================================
// GIRL FIT - Lógica Frontend (main.js)
// =============================================

// Variable global para guardar el correo durante recuperación
let recoveryEmail = '';
let recoveryCode = '';

// =============================================
// INICIALIZACIÓN - Se ejecuta al cargar cada página
// =============================================
document.addEventListener('DOMContentLoaded', () => {
  // Si estamos en la página de login, configurar el formulario
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
  }

  // Si estamos en la página de registro, configurar el formulario
  const registerForm = document.getElementById('registerForm');
  if (registerForm) {
    registerForm.addEventListener('submit', handleRegister);
  }

  // Si estamos en el dashboard, cargar estadísticas y gráficos
  const chartIngresos = document.getElementById('chartIngresos');
  if (chartIngresos) {
    loadDashboard();
  }

  // Configurar OTP inputs (auto-focus al siguiente)
  setupOtpInputs();

  // Configurar barra de seguridad de contraseña
  setupPasswordStrength();
});

// =============================================
// LOGIN
// =============================================
async function handleLogin(e) {
  e.preventDefault();

  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errorDiv = document.getElementById('login-error');
  const btn = e.target.querySelector('button[type="submit"]');

  // Limpiar errores previos
  hideError(errorDiv);
  removeInputError('login-email');
  removeInputError('login-password');

  if (!email || !password) {
    showError(errorDiv, 'Por favor completa todos los campos');
    return;
  }

  // Mostrar loading
  btn.classList.add('btn-loading');
  btn.disabled = true;

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (response.ok && data.success) {
      // Login exitoso → redirigir al dashboard
      window.location.href = '/dashboard.html';
    } else {
      // Mostrar error
      showError(errorDiv, data.error || 'Error al iniciar sesión');

      // Marcar inputs con error según el tipo
      if (data.error && data.error.includes('no encontrado')) {
        addInputError('login-email');
      } else if (data.error && data.error.includes('Contraseña')) {
        addInputError('login-password');
      }
    }

  } catch (error) {
    showError(errorDiv, 'Error de conexión con el servidor');
    console.error('Error:', error);
  } finally {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

// =============================================
// REGISTRO
// =============================================
async function handleRegister(e) {
  e.preventDefault();

  const nombre = document.getElementById('reg-nombre').value.trim();
  const correo = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const confirm = document.getElementById('reg-confirm').value;
  const perfil = document.getElementById('reg-perfil').value;
  const errorDiv = document.getElementById('register-error');
  const successDiv = document.getElementById('register-success');
  const btn = e.target.querySelector('button[type="submit"]');

  hideError(errorDiv);
  hideError(successDiv);

  if (!nombre || !correo || !password || !confirm) {
    showError(errorDiv, 'Completa todos los campos');
    return;
  }

  if (password.length < 6) {
    showError(errorDiv, 'La contraseña debe tener al menos 6 caracteres');
    return;
  }

  if (!/[A-Z]/.test(password)) {
    showError(errorDiv, 'La contraseña debe tener al menos una mayúscula');
    return;
  }

  if (!/[0-9]/.test(password)) {
    showError(errorDiv, 'La contraseña debe tener al menos un número');
    return;
  }

  if (password !== confirm) {
    showError(errorDiv, 'Las contraseñas no coinciden');
    return;
  }

  btn.classList.add('btn-loading');
  btn.disabled = true;

  try {
    const response = await fetch('/api/registro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, correo, password, perfil })
    });

    const data = await response.json();

    if (response.ok && data.success) {
      successDiv.textContent = '✅ Cuenta creada. Redirigiendo al login...';
      successDiv.style.display = 'block';
      successDiv.classList.add('show', 'success');

      setTimeout(() => {
        window.location.href = '/login.html';
      }, 2000);

    } else {
      showError(errorDiv, data.error || 'Error al crear la cuenta');
    }

  } catch (error) {
    showError(errorDiv, 'Error de conexión con el servidor');
    console.error('Error:', error);
  } finally {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

// =============================================
// RECUPERAR CONTRASEÑA - PASO 1: Enviar Código
// =============================================
async function handleEnviarCodigo() {
  const email = document.getElementById('recovery-email').value.trim();
  const errorDiv = document.getElementById('recovery-error');
  const btn = event.target;

  hideError(errorDiv);

  if (!email) {
    showError(errorDiv, 'Ingresa tu correo electrónico');
    return;
  }

  // Validar formato de email
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    showError(errorDiv, 'Ingresa un correo válido');
    return;
  }

  btn.classList.add('btn-loading');
  btn.disabled = true;

  try {
    const response = await fetch('/api/recuperar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });

    const data = await response.json();

    if (response.ok && data.success) {
      // Guardar email para los siguientes pasos
      recoveryEmail = email;

      // Mostrar paso 2
      document.getElementById('step-email').classList.add('step-hidden');
      document.getElementById('step-code').classList.remove('step-hidden');

      // Focus al primer input OTP
      const firstOtp = document.getElementById('otp-1');
      if (firstOtp) firstOtp.focus();

    } else {
      showError(errorDiv, data.error || 'Error al enviar el código');
    }

  } catch (error) {
    showError(errorDiv, 'Error de conexión con el servidor');
    console.error('Error:', error);
  } finally {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

// =============================================
// RECUPERAR CONTRASEÑA - PASO 2: Verificar Código
// =============================================
async function handleVerificarCodigo() {
  const errorDiv = document.getElementById('code-error');
  const btn = event.target;

  hideError(errorDiv);

  // Recoger el código de los 6 inputs
  let codigo = '';
  for (let i = 1; i <= 6; i++) {
    const input = document.getElementById(`otp-${i}`);
    codigo += input.value;
  }

  if (codigo.length !== 6) {
    showError(errorDiv, 'Ingresa el código completo de 6 dígitos');
    return;
  }

  btn.classList.add('btn-loading');
  btn.disabled = true;

  try {
    const response = await fetch('/api/verificar-codigo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: recoveryEmail, codigo })
    });

    const data = await response.json();

    if (response.ok && data.success) {
      // Guardar código verificado
      recoveryCode = codigo;

      // Mostrar paso 3
      document.getElementById('step-code').classList.add('step-hidden');
      document.getElementById('step-newpass').classList.remove('step-hidden');

    } else {
      showError(errorDiv, data.error || 'Código inválido');
    }

  } catch (error) {
    showError(errorDiv, 'Error de conexión con el servidor');
    console.error('Error:', error);
  } finally {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

// =============================================
// RECUPERAR CONTRASEÑA - PASO 3: Nueva Contraseña
// =============================================
async function handleResetPassword() {
  const newPassword = document.getElementById('new-password').value;
  const confirmPassword = document.getElementById('confirm-password').value;
  const errorDiv = document.getElementById('reset-error');
  const successDiv = document.getElementById('reset-success');
  const btn = event.target;

  hideError(errorDiv);
  successDiv.style.display = 'none';

  if (!newPassword || !confirmPassword) {
    showError(errorDiv, 'Completa ambos campos');
    return;
  }

  if (newPassword.length < 6) {
    showError(errorDiv, 'La contraseña debe tener al menos 6 caracteres');
    return;
  }

  if (newPassword !== confirmPassword) {
    showError(errorDiv, 'Las contraseñas no coinciden');
    return;
  }

  btn.classList.add('btn-loading');
  btn.disabled = true;

  try {
    const response = await fetch('/api/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: recoveryEmail,
        codigo: recoveryCode,
        newPassword
      })
    });

    const data = await response.json();

    if (response.ok && data.success) {
      // Mostrar éxito
      successDiv.textContent = '✅ Contraseña actualizada. Redirigiendo al login...';
      successDiv.style.display = 'block';
      btn.style.display = 'none';

      // Redirigir al login después de 2 segundos
      setTimeout(() => {
        window.location.href = '/login.html';
      }, 2000);

    } else {
      showError(errorDiv, data.error || 'Error al cambiar contraseña');
    }

  } catch (error) {
    showError(errorDiv, 'Error de conexión con el servidor');
    console.error('Error:', error);
  } finally {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

// =============================================
// DASHBOARD - Cargar estadísticas y gráficos
// =============================================
async function loadDashboard() {
  try {
    const response = await fetch('/api/dashboard-stats');
    const data = await response.json();

    if (response.ok && data.success) {
      const stats = data.stats;

      // Actualizar tarjetas con datos reales
      document.getElementById('stat-usuarios').textContent = stats.usuariosActivos;
      document.getElementById('stat-ingresos').textContent = stats.ingresosHoy;
      document.getElementById('stat-perfiles').textContent = stats.perfilesCreados;
      document.getElementById('stat-productos').textContent = stats.productosBajos;

      // Renderizar gráficos
      renderChartIngresos(stats.ingresosSemana);
      renderChartPerfiles(stats.distribucionPerfiles);

    } else {
      console.error('Error al cargar estadísticas:', data.error);
    }

  } catch (error) {
    console.error('Error al cargar el dashboard:', error);
  }
}

// =============================================
// GRÁFICO DE BARRAS - Ingresos por Día
// =============================================
function renderChartIngresos(ingresosSemana) {
  const ctx = document.getElementById('chartIngresos').getContext('2d');

  // Si no hay datos, mostrar días de la semana vacíos
  const labels = ingresosSemana.length > 0
    ? ingresosSemana.map(d => d.dia)
    : ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const valores = ingresosSemana.length > 0
    ? ingresosSemana.map(d => d.total)
    : [0, 0, 0, 0, 0, 0, 0];

  new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Ingresos',
        data: valores,
        backgroundColor: [
          '#f192b9', '#f5d03a', '#434547', '#ebe5d9',
          '#f192b9', '#f5d03a', '#434547'
        ],
        borderColor: [
          '#e07ea6', '#e0bc2f', '#333335', '#d4cfc5',
          '#e07ea6', '#e0bc2f', '#333335'
        ],
        borderWidth: 2,
        borderRadius: 8,
        borderSkipped: false
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { stepSize: 1, font: { weight: 'bold' } },
          grid: { color: 'rgba(0,0,0,0.05)' }
        },
        x: {
          ticks: { font: { weight: 'bold' } },
          grid: { display: false }
        }
      }
    }
  });
}

// =============================================
// GRÁFICO DE DONA - Distribución por Perfil
// =============================================
function renderChartPerfiles(distribucion) {
  const ctx = document.getElementById('chartPerfiles').getContext('2d');

  const labels = distribucion.map(d => d.perfil);
  const valores = distribucion.map(d => d.total);

  new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: valores,
        backgroundColor: ['#f192b9', '#f5d03a', '#434547'],
        borderColor: ['#fff', '#fff', '#fff'],
        borderWidth: 3,
        hoverOffset: 10
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '60%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            padding: 20,
            usePointStyle: true,
            pointStyleWidth: 12,
            font: { size: 14, weight: 'bold' }
          }
        }
      }
    }
  });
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
// OTP INPUTS - Auto-focus y navegación
// =============================================
function setupOtpInputs() {
  const otpInputs = document.querySelectorAll('.otp-input');
  if (otpInputs.length === 0) return;

  otpInputs.forEach((input, index) => {
    // Al escribir un dígito, avanzar al siguiente
    input.addEventListener('input', (e) => {
      // Solo permitir números
      e.target.value = e.target.value.replace(/[^0-9]/g, '');

      if (e.target.value.length === 1 && index < otpInputs.length - 1) {
        otpInputs[index + 1].focus();
      }
    });

    // Al presionar Backspace vacío, retroceder al anterior
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !e.target.value && index > 0) {
        otpInputs[index - 1].focus();
      }
    });

    // Al pegar un código completo, distribuir en los inputs
    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6);
      pasted.split('').forEach((char, i) => {
        if (otpInputs[i]) {
          otpInputs[i].value = char;
        }
      });
      // Focus al último input rellenado
      const lastIndex = Math.min(pasted.length, otpInputs.length) - 1;
      if (lastIndex >= 0) otpInputs[lastIndex].focus();
    });
  });
}


// =============================================
// SEGURIDAD DE CONTRASE�A (Barra de progreso)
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
// BIOMETR�A (WEBAUTHN - PASSKEYS)
// =============================================

const { startRegistration, startAuthentication } = window.SimpleWebAuthnBrowser || {};

async function vincularBiometria() {
  if (!startRegistration) {
    alert('Librería WebAuthn no cargada');
    return;
  }

  try {
    // 1. Pedir opciones de registro al servidor
    const respOpciones = await fetch('/api/webauthn/registro/opciones');
    if (!respOpciones.ok) throw new Error('Error al generar opciones de biometr�a');
    const opciones = await respOpciones.json();

    // 2. Mostrar la interfaz nativa del navegador (Huella/Rostro)
    let asseResp;
    try {
      asseResp = await startRegistration(opciones);
    } catch (error) {
      if (error.name === 'NotAllowedError') {
        alert('Registro biométrico cancelado por el usuario.');
      } else {
        alert('Error en registro biométrico: ' + error.message);
      }
      return;
    }

    // 3. Enviar la respuesta firmada al servidor para validarla
    const respVerificacion = await fetch('/api/webauthn/registro/verificar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(asseResp),
    });
    const resultado = await respVerificacion.json();

    if (resultado.verified) {
      alert('Biometría vinculada con éxito! Ya puedes iniciar sesión con tu huella/rostro.');
    } else {
      alert('No se pudo verificar la biometría: ' + resultado.error);
    }
  } catch (error) {
    console.error(error);
    alert('Hubo un error al intentar vincular la biometría.');
  }
}

async function loginBiometrico() {
  if (!startAuthentication) {
    alert('Librería WebAuthn no cargada');
    return;
  }

  const correo = document.getElementById('login-email').value.trim();
  if (!correo) {
    const errorDiv = document.getElementById('login-error');
    if (errorDiv) {
      errorDiv.textContent = 'Por favor, ingresa tu correo primero para usar la biometría.';
      errorDiv.style.display = 'block';
    } else {
      alert('Ingresa tu correo primero');
    }
    return;
  }

  try {
    // 1. Pedir opciones de login al servidor (enviando el correo)
    const respOpciones = await fetch('/api/webauthn/login/opciones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo })
    });
    
    const opciones = await respOpciones.json();
    if (!respOpciones.ok) throw new Error(opciones.error || 'Error al solicitar login biométrico');

    // 2. Mostrar interfaz nativa
    let asseResp;
    try {
      asseResp = await startAuthentication(opciones);
    } catch (error) {
      console.error(error);
      return; // Cancelado por el usuario o error nativo
    }

    // 3. Verificar con el servidor
    const respVerificacion = await fetch('/api/webauthn/login/verificar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(asseResp),
    });
    
    const resultado = await respVerificacion.json();
    if (resultado.success) {
      // Login exitoso, redirigir al dashboard
      window.location.href = '/dashboard.html';
    } else {
      alert('Verificación biométrica fallida: ' + resultado.error);
    }
  } catch (error) {
    console.error(error);
    alert(error.message);
  }
}


