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

  // ---------- Máscara del escaneo (en vez del recuadro) ----------
  // Oscurece alrededor de la cara, dibuja un óvalo con una línea de escaneo que la recorre y une los puntos
  // de la cara (ojos, nariz y comisuras) como una malla. Rosado mientras escanea, verde en la pose correcta,
  // ámbar si hay un problema (lejos, poca luz). Se anima entre un análisis y otro.
  const COLOR = { escaneando: [241, 146, 185], ok: [46, 204, 113], aviso: [255, 193, 7] };
  // Líneas de la malla entre los 5 puntos: 0 ojo izq., 1 ojo der., 2 nariz, 3 boca izq., 4 boca der.
  const MALLA = [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [3, 4], [0, 3], [1, 4]];
  const animaciones = new WeakMap(); // canvas -> { r, enPose, id }

  function pintarMascara(canvasEl) {
    const a = animaciones.get(canvasEl);
    if (!a) return;
    const { r, enPose } = a;
    const ctx = canvasEl.getContext('2d');
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (r && r.box) {
      const [x1, y1, x2, y2] = r.box;
      const w = x2 - x1, h = y2 - y1;
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 - h * 0.08; // incluye la frente
      const rx = w * 0.66, ry = h * 0.8;
      const [cr, cg, cb] = !r.calidad || !r.calidad.ok ? COLOR.aviso : enPose ? COLOR.ok : COLOR.escaneando;
      const color = (al) => `rgba(${cr}, ${cg}, ${cb}, ${al})`;
      const grosor = Math.max(1.5, w * 0.018), punto = Math.max(2, w * 0.03); // proporcionales a la cara
      // Oscurece el resto: la cara queda enfocada
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // Óvalo con brillo
      ctx.save();
      ctx.shadowColor = color(0.9); ctx.shadowBlur = 18;
      ctx.strokeStyle = color(0.95); ctx.lineWidth = grosor * 1.6;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      // Línea de escaneo que sube y baja dentro del óvalo
      const t = (performance.now() % 2000) / 2000;
      const fase = t < 0.5 ? t * 2 : 2 - t * 2;
      const ly = cy - ry + fase * ry * 2;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
      const grad = ctx.createLinearGradient(0, ly - 30, 0, ly + 4);
      grad.addColorStop(0, color(0)); grad.addColorStop(1, color(0.35));
      ctx.fillStyle = grad; ctx.fillRect(cx - rx, ly - 30, rx * 2, 34);
      ctx.strokeStyle = color(0.9); ctx.lineWidth = grosor;
      ctx.beginPath(); ctx.moveTo(cx - rx, ly); ctx.lineTo(cx + rx, ly); ctx.stroke();
      ctx.restore();
      // Malla de la cara
      if (Array.isArray(r.kps) && r.kps.length === 5) {
        ctx.save();
        ctx.strokeStyle = color(0.55); ctx.lineWidth = grosor * 0.8;
        for (const [i, j] of MALLA) { ctx.beginPath(); ctx.moveTo(...r.kps[i]); ctx.lineTo(...r.kps[j]); ctx.stroke(); }
        ctx.shadowColor = color(1); ctx.shadowBlur = 10; ctx.fillStyle = '#fff';
        for (const [px, py] of r.kps) { ctx.beginPath(); ctx.arc(px, py, punto, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }
    a.id = requestAnimationFrame(() => pintarMascara(canvasEl));
  }

  function dibujar(canvasEl, r, enPose = false) {
    if (!canvasEl || !r.ancho) return;
    if (canvasEl.width !== r.ancho || canvasEl.height !== r.alto) { canvasEl.width = r.ancho; canvasEl.height = r.alto; }
    canvasEl.style.objectFit = 'cover'; // igual que el video, para que la máscara coincida
    const a = animaciones.get(canvasEl);
    if (a) { a.r = r; a.enPose = enPose; return; }
    animaciones.set(canvasEl, { r, enPose });
    pintarMascara(canvasEl);
  }

  function limpiar(canvasEl) {
    if (!canvasEl) return;
    const a = animaciones.get(canvasEl);
    if (a) cancelAnimationFrame(a.id);
    animaciones.delete(canvasEl);
    canvasEl.getContext('2d').clearRect(0, 0, canvasEl.width, canvasEl.height);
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
        if (++erroresSeguidos >= 3) { limpiar(canvasEl); throw e; }
        await esperar(300);
        continue;
      }
      if (control.cancelado) break;
      const objetivo = PASOS[paso];
      const enPose = !!(r.calidad && r.calidad.ok && r.pose === objetivo.id);
      dibujar(canvasEl, r, enPose);
      if (guia) guia.mover(r, enPose);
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
    limpiar(canvasEl);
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

  return { verificarMotor, escaneoGuiado, crearGuia, dibujar, limpiar, abrirCamara, mensajeErrorCamara, capturar };
})();
