// =============================================
// GIRL FIT - Inscripción Rápida con Deep-Scan
// =============================================

let isCameraActive = false;
let faceDescriptors = []; // Aquí guardaremos los vectores faciales
let videoEl, canvasEl, statusEl, btnCapture, scanFeedback, scanText;

async function buscarDni(dni) {
  const nombreInput = document.getElementById('nombre');
  const apellidosInput = document.getElementById('apellidos');
  nombreInput.placeholder = 'Buscando...';
  apellidosInput.placeholder = 'Buscando...';
  try {
    const res = await fetch('/api/consultas/dni/' + dni);
    if (res.ok) {
      const data = await res.json();
      if (data.first_name) {
        nombreInput.value = data.first_name;
        apellidosInput.value = (data.first_last_name + ' ' + data.second_last_name).trim();
        nombreInput.classList.remove('is-invalid');
        apellidosInput.classList.remove('is-invalid');
      } else {
        Swal.fire('Información', 'El DNI ingresado no devolvió datos de nombres', 'info');
      }
    } else {
      const errData = await res.json().catch(()=>({}));
      Swal.fire('Error en DNI', errData.error || 'No se pudo consultar el DNI (Posible token expirado o servicio caído).', 'error');
    }
  } catch(e) {
    console.error(e);
    Swal.fire('Error de red', 'No se pudo conectar al servidor para validar el DNI', 'error');
  } finally {
    nombreInput.placeholder = '';
    apellidosInput.placeholder = '';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const dniInput = document.getElementById('documento');
  if (dniInput) {
    dniInput.addEventListener('input', (e) => {
      const val = e.target.value.trim();
      if (val.length === 8 && /^\d+$/.test(val)) buscarDni(val);
    });
  }

  const form = document.getElementById('formInscripcion');
  if (form) form.addEventListener('submit', procesarInscripcion);
  
  videoEl = document.getElementById('videoElement');
  canvasEl = document.getElementById('canvasElement');
  statusEl = document.getElementById('camera-status');
  btnCapture = document.getElementById('btn-capture');
  scanFeedback = document.getElementById('scan-feedback');
  scanText = document.getElementById('scan-text');

  // Precargar modelos de IA de inmediato (silencioso)
  try {
    console.log("Cargando modelos MediaPipe...");
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
      faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
      faceapi.nets.faceRecognitionNet.loadFromUri('/models')
    ]);
    console.log("Modelos IA cargados exitosamente.");
  } catch (err) {
    console.error("Error cargando modelos IA:", err);
  }
});

// =============================================
// LÓGICA DE RECONOCIMIENTO FACIAL (DEEP-SCAN)
// =============================================

async function iniciarCamara() {
  if (isCameraActive) return;
  
  statusEl.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Iniciando cámara...';
  
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
    videoEl.srcObject = stream;
    videoEl.style.display = 'block';
    
    // Esperar a que el video empiece a reproducirse
    videoEl.addEventListener('play', () => {
      isCameraActive = true;
      statusEl.style.display = 'none';
      btnCapture.disabled = false;
      
      // Ajustar canvas al tamaño del video
      const displaySize = { width: videoEl.videoWidth, height: videoEl.videoHeight };
      faceapi.matchDimensions(canvasEl, displaySize);
      
      // Bucle de dibujado de malla en tiempo real
      setInterval(async () => {
        if (!isCameraActive) return;
        const detections = await faceapi.detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions())
                                       .withFaceLandmarks();
        
        const ctx = canvasEl.getContext('2d');
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        
        if (detections) {
          const resizedDetections = faceapi.resizeResults(detections, displaySize);
          faceapi.draw.drawDetections(canvasEl, resizedDetections);
          faceapi.draw.drawFaceLandmarks(canvasEl, resizedDetections);
        }
      }, 100);
    });
    
  } catch (err) {
    console.error("Error accediendo a la cámara:", err);
    statusEl.innerHTML = '<i class="fas fa-exclamation-triangle text-danger me-2"></i> Error: Sin permisos de cámara.';
  }
}

