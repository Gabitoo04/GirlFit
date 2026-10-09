let recoveryEmail = '';
let recoveryCode = '';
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
      window.location.href = '/dashboard';
    } else if (response.ok && data.requires2FA) {
      // Pedir 2FA
      mostrarModal2FA();
    } else if (response.ok && data.requires2FASetup) {
        vincular2FA();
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
// RECUPERAR CONTRASEÑA - PASO 1: Enviar Código
// =============================================
async function handleEnviarCodigo() {
  const email = document.getElementById('recovery-email').value.trim();
  recoveryEmail = email;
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

    if (response.ok) {
      document.getElementById('step-email').classList.add('step-hidden');
      document.getElementById('step-code').classList.remove('step-hidden');
      document.getElementById('otp-1').focus();
      
      // Mostrar el código en un alert si estamos en modo simulación (útil para pruebas)
      
    } else {
      showError(errorDiv, data.error || 'Error enviando el código');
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

  if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    showError(errorDiv, 'La contraseña debe tener al menos 8 caracteres, con letras y números');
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
// INICIALIZACIÓN DIRECTA (sin DOMContentLoaded para evitar problemas de timing)
// =============================================
function initAuth() {
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    // Evitar duplicar listeners
    loginForm.removeEventListener('submit', handleLogin);
    loginForm.addEventListener('submit', handleLogin);
  }

  setupOtpInputs();
  if (typeof setupPasswordStrength === 'function') setupPasswordStrength();
}

// Ejecutar inmediatamente
initAuth();

// Por si acaso, también intentar en DOMContentLoaded
document.addEventListener('DOMContentLoaded', initAuth);

// LOGICA DE 2FA
function mostrarModal2FA() {
  Swal.fire({
    title: 'Autenticación de 2 Pasos',
    text: 'Abre tu app Google Authenticator e ingresa el código de 6 dígitos.',
    input: 'text',
    inputAttributes: {
      maxlength: 6,
      autocapitalize: 'off',
      autocorrect: 'off'
    },
    showCancelButton: true,
    confirmButtonText: 'Verificar',
    confirmButtonColor: 'var(--gf-pink)',
    showLoaderOnConfirm: true,
    preConfirm: (code) => {
      return fetch('/api/login/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: code })
      })
      .then(response => {
        if (!response.ok) {
          throw new Error('Código inválido');
        }
        return response.json();
      })
      .catch(error => {
        Swal.showValidationMessage(error.message);
      });
    },
    allowOutsideClick: () => !Swal.isLoading()
  }).then((result) => {
    if (result.isConfirmed) {
      window.location.href = '/dashboard';
    } else {
      // Revertir loading
      const btn = document.querySelector('#loginForm button[type="submit"]');
      if (btn) {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
      }
    }
  });
}

// =============================================
// 2FA SETUP
// =============================================
async function vincular2FA() {
  try {
    const resp = await fetch('/api/2fa/setup');
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error al solicitar 2FA');
    
    const { value: code } = await Swal.fire({
      title: 'Seguridad Obligatoria (2FA)',
      html: `
        <div style="font-size: 0.9rem;">
          <p>1. Abre <strong>Google Authenticator</strong> (o Authy).</p>
          <p>2. Escanea este código QR:</p>
          <img src="${data.qrCode}" alt="QR Code" class="img-fluid mb-3 border rounded shadow-sm" style="max-width: 200px;">
          <p>3. Ingresa el código de 6 dígitos para confirmar:</p>
        </div>
      `,
      input: 'text',
      inputAttributes: {
        maxlength: 6,
        autocapitalize: 'off',
        autocorrect: 'off',
        style: 'text-align: center; font-size: 1.5rem; letter-spacing: 5px;'
      },
      showCancelButton: true,
      confirmButtonText: 'Vincular y Entrar',
      confirmButtonColor: 'var(--gf-pink)',
      cancelButtonText: 'Cancelar',
      showLoaderOnConfirm: true,
      preConfirm: (code) => {
        if (!code || code.length < 6) {
           Swal.showValidationMessage('Ingresa los 6 dígitos');
           return false;
        }
        return fetch('/api/2fa/verify-setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: code })
        })
        .then(response => {
          if (!response.ok) throw new Error('Código inválido o incorrecto');
          return response.json();
        })
        .catch(error => {
          Swal.showValidationMessage(error.message);
        });
      },
      allowOutsideClick: () => !Swal.isLoading()
    });

    if (code) {
      Swal.fire('¡Seguridad Activada!', 'Se ha vinculado tu dispositivo. Ingresando al sistema...', 'success').then(() => { window.location.href = '/dashboard'; });
    }
  } catch (e) {
    if (typeof Swal !== 'undefined') {
      Swal.fire('Error', e.message, 'error');
    } else {
      Swal.fire('Atención', e.message, 'info');
    }
  }
}
