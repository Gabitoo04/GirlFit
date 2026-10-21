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
  // ---------- Malla facial (red de triángulos que cubre toda la cara) ----------
  // Plantilla de una cara en el espacio estándar de 112×112 (el mismo que usa el reconocimiento, ArcFace).
  // En cada análisis se ajusta a la cara real con los 5 puntos que detecta el servidor (ojos, nariz y comisuras),
  // así la red sigue la posición, el tamaño, el giro y la inclinación. Es solo visual.
  const REF5 = [[38.29, 51.70], [73.53, 51.50], [56.03, 71.74], [41.55, 92.37], [70.73, 92.20]];
  const PLANTILLA = (() => {
    const pts = [];
    const anillo = (n, rx, ry, cx = 56, cy = 60, desde = 0) => { for (let i = 0; i < n; i++) { const t = desde + (i / n) * Math.PI * 2; pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); } };
    anillo(22, 38, 52);                 // contorno (frente, sienes, mejillas y mandíbula)
    anillo(16, 29, 41, 56, 60, 0.2);    // anillo intermedio
    anillo(10, 17, 25, 56, 64, 0.35);   // anillo interior
    pts.push(
      [28, 42], [38, 38.5], [48, 41], [64, 41], [74, 38.5], [84, 42],                  // cejas
      [30, 51.5], [38.3, 47.5], [46.5, 51.5], [38.3, 55], [65.5, 51.5], [73.5, 47.5], [81.5, 51.5], [73.5, 55], // ojos
      [56, 50], [56, 61], [50, 73], [56, 76], [62, 73],                                // nariz
      [41.5, 92.4], [49, 88.5], [56, 89.5], [63, 88.5], [70.7, 92.2], [56, 97],        // boca
      [56, 107], [45, 104], [67, 104], [56, 26], [44, 28], [68, 28]                    // mentón y frente
    );
    // Sin puntos casi repetidos
    const unicos = [];
    for (const q of pts) if (!unicos.some(u => Math.hypot(u[0] - q[0], u[1] - q[1]) < 4.5)) unicos.push(q);
    return unicos;
  })();
  // Triángulos de la plantilla (Delaunay, Bowyer-Watson): se calculan una sola vez
  const ARISTAS = (() => {
    const P = PLANTILLA.concat([[-1000, -1000], [1200, -1000], [56, 1500]]);
    const n = PLANTILLA.length;
    let tris = [[n, n + 1, n + 2]];
    const circulo = ([a, b, c]) => {
      const [ax, ay] = P[a], [bx, by] = P[b], [cx, cy] = P[c];
      const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
      const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
      return [ux, uy, (ax - ux) ** 2 + (ay - uy) ** 2];
    };
    for (let i = 0; i < n; i++) {
      const [px, py] = P[i];
      const malos = tris.filter(t => { const [ux, uy, r2] = circulo(t); return (px - ux) ** 2 + (py - uy) ** 2 < r2; });
      const borde = [];
      for (const t of malos) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
        const k = borde.findIndex(([x, y]) => (x === b && y === a) || (x === a && y === b));
        if (k >= 0) borde.splice(k, 1); else borde.push([a, b]);
      }
      tris = tris.filter(t => !malos.includes(t)).concat(borde.map(([a, b]) => [a, b, i]));
    }
    const aristas = new Set();
    for (const t of tris) {
      if (t.some(v => v >= n)) continue;
      for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) aristas.add(a < b ? `${a}-${b}` : `${b}-${a}`);
    }
    // Sin aristas muy largas (bordes exteriores del contorno)
    return [...aristas].map(k => k.split('-').map(Number)).filter(([a, b]) => Math.hypot(PLANTILLA[a][0] - PLANTILLA[b][0], PLANTILLA[a][1] - PLANTILLA[b][1]) < 30);
  })();

  // Transformación afín (mínimos cuadrados) de la plantilla a los 5 puntos detectados
  function ajustarMalla(kps) {
    const resolver = (k) => {
      // Ecuaciones normales: [x y 1] · [a b c]^T = destino[k]
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
      REF5.forEach(([x, y], i) => {
        const fila = [x, y, 1];
        for (let f = 0; f < 3; f++) { v[f] += fila[f] * kps[i][k]; for (let c = 0; c < 3; c++) M[f][c] += fila[f] * fila[c]; }
      });
      const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      const D = det(M);
      return [0, 1, 2].map(c => det(M.map((fila, f) => fila.map((x, j) => (j === c ? v[f] : x)))) / D);
    };
    const [a, b, c] = resolver(0), [d, e, f] = resolver(1);
    return PLANTILLA.map(([x, y]) => [a * x + b * y + c, d * x + e * y + f]);
  }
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
      let cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 - h * 0.08; // incluye la frente
      let rx = w * 0.66, ry = h * 0.8;
      // Con los 5 puntos, el óvalo envuelve justo la malla facial (sigue el giro de la cabeza)
      const malla = Array.isArray(r.kps) && r.kps.length === 5 ? ajustarMalla(r.kps) : null;
      if (malla) {
        const contorno = malla.slice(0, 22);
        const xs = contorno.map(q => q[0]), ys = contorno.map(q => q[1]);
        cx = (Math.min(...xs) + Math.max(...xs)) / 2; cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        rx = (Math.max(...xs) - Math.min(...xs)) / 2 * 1.12; ry = (Math.max(...ys) - Math.min(...ys)) / 2 * 1.1;
      }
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
      // Malla facial: red de triángulos sobre toda la cara; la onda del escaneo la va encendiendo
      if (malla) {
        const puntos = malla;
        const brillo = ([, py]) => Math.max(0, 1 - Math.abs(py - ly) / (ry * 0.35)); // cerca de la línea de escaneo
        ctx.save();
        ctx.lineWidth = Math.max(0.8, grosor * 0.55);
        for (const [i, j] of ARISTAS) {
          const g = (brillo(puntos[i]) + brillo(puntos[j])) / 2;
          ctx.strokeStyle = color(0.22 + g * 0.6);
          ctx.beginPath(); ctx.moveTo(...puntos[i]); ctx.lineTo(...puntos[j]); ctx.stroke();
        }
        ctx.shadowColor = color(1);
        for (const q of puntos) {
          const g = brillo(q);
          ctx.shadowBlur = 4 + g * 12;
          ctx.fillStyle = g > 0.4 ? '#fff' : color(0.85);
          ctx.beginPath(); ctx.arc(q[0], q[1], punto * (0.45 + g * 0.55), 0, Math.PI * 2); ctx.fill();
        }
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
    let stream;
    const guardada = camaraGuardada();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: restricciones(guardada) });
    } catch (e) {
      if (!guardada) throw e;
      guardarCamara(null); // la cámara elegida ya no está (DroidCam cerrado, celular desconectado): la predeterminada
      stream = await navigator.mediaDevices.getUserMedia({ video: restricciones(null) });
    }
    videoEl.srcObject = stream;
    montarSelectorCamara(videoEl, stream);
    if (!videoEl.videoWidth) {
      await Promise.race([
        new Promise(resolve => videoEl.addEventListener('loadedmetadata', resolve, { once: true })),
        esperar(8000).then(() => { throw Object.assign(new Error('La cámara no envía imagen.'), { name: 'SinImagen' }); })
      ]);
    }
    return stream;
  }

  // ---------- Elegir cámara ----------
  // Cada navegador (y el ícono GIRL FIT, que usa su propio perfil de Edge) toma por defecto la primera cámara,
  // que puede ser DroidCam sin conectar. Se elige en una lista sobre el video y queda recordada en este equipo.
  const CLAVE_CAMARA = 'gf_camara';
  const camaraGuardada = () => { try { return localStorage.getItem(CLAVE_CAMARA); } catch (e) { return null; } };
  const guardarCamara = (id) => { try { id ? localStorage.setItem(CLAVE_CAMARA, id) : localStorage.removeItem(CLAVE_CAMARA); } catch (e) { /* sin almacenamiento */ } };
  const restricciones = (id) => Object.assign({ width: { ideal: 1280 }, height: { ideal: 720 } }, id ? { deviceId: { exact: id } } : { facingMode: 'user' });

  async function montarSelectorCamara(videoEl, stream) {
    let camaras = [];
    try { camaras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch (e) { return; }
    const caja = videoEl.parentElement;
    let sel = caja.parentElement.querySelector(':scope > .gf-camara select');
    if (camaras.length < 2) { if (sel) sel.closest('.gf-camara').remove(); return; }
    if (!sel) {
      const fila = document.createElement('div');
      fila.className = 'gf-camara';
      fila.innerHTML = '<label><i class="fas fa-camera"></i> Cámara</label><select class="form-select form-select-sm" aria-label="Elegir cámara"></select>';
      caja.parentElement.insertBefore(fila, caja);
      sel = fila.querySelector('select');
    }
    const actual = (stream.getVideoTracks()[0] || { getSettings: () => ({}) }).getSettings().deviceId;
    sel.innerHTML = camaras.map((c, i) => `<option value="${escaparHTML(c.deviceId)}"${c.deviceId === actual ? ' selected' : ''}>${escaparHTML(c.label || 'Cámara ' + (i + 1))}</option>`).join('');
    // El stream es el mismo objeto: se cambia su pista, así quien lo guardó lo sigue pudiendo apagar
    sel.onchange = async () => {
      const id = sel.value;
      sel.disabled = true;
      try {
        const nuevo = await navigator.mediaDevices.getUserMedia({ video: restricciones(id) });
        const actualStream = videoEl.srcObject;
        if (!actualStream) { nuevo.getTracks().forEach(t => t.stop()); return; } // se apagó mientras tanto
        actualStream.getVideoTracks().forEach(t => { t.stop(); actualStream.removeTrack(t); });
        nuevo.getVideoTracks().forEach(t => actualStream.addTrack(t));
        videoEl.srcObject = null; videoEl.srcObject = actualStream;
        guardarCamara(id);
      } catch (e) {
        showToast(mensajeErrorCamara(e), 'error');
        const anterior = videoEl.srcObject && videoEl.srcObject.getVideoTracks()[0];
        if (anterior) sel.value = anterior.getSettings().deviceId;
      } finally { sel.disabled = false; }
    };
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

// Para el panel React (frontend/panel-react/src/nucleo/escaneoFacial.js), que la carga como script aparte
window.EscaneoFacial = EscaneoFacial;