async function iniciarEscaneoGuiado() {
  if (!isCameraActive) {
    Swal.fire('Error', 'Primero inicia la cámara', 'error');
    return;
  }

  const btn = document.getElementById('btn-capture');
  btn.disabled = true;

  const pasos = [
    { texto: 'Mire de frente', frames: 3 },
    { texto: 'Mire a la izquierda', frames: 3 },
    { texto: 'Mire a la derecha', frames: 3 },
    { texto: 'Mire ligeramente arriba o abajo', frames: 3 }
  ];

  const overlay = document.getElementById('scan-guided-overlay');
  const progressText = document.getElementById('scan-progress-text');
  if (overlay) overlay.classList.remove('d-none');

  let totalFrames = pasos.reduce((acc, p) => acc + p.frames, 0);
  let framesCapturados = 0;

  try {
    for (let i = 0; i < pasos.length; i++) {
      const paso = pasos[i];
      if (progressText) progressText.innerText = `0% • ${i+1}/4 — ${paso.texto}`;
      
      // Dar tiempo para acomodarse
      await new Promise(r => setTimeout(r, 1500));

      for (let f = 0; f < paso.frames; f++) {
        const detection = await faceapi.detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions())
                                       .withFaceLandmarks()
                                       .withFaceDescriptor();
        if (detection) {
          faceDescriptors.push(Array.from(detection.descriptor));
          framesCapturados++;
          const porcentaje = Math.round((framesCapturados / totalFrames) * 100);
          if (progressText) progressText.innerText = `${porcentaje}% • ${i+1}/4 — ${paso.texto}`;
          
          // Efecto visual flash
          canvasEl.style.backgroundColor = 'rgba(255,255,255,0.3)';
          setTimeout(() => { canvasEl.style.backgroundColor = 'transparent'; }, 100);
        }
        await new Promise(r => setTimeout(r, 400));
      }
    }

    if (scanFeedback) scanFeedback.classList.remove('d-none');
    if (scanText) scanText.innerText = `${faceDescriptors.length} capturas registradas - ¡Excelente!`;
    
    // DESACTIVAR BOTÓN Y CÁMARA
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-check-double me-2"></i> Escaneo Completado';
    btn.style.backgroundColor = '#198754'; // Verde success
    
    // Apagar cámara
    if (videoEl && videoEl.srcObject) {
      videoEl.srcObject.getTracks().forEach(t => t.stop());
    }
    isCameraActive = false;
    
    const ctx = canvasEl.getContext('2d');
    if(ctx) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      
    setTimeout(() => { if (overlay) overlay.classList.add('d-none'); }, 3000);
  } catch (error) {
    console.error("Error en escaneo", error);
    btn.disabled = false;
  }
}

// =============================================
// LÓGICA DE GUARDADO (FORMULARIO)
// =============================================

async function procesarInscripcion(e) {
  e.preventDefault();

  // Manual Validation with SweetAlert instead of HTML5 required
  const reqFields = ['documento', 'nombre', 'apellidos', 'membresia_tipo', 'monto_pago'];
  let missing = false;
  for (let f of reqFields) {
    const el = document.getElementById(f);
    if (!el || !el.value.trim()) {
      missing = true;
      if (el) el.classList.add('is-invalid'); // Add bootstrap red border
    } else {
      if (el) el.classList.remove('is-invalid');
    }
  }

  if (missing) {
    Swal.fire({
      icon: 'warning',
      title: 'Faltan Datos',
      text: 'Por favor completa todos los campos requeridos en el formulario (DNI, Nombres, Apellidos, Tipo de Membresía, y Pago).',
      confirmButtonColor: '#3b5998'
    });
    return;
  }

  if (faceDescriptors.length === 0) {
    Swal.fire({
      icon: 'error',
      title: 'Escaneo Requerido',
      text: 'Debes completar el escaneo guiado de rostros antes de registrar a la alumna.',
      confirmButtonColor: '#3b5998'
    });
    return;
  }

  const datosRegistro = {
    documento: document.getElementById('documento').value,
    nombre: document.getElementById('nombre').value + ' ' + (document.getElementById('apellidos')?.value || ''),
    telefono: document.getElementById('telefono').value || '',
    correo: document.getElementById('correo').value || '',
    direccion: document.getElementById('direccion').value || '',
    membresia_tipo: document.getElementById('membresia_tipo').value,
    monto_pago: document.getElementById('monto_pago').value,
    patrones_faciales: faceDescriptors // Array de arrays
  };

  try {
    const res = await fetch('/api/inscripcion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datosRegistro)
    });
    const result = await res.json();
    
    if (result.success) {
      Swal.fire({
        icon: 'success',
        title: '¡Inscripción Exitosa!',
        text: 'La alumna y sus patrones faciales han sido guardados.',
        confirmButtonColor: '#3b5998'
      }).then(() => {
        window.location.href = 'clientes.html?openFacial=' + result.cliente_id;
      });
    } else {
      Swal.fire('Error', result.error || 'No se pudo completar la inscripción', 'error');
    }
  } catch (error) {
    console.error(error);
    Swal.fire('Error', 'Error de conexión con el servidor.', 'error');
  }
}
