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
      window.location.href = '/dashboard.html';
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

  if (btn) {
    btn.classList.add('btn-loading');
    btn.disabled = true;
  }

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
    if (btn) {
      btn.classList.remove('btn-loading');
      btn.disabled = false;
    }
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
// BIOMETRÍA (WEBAUTHN - PASSKEYS)
// =============================================

const { startRegistration, startAuthentication } = window.SimpleWebAuthnBrowser || {};

async function vincularBiometria() {
  if (!startRegistration) {
    Swal.fire('Atención', 'Librería WebAuthn no cargada', 'info');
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
        Swal.fire('Atención', 'Registro biométrico cancelado por el usuario.', 'info');
      } else {
        Swal.fire('Atención', 'Error en registro biométrico: ' + error.message, 'info');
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
      Swal.fire('Atención', 'Biometría vinculada con éxito! Ya puedes iniciar sesión con tu huella/rostro.', 'info');
    } else {
      Swal.fire('Atención', 'No se pudo verificar la biometría: ' + resultado.error, 'info');
    }
  } catch (error) {
    console.error(error);
    Swal.fire('Atención', 'Hubo un error al intentar vincular la biometría.', 'info');
  }
}

async function loginBiometrico() {
  if (!startAuthentication) {
    Swal.fire('Atención', 'Librería WebAuthn no cargada', 'info');
    return;
  }

  const correo = document.getElementById('login-email').value.trim();
  if (!correo) {
    const errorDiv = document.getElementById('login-error');
    if (errorDiv) {
      errorDiv.textContent = 'Por favor, ingresa tu correo primero para usar la biometría.';
      errorDiv.style.display = 'block';
    } else {
      Swal.fire('Atención', 'Ingresa tu correo primero', 'info');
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
      Swal.fire('Atención', 'Verificación biométrica fallida: ' + resultado.error, 'info');
    }
  } catch (error) {
    console.error(error);
    Swal.fire('Atención', error.message, 'info');
  }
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

  const registerForm = document.getElementById('registerForm');
  if (registerForm) {
    registerForm.removeEventListener('submit', handleRegister);
    registerForm.addEventListener('submit', handleRegister);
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
      window.location.href = '/dashboard.html';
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
      Swal.fire('¡Seguridad Activada!', 'Se ha vinculado tu dispositivo. Ingresando al sistema...', 'success').then(() => { window.location.href = '/dashboard.html'; });
    }
  } catch (e) {
    if (typeof Swal !== 'undefined') {
      Swal.fire('Error', e.message, 'error');
    } else {
      Swal.fire('Atención', e.message, 'info');
    }
  }
}
