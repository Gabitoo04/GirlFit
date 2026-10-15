// =============================================
// GIRL FIT - Escaneo facial guiado (compartido por Inscripción y Clientes)
// =============================================
// El navegador solo captura cuadros; el servidor detecta el rostro, estima la pose
// y calcula el descriptor con el motor InsightFace (/api/facial/analizar).
const EscaneoFacial = (() => {
  const PASOS = [
    { id: 'FRENTE', texto: 'Mire fijamente al frente' },
    { id: 'IZQUIERDA', texto: 'Gire un poco la cabeza a su izquierda' },
    { id: 'DERECHA', texto: 'Gire un poco la cabeza a su derecha' },
    { id: 'ARRIBA', texto: 'Levante un poco la cabeza' },
    { id: 'ABAJO', texto: 'Baje un poco la cabeza' }
  ];
  // Si la pose no se reconoce (gorra, lentes, mala luz), se guarda igual el rostro tras este tiempo
  const TIEMPO_MAX_PASO = 5000;
  const lienzo = document.createElement('canvas');

  const esperar = (ms) => new Promise(r => setTimeout(r, ms));

  async function verificarMotor() {
    const res = await fetch('/api/facial/estado');
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.listo) throw new Error(data.error || 'El motor facial del servidor no está disponible.');
    return data;
  }

  // Captura el cuadro actual del video como JPEG (sin espejo: el servidor trabaja con la imagen real)
  function capturar(videoEl, anchoMax = 640) {
    const escala = Math.min(1, anchoMax / videoEl.videoWidth);
    lienzo.width = Math.round(videoEl.videoWidth * escala);
    lienzo.height = Math.round(videoEl.videoHeight * escala);
    lienzo.getContext('2d').drawImage(videoEl, 0, 0, lienzo.width, lienzo.height);
    return new Promise(resolve => lienzo.toBlob(resolve, 'image/jpeg', 0.85));
  }

  async function analizar(videoEl) {
    const jpeg = await capturar(videoEl);
    const res = await fetch('/api/facial/analizar', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: jpeg });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error del servidor al analizar el rostro');
    return data;
  }

  function dibujar(canvasEl, r) {
    if (!r.ancho) return;
    canvasEl.width = r.ancho; canvasEl.height = r.alto;
    canvasEl.style.objectFit = 'cover'; // igual que el video, para que el recuadro coincida
    const ctx = canvasEl.getContext('2d');
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (!r.box) return;
    ctx.strokeStyle = r.calidad && r.calidad.ok ? 'rgba(241, 146, 185, 0.95)' : 'rgba(255, 193, 7, 0.95)';
    ctx.lineWidth = 4;
    ctx.strokeRect(r.box[0], r.box[1], r.box[2] - r.box[0], r.box[3] - r.box[1]);
  }

  // ---------- Guía visual (debajo del video, nunca encima de la cara) ----------
  // Una "mira": la bolita sigue la cabeza (giro e inclinación que calcula el servidor) y el aro marca a dónde
  // llevarla en cada paso. Debajo, la instrucción, el porcentaje y los 5 pasos con su ✓.
  // Vista en espejo: si la persona gira hacia SU izquierda, la bolita va a la izquierda de la pantalla.
  const OBJETIVO = { FRENTE: [0, 0], IZQUIERDA: [-0.6, 0], DERECHA: [0.6, 0], ARRIBA: [0, -0.52], ABAJO: [0, 0.52] };
  const NOMBRE_PASO = { FRENTE: 'Frente', IZQUIERDA: 'Izquierda', DERECHA: 'Derecha', ARRIBA: 'Arriba', ABAJO: 'Abajo' };
  const limitar = (v) => Math.max(-1, Math.min(1, v));
  const pos = ([x, y]) => `left:${50 + x * 42}%; top:${50 + y * 42}%;`;

  function crearGuia(contenedor) {
    contenedor.innerHTML = `
      <div class="gf-guia">
        <div class="gf-guia-mira" aria-hidden="true">
          <span class="gf-guia-eje h"></span><span class="gf-guia-eje v"></span>
          <span class="gf-guia-objetivo"></span><span class="gf-guia-bolita"></span>
        </div>
        <div class="gf-guia-info">
          <div class="gf-guia-instruccion" aria-live="polite">Pulsa "Iniciar" para escanear</div>
          <div class="progress gf-guia-barra"><div class="progress-bar"></div></div>
          <div class="gf-guia-pasos">${PASOS.map(p => `<span data-paso="${p.id}">${NOMBRE_PASO[p.id]}</span>`).join('')}</div>
        </div>
      </div>`;
    const $ = (s) => contenedor.querySelector(s);
    const objetivo = $('.gf-guia-objetivo'), bolita = $('.gf-guia-bolita');
    const guia = {
      // Paso actual: mueve el aro y marca los pasos completados
      paso(indice, pct, texto) {
        const actual = PASOS[Math.min(indice, PASOS.length - 1)];
        objetivo.style.cssText = pos(OBJETIVO[actual.id]);
        objetivo.classList.toggle('d-none', indice >= PASOS.length);
        contenedor.querySelectorAll('[data-paso]').forEach((el, i) => {
          el.classList.toggle('hecho', i < indice);
          el.classList.toggle('actual', i === indice);
        });
        guia.texto(texto, pct);
      },
      texto(texto, pct) {
        if (texto !== undefined) $('.gf-guia-instruccion').textContent = texto;
        if (pct !== undefined) $('.gf-guia-barra .progress-bar').style.width = `${Math.round(pct)}%`;
      },
      // Resultado del análisis: dónde está la cabeza y si ya está en la pose pedida
      mover(r, enPose) {
        if (!r || r.yaw === undefined || r.pitch === undefined) { bolita.classList.add('d-none'); return; }
        bolita.classList.remove('d-none');
        bolita.style.cssText = pos([limitar(-r.yaw / 0.3), limitar((r.pitch - 0.55) / 0.25)]);
        bolita.classList.toggle('ok', !!enPose);
      },
      reiniciar() { guia.paso(0, 0, 'Pulsa "Iniciar" para escanear'); bolita.classList.add('d-none'); }
    };
    guia.reiniciar();
    return guia;
  }

  // Devuelve los descriptores (uno por pose) o null si se canceló.
  // control = { cancelado: false } -> poner cancelado = true para detenerlo.
  // guia (opcional): la de crearGuia(), que muestra la mira y los pasos debajo del video.
  async function escaneoGuiado({ videoEl, canvasEl, onProgreso = () => {}, control, guia = null }) {
    const avisar = onProgreso;
    onProgreso = (pct, texto) => { avisar(pct, texto); if (guia) guia.paso(Math.round(pct / 100 * PASOS.length), pct, texto); };
    const descriptores = [];
    let paso = 0, validos = 0, inicioPaso = Date.now(), erroresSeguidos = 0;
    onProgreso(0, PASOS[0].texto);

    while (!control.cancelado && paso < PASOS.length) {
      let r;
      try {
        r = await analizar(videoEl);
        erroresSeguidos = 0;
      } catch (e) {
        if (++erroresSeguidos >= 3) throw e;
        await esperar(300);
        continue;
      }
      if (control.cancelado) break;
      dibujar(canvasEl, r);

      const objetivo = PASOS[paso];
      if (guia) guia.mover(r, r.calidad && r.calidad.ok && r.pose === objetivo.id);
      if (!r.calidad || !r.calidad.ok) {
        validos = 0;
        onProgreso(paso / PASOS.length * 100, r.calidad ? r.calidad.motivo : 'No se detecta rostro.');
      } else {
        const poseOk = r.pose === objetivo.id;
        const tiempoAgotado = Date.now() - inicioPaso > TIEMPO_MAX_PASO;
        validos = poseOk ? validos + 1 : 0;
        if (validos >= 2 || tiempoAgotado) {
          descriptores.push(r.descriptor);
          paso++; validos = 0; inicioPaso = Date.now();
          onProgreso(paso / PASOS.length * 100, paso < PASOS.length ? PASOS[paso].texto : '¡Listo!');
        } else {
          onProgreso(paso / PASOS.length * 100, poseOk ? '¡Bien! Mantén la pose...' : objetivo.texto);
        }
      }
      await esperar(80);
    }
    if (canvasEl) canvasEl.getContext('2d').clearRect(0, 0, canvasEl.width, canvasEl.height);
    return control.cancelado ? null : descriptores;
  }

  async function abrirCamara(videoEl) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw Object.assign(new Error('Este navegador o dirección no permite usar la cámara (se requiere localhost o https).'), { name: 'SinSoporte' });
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
    videoEl.srcObject = stream;
    if (!videoEl.videoWidth) {
      await Promise.race([
        new Promise(resolve => videoEl.addEventListener('loadedmetadata', resolve, { once: true })),
        esperar(8000).then(() => { throw Object.assign(new Error('La cámara no envía imagen.'), { name: 'SinImagen' }); })
      ]);
    }
    return stream;
  }

  function mensajeErrorCamara(e) {
    const mensajes = {
      NotAllowedError: 'El navegador bloqueó la cámara. Haz clic en el candado de la barra de direcciones y permite la cámara.',
      NotFoundError: 'No se encontró ninguna cámara. Si usas DroidCam, abre DroidCam Client y conecta el celular antes de abrir esta página.',
      NotReadableError: 'La cámara está ocupada por otra aplicación o pestaña (Zoom, Meet, otra pestaña, la vista previa de DroidCam). Ciérrala e inténtalo de nuevo.',
      SinImagen: 'La cámara no envía imagen. Si usas DroidCam, verifica que el celular esté conectado y mostrando video.'
    };
    return mensajes[e.name] || `${e.name}: ${e.message}`;
  }

  return { verificarMotor, escaneoGuiado, crearGuia, abrirCamara, mensajeErrorCamara, capturar };
})();
