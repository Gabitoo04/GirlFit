// =============================================
// GIRL FIT - Página web: membresías, inscripción, renovación y tienda con pago en línea
// =============================================
// Datos reales del sistema (/api/publico). El pago usa el mismo formulario seguro del sistema
// (/js/pagoOnline.js: Mercado Pago o simulador según el servidor).
// Nombre del gimnasio (Configuración → Datos del gimnasio): el servidor lo deja en <meta name="gf-marca">
function marcaWeb() { const m = document.querySelector('meta[name="gf-marca"]'); return (m && m.content) || 'GIRL FIT'; }
// Trato según el público del gimnasio (Datos del gimnasio): solo mujeres -> femenino; mixto -> la otra forma
function generoWeb(femenino, mixto) { const m = document.querySelector('meta[name="gf-marca"]'); return m && m.getAttribute('data-publico') === 'mixto' ? mixto : femenino; }

(function () {
  const escaparHTML = window.escaparHTML = window.escaparHTML || function (t) {
    return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };
  const soles = (n) => 'S/ ' + Number(n).toFixed(2);
  const fecha = (s) => s ? s.split('-').reverse().join('/') : '';
  // Fin de una oferta ('AAAA-MM-DD HH:MM'): "20/11" o "20/11, 6:00 p. m." si no termina al final del día
  const finOferta = (s) => {
    const t = String(s || ''); const f = fecha(t.slice(0, 10)); const h = t.slice(11, 16);
    if (!h || h === '23:59') return f;
    const [hh, mm] = h.split(':').map(Number);
    return `${f}, ${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
  };

  async function api(url, cuerpo) {
    const res = await fetch(url, cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : undefined);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'No se pudo completar la operación. Intenta de nuevo.');
    return d;
  }

  // Mismas reglas que el sistema (el servidor vuelve a validar)
  const REGLAS = {
    dni: [/^(?!(\d)\1{7}$)\d{8}$/, 'El DNI debe tener 8 dígitos y ser real.'],
    nombre: [/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]{2,149}$/, 'Escribe tu nombre completo (solo letras).'],
    nombres: [/^(?=.*[aeiouáéíóúü])(?!.*(\p{L})\1\1)[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]{1,74}$/iu, 'Escribe tus nombres como figuran en tu DNI (mínimo 2 letras).'],
    apellidos: [/^(?=.*[aeiouáéíóúü])(?!.*(\p{L})\1\1)[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\- ]{1,74}$/iu, 'Escribe tus apellidos como figuran en tu DNI (mínimo 2 letras).'],
    celular: [/^9\d{8}$/, 'El celular debe tener 9 dígitos y empezar con 9.'],
    correo: [/^(?!\.)(?!.*\.\.)(?!.*\.@)(?!.*@\.)[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/, 'Correo no válido (ejemplo: nombre@gmail.com).']
  };
  function revisar(valores) {
    for (const [campo, valor] of Object.entries(valores)) {
      const [re, msg] = REGLAS[campo];
      if (!re.test(String(valor || '').trim())) return msg;
    }
    return null;
  }
  // "AAAA-MM-DD" de hace n años (límites de la fecha de nacimiento: ni futura ni absurda)
  const haceAnios = (n) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const campo = (id, etiqueta, extra = '') => `<label class="form-label small mb-1 mt-2" for="${id}">${etiqueta}</label><input id="${id}" class="form-control" autocomplete="off" ${extra}>`;
  // Nombres y apellidos en dos campos, lado a lado
  const camposNombre = () => `<div class="row g-2"><div class="col-6">${campo('w_nombres', 'Nombres', 'maxlength="75"')}</div><div class="col-6">${campo('w_apellidos', 'Apellidos', 'maxlength="75"')}</div></div>`;
  // Igual que el servidor: une las tildes escritas aparte (iPhone/Mac) y quita los caracteres invisibles de un texto copiado
  const val = (id) => (document.getElementById(id) || {}).value
    ? document.getElementById(id).value.normalize('NFKC').replace(/\u200B/g, ' ').replace(/[\u200C\u200D\u2060\uFEFF\u00AD]/g, '').trim().replace(/\s+/g, ' ') : '';
  const soloDigitos = (ids) => ids.forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, ''); }); });

  // ====================== VERIFICACIÓN DEL CORREO ======================
  // Envía un código de 6 dígitos y devuelve el token de verificación (se recuerda 50 min por correo)
  const _verificados = {};
  async function verificarCorreo(correo) {
    const c = correo.trim().toLowerCase();
    const guardado = _verificados[c];
    if (guardado && guardado.vence > Date.now()) return guardado.token;
    try { await api('/api/publico/correo/codigo', { correo: c }); }
    catch (e) { if (!/hace un momento/.test(e.message)) { await Swal.fire('No pudimos enviar el código', e.message, 'error'); return null; } }
    const r = await Swal.fire({
      title: 'Verifica tu correo',
      html: `<p class="mb-2">Te enviamos un código de 6 dígitos a<br><b>${escaparHTML(c)}</b></p>
             <p class="small text-muted mb-0">Revisa también la carpeta de spam. Vence en 15 minutos.</p>`,
      input: 'text', inputAttributes: { inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', 'data-solo': 'digitos' }, inputPlaceholder: '000000',
      showCancelButton: true, confirmButtonText: 'Verificar', cancelButtonText: 'Cancelar',
      showDenyButton: true, denyButtonText: 'Reenviar código', returnInputValueOnDeny: false,
      showLoaderOnConfirm: true,
      preDeny: async () => {
        try { await api('/api/publico/correo/codigo', { correo: c }); Swal.showValidationMessage('Te enviamos un código nuevo.'); }
        catch (e) { Swal.showValidationMessage(escaparHTML(e.message)); }
        return false;
      },
      preConfirm: async (codigo) => {
        if (!/^\d{6}$/.test(String(codigo || '').trim())) return Swal.showValidationMessage('El código tiene 6 dígitos.');
        try { return await api('/api/publico/correo/verificar', { correo: c, codigo: codigo.trim() }); }
        catch (e) { Swal.showValidationMessage(escaparHTML(e.message)); return false; }
      }
    });
    if (!r.isConfirmed) return null;
    _verificados[c] = { token: r.value.verificacion, vence: Date.now() + 50 * 60 * 1000 };
    return r.value.verificacion;
  }

  // ====================== PLANES ======================
  let _planes = [];

  async function cargarPlanes() {
    const grid = document.getElementById('planesGrid');
    if (!grid) return;
    if (!grid.dataset.cargado) grid.innerHTML = '<div class="text-center text-muted py-5">Cargando membresías...</div>';
    grid.dataset.cargado = '1';
    try {
      _planes = await api('/api/publico/planes');
      if (!_planes.length) { grid.innerHTML = '<div class="text-center text-muted py-5">Pronto publicaremos nuestras membresías.</div>'; return; }
      // Destacado: el de mejor precio por día entre los de más de un mes
      const largos = _planes.filter(p => p.duracion_dias > 30);
      const mejor = (largos.length ? largos : _planes).reduce((a, b) => (b.precio / b.duracion_dias < a.precio / a.duracion_dias ? b : a));
      // Ahorro de las membresías largas frente a pagar mes a mes la mensual (la de 30 días más completa)
      const mensuales = _planes.filter(p => p.duracion_dias === 30);
      const base = mensuales.length ? mensuales.reduce((a, b) => (b.precio > a.precio ? b : a)) : null;
      const ahorro = (p) => {
        if (!base || p.duracion_dias <= 30) return null;
        const meses = p.duracion_dias / 30;
        // Con sus céntimos (pedido del docente: los montos no se redondean a soles enteros)
        const dif = Number(base.precio) * meses - Number(p.precio);
        return dif >= 0.01 ? { mes: Number(p.precio) / meses, dif } : null;
      };
      // Recomendada: la que marcó el gimnasio en el panel; si no marcó ninguna, la que más socias eligen (la marca el
      // servidor sin dar números); si no hay datos, la de mejor precio
      const recomendada = _planes.find(p => p.recomendada) || _planes.find(p => p.mas_elegida) || mejor;
      // Nombre corto y grande ("Membresía por 3 meses" -> "3 meses"); el nombre completo va debajo
      const corto = (n) => { const t = String(n || '').replace(/^membres[ií]a\s+(por\s+|de\s+)?/i, '').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : n; };
      const perfil = (d, nombre) => (/interdiar/i.test(nombre) ? ['bi-calendar2-week', '3 días por semana, a tu ritmo']
        : d <= 1 ? ['bi-lightning-charge', 'Para probar o venir un día']
          : d <= 15 ? ['bi-calendar-week', 'Para una temporada corta']
            : d <= 31 ? ['bi-calendar-heart', 'Para empezar a entrenar']
              : d <= 70 ? ['bi-arrow-repeat', 'Dos meses para crear el hábito']
                : d <= 120 ? ['bi-graph-up-arrow', 'Constancia y ahorro']
                  : d <= 200 ? ['bi-stars', 'Medio año de resultados'] : ['bi-trophy', 'Todo el año, el mejor precio']);
      grid.innerHTML = _planes.map(p => {
        const esRecomendada = p.id === recomendada.id;
        const esMejor = p.id === mejor.id && !esRecomendada;
        const [icono, frase] = perfil(Number(p.duracion_dias), p.nombre);
        const beneficios = String(p.beneficios || '').split(/\r?\n|;/).map(b => b.trim()).filter(b => b && !/^(aun|aún|no hay|sin) /i.test(b));
        const periodo = p.duracion_dias === 30 ? '/ mes' : `/ ${p.duracion_dias} días`;
        const porDia = Number(p.duracion_dias) > 1 ? `${soles(Number(p.precio) / Number(p.duracion_dias))} al día` : '';
        const cinta = esRecomendada ? `<span class="plan-cinta"><i class="bi bi-star-fill"></i> RECOMENDADA${p.recomendada ? '' : ` · ${p.mas_elegida ? 'La más elegida' : 'Mejor precio'}`}</span>` : '';
        const insignia = p.precio_normal ? '<span class="plan-badge">EN OFERTA</span>' : (esMejor ? '<span class="plan-badge">MEJOR PRECIO</span>' : '');
        return `
          <div class="col-md-6 col-lg-4 d-flex justify-content-center">
            <div class="plan-card ${esRecomendada ? 'plan-recomendada' : ''}" data-nombre="${escaparHTML(p.nombre)}">
              ${cinta}${insignia}
              <div class="plan-icono"><i class="bi ${icono}"></i></div>
              <div class="plan-name">${escaparHTML(corto(p.nombre))}</div>
              <div class="plan-frase">${escaparHTML(frase)}</div>
              <div class="plan-desc">${escaparHTML(p.nombre)} · ${p.duracion_dias} ${Number(p.duracion_dias) === 1 ? 'día' : 'días'} de acceso</div>
              ${p.precio_normal ? `<div class="oferta-tag">OFERTA${p.oferta_hasta ? ' hasta el ' + finOferta(p.oferta_hasta) : ''} · <s>${soles(p.precio_normal)}</s></div>` : ''}
              <div class="plan-price">${soles(p.precio)} <span>${periodo}</span></div>
              ${porDia ? `<div class="plan-dia">${porDia}</div>` : ''}
              ${ahorro(p) ? `<div class="plan-ahorro"><i class="bi bi-piggy-bank"></i> Ahorras ${soles(ahorro(p).dif)} · ${soles(ahorro(p).mes)} al mes</div>` : ''}
              <ul class="plan-features">
                ${(beneficios.length ? beneficios : ['Zona de pesas y cardio', 'Acceso con reconocimiento facial']).map(b => `<li><i class="bi bi-check-circle-fill"></i>${escaparHTML(b)}</li>`).join('')}
              </ul>
              <button class="btn-plan ${esRecomendada ? 'btn-plan-claro' : 'btn-plan-outline'} w-100" data-web="inscribir" data-id="${Number(p.id)}">${esRecomendada ? 'Quiero esta membresía' : 'Inscribirme'}</button>
              <button class="btn btn-link w-100 mt-2 text-decoration-none plan-renovar" data-web="renovar" data-id="${Number(p.id)}">${generoWeb('Ya soy socia, renovar', 'Ya soy socio, renovar')}</button>
            </div>
          </div>`;
      }).join('');
      // Con Mi cuenta abierta ya sabemos quién es: un solo botón por membresía, sin formulario de datos
      sesionMiCuenta().then((s) => {
        if (!s) return;
        grid.querySelectorAll('[data-web="inscribir"]').forEach(b => { b.textContent = 'Elegir esta membresía'; });
        grid.querySelectorAll('.plan-renovar').forEach(b => b.classList.add('d-none'));
      });
    } catch (e) {
      grid.innerHTML = `<div class="text-center text-danger py-5">${escaparHTML(e.message)}</div>`;
    }
  }

  // ---------- Términos y privacidad en una ventana (sin salir del formulario ni descargar nada) ----------
  // Se abre encima de la inscripción. El visto solo se marca con "Acepto", que se habilita al llegar al final.
  // Devuelve true si aceptó. Los textos son los mismos de las páginas legales y de los PDF (/api/publico/legal).
  function mostrarTerminos() {
    return new Promise((resolver) => {
      const capa = document.createElement('div');
      capa.setAttribute('role', 'dialog');
      capa.setAttribute('aria-modal', 'true');
      capa.setAttribute('aria-label', 'Términos y condiciones');
      capa.style.cssText = 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px';
      capa.innerHTML = `
        <div style="background:#fff;border-radius:16px;max-width:640px;width:100%;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,.25)">
          <div style="padding:16px 20px;border-bottom:1px solid #eee"><b style="font-size:1.1rem">Términos y condiciones y política de privacidad</b></div>
          <div data-texto tabindex="0" style="padding:16px 20px;overflow-y:auto;font-size:.9rem;line-height:1.5;text-align:left">Cargando...</div>
          <div style="padding:12px 20px;border-top:1px solid #eee;display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap">
            <small data-aviso class="text-muted me-auto">Lee hasta el final para poder aceptar.</small>
            <button type="button" class="btn btn-outline-secondary" data-cerrar>Cerrar</button>
            <button type="button" class="btn text-white" style="background:var(--pink,#AD5577)" data-acepto disabled>Acepto</button>
          </div>
        </div>`;
      const texto = capa.querySelector('[data-texto]');
      const acepto = capa.querySelector('[data-acepto]');
      const aviso = capa.querySelector('[data-aviso]');
      const alFinal = () => texto.scrollTop + texto.clientHeight >= texto.scrollHeight - 8;
      const revisarLectura = () => { if (alFinal()) { acepto.disabled = false; aviso.textContent = ''; } };
      // Escape cierra solo esta ventana (no el formulario de inscripción que está debajo)
      const teclas = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); cerrar(false); } };
      const cerrar = (acepto) => { window.removeEventListener('keydown', teclas, true); capa.remove(); resolver(acepto); };
      const seccion = (titulo, partes) => `<h5 style="margin-top:8px">${escaparHTML(titulo)}</h5>` +
        partes.map(s => `<p><b>${escaparHTML(s.titulo)}</b><br>${s.texto.map(escaparHTML).join('<br>')}</p>`).join('');

      window.addEventListener('keydown', teclas, true);
      capa.querySelector('[data-cerrar]').addEventListener('click', () => cerrar(false));
      acepto.addEventListener('click', () => cerrar(true));
      texto.addEventListener('scroll', revisarLectura);
      document.body.appendChild(capa);
      texto.focus();
      fetch('/api/publico/legal').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => {
        texto.innerHTML = `<p class="text-muted small">Versión ${escaparHTML(d.version)} · actualizada el ${escaparHTML(d.actualizado)}</p>` +
          seccion('Términos y condiciones', d.terminos || []) + seccion('Política de privacidad', d.privacidad || []);
        revisarLectura(); // si el texto entra completo en la ventana, ya puede aceptar
      }).catch(() => { texto.textContent = 'No se pudieron cargar los términos. Intenta de nuevo en unos minutos.'; });
    });
  }

  // "Trae a tu amiga": el enlace que comparte una socia trae ?amiga=CODIGO. Se recuerda en esta pestaña (no es un dato
  // personal: es el código de invitación) para ponerlo solo en la inscripción.
  const codigoAmiga = () => { try { return sessionStorage.getItem('gf_amiga') || ''; } catch (e) { return ''; } };
  (function guardarCodigoAmiga() {
    const c = new URLSearchParams(location.search).get('amiga');
    if (c) try { sessionStorage.setItem('gf_amiga', c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)); } catch (e) { /* sin almacenamiento */ }
  })();
  let esperaAmiga = null;
  function revisarAmiga() {
    clearTimeout(esperaAmiga);
    const aviso = document.getElementById('w_amiga_aviso');
    const c = val('w_amiga');
    if (!aviso) return;
    if (c.length < 4) { aviso.textContent = ''; return; }
    esperaAmiga = setTimeout(async () => {
      try {
        const r = await fetch(`/api/publico/amiga/${encodeURIComponent(c)}`).then(x => x.json().then(d => ({ ok: x.ok, d })));
        aviso.className = `small fw-bold ${r.ok ? 'text-success' : 'text-danger'}`;
        aviso.textContent = r.ok ? `Te invitó ${r.d.nombre}: al pagar empiezas con +${r.d.dias_amiga} días gratis (y ${generoWeb('ella', 'esa persona')} también gana días).` : (r.d.error || 'Ese código no existe.');
      } catch (e) { aviso.textContent = ''; }
    }, 350);
  }
  // Llegó con el enlace de una amiga: un aviso arriba de las membresías
  async function avisoInvitacion() {
    const c = codigoAmiga();
    const zona = document.getElementById('planesGrid') || document.querySelector('.planes-grid');
    if (!c || !zona || document.getElementById('gf-invitacion')) return;
    try {
      const r = await fetch(`/api/publico/amiga/${encodeURIComponent(c)}`);
      if (!r.ok) return;
      const d = await r.json();
      const caja = document.createElement('div');
      caja.id = 'gf-invitacion';
      caja.className = 'gf-invitacion';
      caja.innerHTML = `<i class="bi bi-heart-fill"></i><div><b>${escaparHTML(d.nombre)} te invitó a ${marcaWeb()}</b><br><span>Inscríbete con su código <b>${escaparHTML(d.codigo)}</b> y empieza con <b>+${Number(d.dias_amiga)} días gratis</b>.</span></div>`;
      zona.parentNode.insertBefore(caja, zona);
    } catch (e) { /* sin aviso */ }
  }

  const diaSiguiente = (f) => { const d = new Date(String(f).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }; // fecha AAAA-MM-DD + 1 día

  // ---------- Con Mi cuenta abierta: la web ya sabe quién es ----------
  // Sesión de Mi cuenta (o null). La misma que usa la tienda para comprar sin volver a escribir los datos.
  async function sesionMiCuenta() {
    try { const s = await api('/api/publico/mi-cuenta/sesion'); return s && s.id ? s : null; } catch (e) { return null; }
  }
  // Renovar sin DNI ni celular: elige para quién (si tiene menores a cargo), ve desde cuándo empieza y paga con tarjeta o
  // Yape. El cobro y el registro son los de Mi cuenta (/api/publico/mi-cuenta/renovar).
  async function renovarConSesion(plan, sesion) {
    const cuentas = sesion.cuentas || [];
    let id = sesion.id;
    let preferida = null; // la cuenta que estaba viendo en Mi cuenta al tocar "Renovar"
    try { preferida = Number(sessionStorage.getItem('girlfit_cuenta_renovar')) || null; } catch (e) { /* sin almacenamiento */ }
    if (cuentas.length > 1) {
      const el = await Swal.fire({
        title: '¿Para quién es la membresía?', input: 'radio',
        inputOptions: Object.fromEntries(cuentas.map(c => [String(c.id), escaparHTML(c.nombre)])),
        inputValue: String(cuentas.some(c => c.id === preferida) ? preferida : sesion.id),
        showCancelButton: true, confirmButtonText: 'Continuar', cancelButtonText: 'Cancelar',
        inputValidator: (v) => (!v ? 'Elige una cuenta' : undefined)
      });
      if (!el.isConfirmed) return;
      id = Number(el.value);
    }
    Swal.fire({ title: 'Un momento…', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    let d;
    try { d = await api(`/api/publico/mi-cuenta?cliente=${encodeURIComponent(id)}`); } catch (e) { Swal.fire('No pudimos abrir tu cuenta', escaparHTML(e.message), 'error'); return; }
    const m = d.membresia;
    const sigue = m && m.situacion !== 'Vencida';
    const ok = await Swal.fire({
      icon: 'info', title: escaparHTML(plan.nombre),
      html: `<div class="gf-comprando text-start"><i class="bi bi-person-check"></i><span>Para <b>${escaparHTML(String(d.nombre || '').trim())}</b><small>Con tu sesión de Mi cuenta: no tienes que escribir tus datos.</small></span></div>
        <div class="mt-3">${sigue
          ? `Tu membresía <b>${escaparHTML(m.plan)}</b> sigue vigente hasta el <b>${fecha(m.vence)}</b>.<br>La nueva se suma a continuación y empieza el <b>${fecha(diaSiguiente(m.vence))}</b>, así no pierdes ningún día.`
          : 'Tu nueva membresía empieza hoy.'}</div>
        <div class="mt-3">Total: <b>${soles(plan.precio)}</b></div>`,
      showCancelButton: true, confirmButtonText: `Pagar ${soles(plan.precio)}`, cancelButtonText: 'Cancelar'
    });
    if (!ok.isConfirmed) return;
    const r = await PagoOnline.pagar({
      url: '/api/publico/mi-cuenta/renovar', cuerpo: { cliente_id: id, plan_id: plan.id },
      monto: plan.precio, concepto: `Renovación ${plan.nombre}`, email: d.correo || ''
    });
    if (!r) return;
    if (!r.ok) { if (!r.mostrado) Swal.fire('No se pudo completar', (r.datos && r.datos.error) || 'Intenta nuevamente.', 'error'); return; }
    Swal.fire({ icon: 'success', title: '¡Membresía renovada!', html: `Vigente del <b>${fecha(r.datos.inicio)}</b> al <b>${fecha(r.datos.vence)}</b>.<br>Comprobante: <b>${escaparHTML(r.datos.comprobante || '')}</b><br><small>Si tienes correo registrado, te enviamos el comprobante. Lo ves también en Mi cuenta.</small>` });
  }

  async function inscribir(planId) {
    const plan = _planes.find(p => p.id === planId);
    if (!plan) return;
    const sesion = await sesionMiCuenta();
    if (sesion) return renovarConSesion(plan, sesion); // ya es socia y entró a Mi cuenta: no se vuelve a inscribir
    const f = await Swal.fire({
      title: 'Inscripción',
      html: `<div class="text-start">
          <div class="mb-2"><b>${escaparHTML(plan.nombre)}</b> · ${soles(plan.precio)}</div>
          ${campo('w_dni', 'DNI', 'inputmode="numeric" maxlength="8"')}
          ${camposNombre()}
          ${campo('w_cel', 'Celular', 'inputmode="numeric" maxlength="9" placeholder="9XXXXXXXX"')}
          ${campo('w_correo', 'Correo (te enviamos la confirmación)', 'type="email" maxlength="150"')}
          ${campo('w_nac', 'Fecha de nacimiento', `type="date" min="${haceAnios(110)}" max="${haceAnios(18)}"`)}
          ${campo('w_amiga', generoWeb('¿Te invitó una amiga? Su código (opcional)', '¿Te invitó alguien? Su código (opcional)'), `maxlength="12" autocomplete="off" style="text-transform:uppercase" value="${escaparHTML(codigoAmiga())}"`)}
          <div class="small fw-bold" id="w_amiga_aviso"></div>
          <div class="form-check mt-3"><input class="form-check-input" type="checkbox" id="w_terminos">
            <label class="form-check-label small" for="w_terminos">Leí y acepto los <a href="#" data-ver-terminos>términos y condiciones</a> y la <a href="#" data-ver-terminos>política de privacidad</a>, y declaro estar apta para hacer ejercicio (te enviamos una copia por correo).</label></div>
          <div class="alert alert-info small mt-3 mb-0"><i class="bi bi-person-bounding-box"></i> En tu primera visita registramos tu rostro en recepción para que entres sin carné (es opcional y necesita tu autorización).</div>
        </div>`,
      showCancelButton: true, confirmButtonText: 'Continuar al pago', cancelButtonText: 'Cancelar', focusConfirm: false,
      didOpen: () => {
        soloDigitos(['w_dni', 'w_cel']);
        const amiga = document.getElementById('w_amiga');
        amiga.addEventListener('input', () => { amiga.value = amiga.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); revisarAmiga(); });
        revisarAmiga();
        // El visto se marca solo aceptando en la ventana de términos (los enlaces también la abren)
        const visto = document.getElementById('w_terminos');
        const abrir = async (e) => {
          e.preventDefault();
          if (await mostrarTerminos()) visto.checked = true;
        };
        visto.addEventListener('click', (e) => { if (visto.checked) abrir(e); }); // desmarcar sí se puede
        document.querySelectorAll('[data-ver-terminos]').forEach(a => a.addEventListener('click', abrir));
      },
      preConfirm: () => {
        const d = { documento: val('w_dni'), nombres: val('w_nombres'), apellidos: val('w_apellidos'), telefono: val('w_cel'), correo: val('w_correo'), fecha_nacimiento: val('w_nac') };
        if (val('w_amiga')) d.codigo_amiga = val('w_amiga');
        d.nombre = `${d.nombres} ${d.apellidos}`.trim();
        const error = revisar({ dni: d.documento, nombres: d.nombres, apellidos: d.apellidos, celular: d.telefono, correo: d.correo });
        if (error) return Swal.showValidationMessage(error);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha_nacimiento)) return Swal.showValidationMessage('Indica tu fecha de nacimiento.');
        const [a, m, dd] = d.fecha_nacimiento.split('-').map(Number), h = new Date();
        const edad = h.getFullYear() - a - ((h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < dd)) ? 1 : 0);
        if (edad < 0) return Swal.showValidationMessage('La fecha de nacimiento no puede ser futura.');
        if (edad < 18) return Swal.showValidationMessage('Las menores de edad se inscriben en la sede, junto a su madre, padre o tutor.');
        if (edad > 110) return Swal.showValidationMessage('Revisa la fecha de nacimiento.');
        if (!document.getElementById('w_terminos').checked) return Swal.showValidationMessage('Debes aceptar los términos y condiciones.');
        return d;
      }
    });
    if (!f.isConfirmed) return;
    const verificacion = await verificarCorreo(f.value.correo);
    if (!verificacion) return;
    // Antes de pedir la tarjeta: nombres y fecha de nacimiento con RENIEC (y que no sea socia). Si algo no cuadra,
    // se le avisa ahora y no escribe su tarjeta en vano.
    const cuerpo = { ...f.value, plan_id: plan.id, acepta_terminos: true, verificacion };
    Swal.fire({ title: 'Revisando tus datos…', html: 'Comprobamos tu nombre con tu DNI.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    let revision;
    try { revision = await api('/api/publico/inscripcion/revisar', cuerpo); } catch (e) { Swal.fire('Revisa tus datos', escaparHTML(e.message), 'warning'); return; }
    // Vino con su pase de invitada: el descuento ya está en el precio
    if (revision.descuento_invitada > 0) {
      const ok = await Swal.fire({ icon: 'success', title: generoWeb('¡Tienes tu descuento de invitada!', '¡Tienes tu descuento de invitado!'), html: `Ahorras <b>${soles(revision.descuento_invitada)}</b>: pagas <b>${soles(revision.precio)}</b> en vez de ${soles(plan.precio)}.`, showCancelButton: true, confirmButtonText: 'Continuar al pago', cancelButtonText: 'Cancelar' });
      if (!ok.isConfirmed) return;
    }
    const r = await PagoOnline.pagar({
      url: '/api/publico/inscripcion', cuerpo,
      monto: revision.precio || plan.precio, concepto: `Inscripción ${plan.nombre}`, email: f.value.correo
    });
    if (!r) return;
    if (!r.ok) { if (!r.mostrado) Swal.fire('No se pudo completar', r.datos.error || 'Intenta nuevamente.', 'error'); return; }
    Swal.fire({
      icon: 'success', title: generoWeb('¡Bienvenida a ', '¡Te damos la bienvenida a ') + marcaWeb() + '!',
      html: `Tu membresía <b>${escaparHTML(plan.nombre)}</b> está activa del <b>${fecha(r.datos.inicio)}</b> al <b>${fecha(r.datos.vence)}</b>.<br>
             Comprobante: <b>${escaparHTML(r.datos.comprobante || '')}</b><br><br>
             <small>Acércate a recepción con tu DNI. Te enviamos la confirmación a tu correo.</small>`
    });
  }

  async function renovar(planId) {
    const plan = _planes.find(p => p.id === planId);
    if (!plan) return;
    const sesion = await sesionMiCuenta();
    if (sesion) return renovarConSesion(plan, sesion);
    const f = await Swal.fire({
      title: 'Renovar membresía',
      html: `<div class="text-start">
          <div class="mb-2"><b>${escaparHTML(plan.nombre)}</b> · ${soles(plan.precio)}</div>
          ${campo('w_dni', 'DNI', 'inputmode="numeric" maxlength="8"')}
          ${campo('w_contacto', 'Celular o correo que registraste en el gimnasio', 'maxlength="150"')}
        </div>`,
      showCancelButton: true, confirmButtonText: 'Buscar mi membresía', cancelButtonText: 'Cancelar', focusConfirm: false,
      showLoaderOnConfirm: true,
      didOpen: () => soloDigitos(['w_dni']),
      preConfirm: async () => {
        const datos = { documento: val('w_dni'), contacto: val('w_contacto') };
        if (!REGLAS.dni[0].test(datos.documento)) return Swal.showValidationMessage(REGLAS.dni[1]);
        if (!datos.contacto) return Swal.showValidationMessage('Escribe tu celular o tu correo.');
        try { return { datos, socia: await api('/api/publico/socia', datos) }; }
        catch (e) { Swal.showValidationMessage(escaparHTML(e.message)); return false; }
      }
    });
    if (!f.isConfirmed) return;
    const { datos, socia } = f.value;
    const ok = await Swal.fire({
      icon: 'info', title: `Hola, ${escaparHTML(socia.nombre)}`,
      html: socia.membresia
        ? `Tu membresía <b>${escaparHTML(socia.membresia.tipo)}</b> sigue vigente hasta el <b>${fecha(socia.membresia.vence)}</b>.<br>La nueva se suma a continuación y empieza el <b>${fecha(diaSiguiente(socia.membresia.vence))}</b>, así no pierdes ningún día.`
        : 'No tienes una membresía vigente: la nueva empieza hoy.',
      showCancelButton: true, confirmButtonText: `Pagar ${soles(plan.precio)}`, cancelButtonText: 'Cancelar'
    });
    if (!ok.isConfirmed) return;
    const r = await PagoOnline.pagar({
      url: '/api/publico/renovacion', cuerpo: { ...datos, plan_id: plan.id },
      monto: plan.precio, concepto: `Renovación ${plan.nombre}`, email: /@/.test(datos.contacto) ? datos.contacto : ''
    });
    if (!r) return;
    if (!r.ok) { if (!r.mostrado) Swal.fire('No se pudo completar', r.datos.error || 'Intenta nuevamente.', 'error'); return; }
    Swal.fire({ icon: 'success', title: '¡Membresía renovada!', html: `Vigente del <b>${fecha(r.datos.inicio)}</b> al <b>${fecha(r.datos.vence)}</b>.<br>Comprobante: <b>${escaparHTML(r.datos.comprobante || '')}</b><br><small>Si tienes correo registrado, te enviamos el comprobante.</small>` });
  }

  // ====================== TIENDA ======================
  const CLAVE_CARRITO = 'girlfit_carrito_web';
  let _productos = [];
  let _combos = []; // combos con descuento vigentes: el carrito los aplica solo
  let carrito = [];
  try { carrito = JSON.parse(localStorage.getItem(CLAVE_CARRITO) || '[]'); } catch (e) { carrito = []; }
  // Clave del pedido por pagar al recibir: la misma mientras el carrito no cambie. Si el internet falla a mitad del envío
  // y la clienta vuelve a intentar, el servidor reconoce la clave y devuelve el mismo pedido (no se duplica).
  // crypto.randomUUID solo existe con https o localhost: sin él se arma una clave igual de única.
  let clavePedido = null;
  const nuevaClave = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
  const guardarCarrito = () => { clavePedido = null; try { localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito)); } catch (e) { /* sin almacenamiento */ } pintarBotonCarrito(); };

  async function cargarTienda() {
    const grid = document.getElementById('productosGrid');
    if (!grid) return;
    if (!grid.dataset.cargado) grid.innerHTML = '<div class="text-center text-muted py-5">Cargando productos...</div>';
    grid.dataset.cargado = '1';
    try {
      [_productos, _combos] = await Promise.all([api('/api/publico/productos'), api('/api/publico/combos').catch(() => [])]);
      pintarCombos(grid);
      // Quitar del carrito lo que ya no está disponible y ajustar cantidades al stock
      carrito = carrito.filter(i => _productos.some(p => p.id === i.id)).map(i => ({ ...i, cantidad: Math.min(i.cantidad, _productos.find(p => p.id === i.id).stock) }));
      guardarCarrito();
      if (!_productos.length) { grid.innerHTML = '<div class="text-center text-muted py-5">Pronto tendremos productos disponibles.</div>'; return; }
      grid.innerHTML = _productos.map(p => `
        <div class="col-6 col-md-4 col-lg-3">
          <div class="producto-card h-100 d-flex flex-column">
            <div class="producto-img position-relative">${p.precio_normal ? '<span class="producto-oferta">OFERTA</span>' : ''}${p.imagen ? `<img src="${escaparHTML(p.imagen)}" alt="${escaparHTML(p.nombre)}" loading="lazy">` : '<i class="bi bi-bag"></i>'}</div>
            <div class="p-3 d-flex flex-column flex-grow-1">
              <span class="producto-cat">${escaparHTML(p.categoria || '')}${p.presentacion ? ' · ' + escaparHTML(p.presentacion) : ''}</span>
              ${p.descuento_socias > 0 ? `<span class="producto-socias" title="Con tu membresía vigente, al pagar con tu DNI"><i class="bi bi-stars"></i> ${generoWeb('Socias', 'Socios')} -${Number(p.descuento_socias)}%</span>` : ''}
              <h6 class="mt-1 mb-2">${escaparHTML(p.nombre)}</h6>
              <div class="mt-auto d-flex justify-content-between align-items-center">
                <span>${p.precio_normal ? `<s class="producto-normal">${soles(p.precio_normal)}</s> ` : ''}<span class="producto-precio">${soles(p.precio)}</span></span>
                <button class="btn btn-sm btn-agregar" data-web="agregar" data-id="${Number(p.id)}" title="Agregar al carrito"><i class="bi bi-plus-lg"></i></button>
              </div>
            </div>
          </div>
        </div>`).join('');
    } catch (e) {
      grid.innerHTML = `<div class="text-center text-danger py-5">${escaparHTML(e.message)}</div>`;
    }
  }

  // Combos (pedido del docente): "creatina + guantes = total - oferta". Se muestran arriba de los productos y
  // "Agregar combo" pone todos sus productos en el carrito; el descuento lo calcula el servidor al pagar.
  function pintarCombos(grid) {
    let caja = document.getElementById('combosTienda');
    if (!caja) {
      caja = document.createElement('div');
      caja.id = 'combosTienda';
      grid.parentNode.insertBefore(caja, grid);
    }
    const visibles = _combos.filter(c => c.disponible && c.productos.every(p => _productos.some(x => x.id === p.id)));
    caja.innerHTML = visibles.length ? `<h5 class="combos-titulo"><i class="bi bi-stars"></i> Combos con descuento</h5>
      <div class="row g-3 mb-4">${visibles.map(c => {
        const foto = (_productos.find(x => x.id === c.productos[0].id) || {}).imagen;
        return `<div class="col-12 col-md-6 col-lg-4"><div class="combo-card h-100 d-flex gap-3" data-combo="${Number(c.id)}">
          <div class="combo-img">${foto ? `<img src="${escaparHTML(foto)}" alt="" loading="lazy">` : '<i class="bi bi-bag-heart"></i>'}</div>
          <div class="flex-grow-1 d-flex flex-column">
            <h6 class="mb-1">${escaparHTML(c.nombre)}</h6>
            <div class="small text-muted mb-2">${c.productos.map(p => `${p.cantidad} × ${escaparHTML(p.nombre)}`).join(' + ')}</div>
            <div class="mt-auto d-flex justify-content-between align-items-center gap-2">
              <span><s class="producto-normal">${soles(c.precio_normal)}</s> <span class="producto-precio">${soles(c.precio_combo)}</span></span>
              <button class="btn btn-sm btn-agregar-combo" data-web="agregarCombo" data-id="${Number(c.id)}">Agregar combo</button>
            </div>
            <span class="combo-ahorro">Ahorras ${soles(c.descuento)}${c.vigente_hasta ? ` · hasta el ${fecha(c.vigente_hasta)}` : ''}</span>
          </div></div></div>`;
      }).join('')}</div><h5 class="combos-titulo">Todos los productos</h5>` : '';
  }
  function agregarCombo(id) {
    const c = _combos.find(x => x.id === id);
    if (!c) return;
    const falta = c.productos.find(p => { const prod = _productos.find(x => x.id === p.id); const ya = (carrito.find(x => x.id === p.id) || { cantidad: 0 }).cantidad; return !prod || ya + p.cantidad > prod.stock; });
    if (falta) return Swal.fire({ toast: true, position: 'top-end', timer: 2600, showConfirmButton: false, icon: 'info', title: `No hay más unidades de ${falta.nombre}` });
    c.productos.forEach(p => { const i = carrito.find(x => x.id === p.id); if (i) i.cantidad += p.cantidad; else carrito.push({ id: p.id, cantidad: p.cantidad }); });
    guardarCarrito();
    Swal.fire({ toast: true, position: 'top-end', timer: 2000, showConfirmButton: false, icon: 'success', title: `${c.nombre} agregado: ahorras ${soles(c.descuento)}` });
  }
  // Mismo cálculo que el servidor (combosService.aplicar), para mostrar el ahorro en el carrito antes de pagar
  function combosDelCarrito() {
    const quedan = new Map(carrito.map(i => [i.id, i.cantidad]));
    const aplicados = [];
    [..._combos].sort((a, b) => b.descuento - a.descuento).forEach(c => {
      const veces = Math.min(...c.productos.map(p => Math.floor((quedan.get(p.id) || 0) / p.cantidad)));
      if (!(veces > 0)) return;
      c.productos.forEach(p => quedan.set(p.id, quedan.get(p.id) - p.cantidad * veces));
      aplicados.push({ nombre: c.nombre, veces, descuento: Math.round(c.descuento * veces * 100) / 100 });
    });
    return aplicados;
  }

  function pintarBotonCarrito() {
    const n = carrito.reduce((s, i) => s + i.cantidad, 0);
    const b = document.getElementById('carritoContador');
    if (b) { b.textContent = n; b.classList.toggle('d-none', n === 0); }
  }

  function agregar(id) {
    const p = _productos.find(x => x.id === id);
    if (!p) return;
    const i = carrito.find(x => x.id === id);
    if (i && i.cantidad >= p.stock) return Swal.fire({ toast: true, position: 'top-end', timer: 2200, showConfirmButton: false, icon: 'info', title: 'No hay más unidades disponibles' });
    if (i) i.cantidad++; else carrito.push({ id, cantidad: 1 });
    guardarCarrito();
    Swal.fire({ toast: true, position: 'top-end', timer: 1800, showConfirmButton: false, icon: 'success', title: `${p.nombre} agregado` });
  }

  const totalCarrito = () => carrito.reduce((s, i) => { const p = _productos.find(x => x.id === i.id); return s + (p ? p.precio * i.cantidad : 0); }, 0);

  function htmlCarrito() {
    if (!carrito.length) return '<p class="text-muted my-4">Tu carrito está vacío.</p>';
    return `<div class="text-start">${carrito.map(i => {
      const p = _productos.find(x => x.id === i.id) || { nombre: 'Producto', precio: 0 };
      return `<div class="d-flex align-items-center justify-content-between border-bottom py-2 gap-2">
          <div class="flex-grow-1"><div class="fw-bold small">${escaparHTML(p.nombre)}</div><div class="small text-muted">${soles(p.precio)} c/u</div></div>
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-secondary" data-accion="menos" data-id="${i.id}">−</button>
            <span class="btn btn-light disabled">${i.cantidad}</span>
            <button class="btn btn-outline-secondary" data-accion="mas" data-id="${i.id}">+</button>
          </div>
          <div class="fw-bold small text-end" style="width:80px">${soles(p.precio * i.cantidad)}</div>
        </div>`;
    }).join('')}
      ${combosDelCarrito().map(c => `<div class="d-flex justify-content-between small mt-2 text-success fw-bold"><span><i class="bi bi-stars"></i> ${escaparHTML(c.nombre)}${c.veces > 1 ? ` ×${c.veces}` : ''}</span><span>−${soles(c.descuento)}</span></div>`).join('')}
      <div class="d-flex justify-content-between fs-5 fw-bold mt-3"><span>Total</span><span>${soles(Math.max(0, totalCarrito() - combosDelCarrito().reduce((t, c) => t + c.descuento, 0)))}</span></div>
      <div class="small text-muted mt-1"><i class="bi bi-shop"></i> Recojo en recepción del gimnasio presentando tu DNI.</div></div>`;
  }

  async function verCarrito() {
    const r = await Swal.fire({
      title: 'Tu carrito', html: htmlCarrito(),
      showCancelButton: true, confirmButtonText: 'Ir a pagar', cancelButtonText: 'Seguir comprando',
      didOpen: (popup) => {
        Swal.getConfirmButton().disabled = !carrito.length;
        popup.addEventListener('click', (e) => {
          const b = e.target.closest('[data-accion]');
          if (!b) return;
          const i = carrito.find(x => x.id === Number(b.dataset.id));
          const p = _productos.find(x => x.id === Number(b.dataset.id));
          if (!i) return;
          if (b.dataset.accion === 'mas' && (!p || i.cantidad < p.stock)) i.cantidad++;
          if (b.dataset.accion === 'menos') i.cantidad--;
          carrito = carrito.filter(x => x.cantidad > 0);
          guardarCarrito();
          Swal.update({ html: htmlCarrito() });
          Swal.getConfirmButton().disabled = !carrito.length;
        });
      }
    });
    if (r.isConfirmed) pagarCarrito();
  }

  // Delivery (pedido del docente): recoger en el gimnasio (gratis) o a domicilio con costo fijo, gratis desde un
  // monto; pago en línea o al recibir (efectivo, Yape, Plin o tarjeta). La clienta sigue su pedido en Mi cuenta.
  let _delivery = null;
  async function configDelivery() {
    if (!_delivery) { try { _delivery = await api('/api/publico/delivery'); } catch (e) { _delivery = { activo: false }; } }
    return _delivery;
  }
  // El delivery llega solo a los distritos de la lista (panel: Delivery -> Configuración). El distrito que trae el
  // mapa ("Jose Leonardo Ortiz", "JOSÉ LEONARDO ORTIZ") se lleva al nombre de la lista; '' si queda fuera
  const claveDistrito = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
  // ¿Lo escrito es la misma calle que la del punto del mapa? ("San Pedro 450" y "San Pedro" sí; "San Pedro" y "Av. México" no)
  const nombreCalle = (t) => claveDistrito(t).replace(/\b(av|avenida|jr|jiron|ca|calle|psje|pasaje|mz|lt)\b\.?/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const mismaCalle = (escrita, delMapa) => { const a = nombreCalle(escrita), b = nombreCalle(delMapa); return !!a && !!b && (a.includes(b) || b.includes(a)); };
  const enZona = (t) => { const k = claveDistrito(t); return (k && ((_delivery && _delivery.distritos) || []).find(d => claveDistrito(d) === k)) || ''; };
  // El envío puede costar distinto según el distrito (panel: Delivery -> Configuración)
  const costoDe = (d, distrito) => { const c = (d && d.costos_distrito) || {}; return c[distrito] !== undefined ? c[distrito] : d.costo; };
  const costos = (d) => [...new Set((d.distritos || []).map(x => costoDe(d, x)))];
  const textoEnvio = (d, subtotal) => {
    if (!d || !d.activo) return '';
    if (d.gratis_desde !== null && subtotal >= d.gratis_desde) return 'envío gratis';
    const lista = costos(d);
    const precio = lista.length > 1 ? `desde ${soles(Math.min(...lista))} según el distrito` : soles(lista.length ? lista[0] : d.costo);
    return `envío ${precio}${d.gratis_desde !== null ? ` · gratis desde ${soles(d.gratis_desde)}` : ''}`;
  };
  // En la lista de distritos: el costo de cada uno, solo si no todos cuestan lo mismo
  const textoDistrito = (d, x, subtotal) => (costos(d).length > 1 && !(d.gratis_desde !== null && subtotal >= d.gratis_desde) ? `${x} (${soles(costoDe(d, x))})` : x);

  let mapaEntrega = null; // mapa del punto de entrega (mapaDelivery.js)
  // Al marcar el punto en el mapa se llenan solos la dirección, el distrito y la referencia (OpenStreetMap).
  // Solo se pisa lo que se llenó solo antes: lo que la clienta escribió a mano se respeta.
  let busquedaDireccion = 0;
  let pinDeLaClienta = false; // ella tocó el mapa, arrastró el pin o usó "Mi ubicación": la búsqueda ya no lo mueve
  async function llenarDireccion(punto, info = {}) {
    pinDeLaClienta = true;
    const ayuda = document.getElementById('w_mapa_ayuda');
    const n = ++busquedaDireccion;
    if (ayuda) ayuda.textContent = 'Buscando la dirección de ese punto…';
    let d = null;
    try { d = await api(`/api/publico/direccion?lat=${punto.lat}&lng=${punto.lng}`); } catch (e) { d = null; }
    if (n !== busquedaDireccion) return; // la clienta ya movió el pin otra vez
    const poner = (id, valor) => {
      const el = document.getElementById(id);
      if (!el || !valor || (el.value.trim() && el.dataset.auto !== el.value)) return false;
      el.value = valor.slice(0, Number(el.maxLength) > 0 ? el.maxLength : 200);
      el.dataset.auto = el.value;
      return true;
    };
    const conCalle = d && d.direccion;
    // El pin manda: si quedó en otra calle u otro distrito, se ponen los de ese punto aunque ella los haya escrito.
    // En la misma calle se respeta lo escrito (por ejemplo, el número de su casa)
    const forzar = (id, valor) => { const el = document.getElementById(id); if (el && valor) { el.value = valor.slice(0, Number(el.maxLength) > 0 ? el.maxLength : 200); el.dataset.auto = el.value; } };
    if (d) {
      if (d.direccion && !mismaCalle(val('w_dir'), d.direccion)) forzar('w_dir', d.direccion); else poner('w_dir', d.direccion);
      if (enZona(d.distrito)) forzar('w_distrito', enZona(d.distrito));
      poner('w_ref', d.zona);
    }
    if (!ayuda) return;
    if (d && d.distrito && !enZona(d.distrito)) { ayuda.textContent = `Ese punto queda en ${d.distrito}: por ahora el delivery llega solo a ${_delivery.distritos.join(', ')}. Puedes recoger tu pedido en el gimnasio.`; return; }
    if (info.precision > 100) ayuda.textContent = `Tu ubicación es aproximada (unos ${info.precision >= 1000 ? `${Math.round(info.precision / 100) / 10} km` : `${info.precision} m`}). Arrastra el pin hasta tu casa o toca el mapa en el lugar exacto.`;
    else if (!d || (!d.direccion && !d.distrito)) ayuda.textContent = 'Punto marcado. No encontramos la dirección: escríbela arriba.';
    else if (conCalle && !/\d/.test(d.direccion)) ayuda.textContent = '¡Listo! Revisa la dirección y agrega el número de tu casa o dpto.';
    else ayuda.textContent = '¡Listo! Revisa que la dirección esté bien. Puedes arrastrar el pin si no quedó exacto.';
  }
  // Al revés: escribió la dirección y el distrito -> se busca el punto y el pin se mueve solo (ella lo confirma)
  async function ubicarDireccion() {
    if (!mapaEntrega || pinDeLaClienta || eligiendo) return;
    const dir = val('w_dir'), dist = val('w_distrito');
    if (dir.length < 4 || !dist) return;
    const ayuda = document.getElementById('w_mapa_ayuda');
    const n = ++busquedaDireccion;
    if (ayuda) ayuda.textContent = 'Buscando tu dirección en el mapa…';
    let r = null;
    try { r = await api(`/api/publico/direccion/buscar?direccion=${encodeURIComponent(dir)}&distrito=${encodeURIComponent(dist)}`); } catch (e) { r = null; }
    if (n !== busquedaDireccion || pinDeLaClienta) return;
    if (r && r.punto) {
      await mapaEntrega.ponerEn(r.punto.lat, r.punto.lng);
      if (ayuda) ayuda.textContent = r.exacto
        ? 'Ubicamos tu dirección. Revisa que el pin esté en tu casa; si no, arrástralo.'
        : 'Ubicamos tu calle, no el número exacto: arrastra el pin hasta tu casa.';
    } else if (ayuda) ayuda.textContent = 'No encontramos esa dirección en el mapa: toca el mapa en tu casa.';
  }
  // ---------- Sugerencias mientras escribe la dirección (como las apps de delivery) ----------
  // Calles con su distrito, ciudad y región, primero las cercanas al gimnasio. Al elegir una se llenan la dirección
  // y el distrito, y el pin va a esa calle (ella lo ajusta a su casa).
  let sugerencias = [], elegida = -1, esperaSug = null, consultaSug = 0, eligiendo = false;
  const escaparTexto = (t) => String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function pintarSugerencias() {
    const caja = document.getElementById('w_sugerencias');
    if (!caja) return;
    caja.classList.toggle('d-none', !sugerencias.length);
    caja.innerHTML = sugerencias.map((x, i) => `<button type="button" class="gf-sugerencia${i === elegida ? ' activa' : ''}" data-i="${i}" role="option">
        <i class="bi bi-geo-alt"></i><span><b>${escaparTexto(x.titulo)}</b><small>${escaparTexto(x.detalle)}</small></span></button>`).join('');
  }
  function buscarSugerencias() {
    clearTimeout(esperaSug);
    const texto = val('w_dir');
    if (texto.replace(/[^a-záéíóúñ0-9]/gi, '').length < 3) { sugerencias = []; pintarSugerencias(); return; }
    esperaSug = setTimeout(async () => {
      const n = ++consultaSug;
      const cerca = mapaEntrega && mapaEntrega.punto();
      let r = [];
      try { r = await api(`/api/publico/direccion/sugerir?q=${encodeURIComponent(texto)}${cerca ? `&lat=${cerca.lat}&lng=${cerca.lng}` : ''}`); } catch (e) { r = []; }
      if (n !== consultaSug) return;
      sugerencias = Array.isArray(r) ? r : []; elegida = -1;
      pintarSugerencias();
    }, 300);
  }
  async function elegirSugerencia(i) {
    const x = sugerencias[i];
    if (!x) return;
    eligiendo = true;
    const poner = (id, v, siVacio = false) => { const el = document.getElementById(id); if (el && v && (!siVacio || !el.value.trim())) { el.value = v.slice(0, Number(el.maxLength) > 0 ? el.maxLength : 200); el.dataset.auto = el.value; } };
    poner('w_dir', x.direccion); poner('w_distrito', enZona(x.distrito)); poner('w_ref', x.zona, true);
    sugerencias = []; pintarSugerencias();
    const ayuda = document.getElementById('w_mapa_ayuda');
    if (mapaEntrega && Number.isFinite(x.lat)) {
      busquedaDireccion++;
      await mapaEntrega.ponerEn(x.lat, x.lng);
      pinDeLaClienta = true;
      if (ayuda) ayuda.textContent = x.exacto ? 'Ubicamos tu dirección. Revisa que el pin esté en tu casa; si no, arrástralo.'
        : (/\d/.test(x.direccion) ? 'Ubicamos tu calle: arrastra el pin hasta tu casa (o toca el mapa en el lugar exacto).' : '¡Listo! Agrega el número de tu casa y mueve el pin hasta la puerta.');
    }
    setTimeout(() => { eligiendo = false; }, 400);
  }

  // Lo que la clienta llenó: si vuelve atrás, cancela un paso o algo falla, al abrir otra vez el formulario sigue ahí
  // (solo en esta página; se borra al terminar el pedido)
  const CAMPOS_PEDIDO = ['w_dni', 'w_nombres', 'w_apellidos', 'w_cel', 'w_correo', 'w_dir', 'w_distrito', 'w_cel_envio', 'w_ref'];
  let borrador = null;
  function guardarBorrador() {
    const valores = {}, auto = {};
    CAMPOS_PEDIDO.forEach(id => { const el = document.getElementById(id); if (el) { valores[id] = el.value; if (el.dataset.auto) auto[id] = el.dataset.auto; } });
    const marcado = (id) => !!(document.getElementById(id) || {}).checked;
    borrador = { valores, auto, delivery: marcado('w_delivery'), recibir: marcado('w_pago_recibir'),
      punto: mapaEntrega && mapaEntrega.punto(), pinDeLaClienta };
  }
  function restaurarBorrador() {
    const b = borrador;
    if (!b) return;
    Object.entries(b.valores).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
    Object.entries(b.auto).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.dataset.auto = v; });
    const radio = document.getElementById(b.recibir ? 'w_pago_recibir' : 'w_pago_linea');
    if (radio) radio.checked = true;
    const delivery = document.getElementById('w_delivery');
    if (b.delivery && delivery) {
      delivery.checked = true;
      delivery.dispatchEvent(new Event('change')); // muestra la zona del delivery y crea el mapa
      if (b.punto && mapaEntrega) {
        mapaEntrega.ponerEn(b.punto.lat, b.punto.lng).then(() => {
          pinDeLaClienta = b.pinDeLaClienta;
          const ayuda = document.getElementById('w_mapa_ayuda');
          if (ayuda) ayuda.textContent = 'Este es el punto que marcaste. Puedes arrastrar el pin si no quedó exacto.';
        });
      }
    }
  }

  // La dirección del último delivery: SOLO para quien inició sesión en Mi cuenta, tomada de sus propios pedidos en el
  // servidor. Nunca se guarda en el navegador: en un equipo compartido otra persona vería la dirección (antes se
  // guardaba en localStorage y aparecía a cualquiera; se borra lo que haya quedado).
  try { localStorage.removeItem('gf_ultima_entrega'); } catch (e) { /* sin almacenamiento */ }
  let sesionTienda = null; // la de Mi cuenta mientras está abierto el formulario del pedido
  const recordarEntrega = () => {}; // ya no se guarda nada en el navegador
  async function usarUltimaEntrega() {
    if (!sesionTienda || !mapaEntrega) return;
    let u = null;
    try {
      const pedidos = await api(`/api/publico/mi-cuenta/pedidos?cliente=${encodeURIComponent(sesionTienda.id)}`);
      u = (pedidos || []).find(p => p.tipo_entrega === 'Delivery' && p.direccion_envio);
    } catch (e) { u = null; }
    if (!u) return;
    const poner = (id, v) => { const el = document.getElementById(id); if (el && v && !el.value) { el.value = v; el.dataset.auto = v; } };
    poner('w_dir', u.direccion_envio); poner('w_distrito', enZona(u.distrito_envio)); poner('w_ref', u.referencia_envio);
    if (u.destino_lat !== null && u.destino_lat !== undefined && isFinite(u.destino_lat) && isFinite(u.destino_lng)) {
      mapaEntrega.ponerEn(Number(u.destino_lat), Number(u.destino_lng)).then(() => {
        pinDeLaClienta = true;
        const ayuda = document.getElementById('w_mapa_ayuda');
        if (ayuda) ayuda.textContent = 'Pusimos la dirección de tu último pedido. Si esta vez es otra, cámbiala o toca el mapa en el nuevo lugar.';
      });
    }
  }

  // Confirmación del pedido que paga al recibir. Primero cómo paga (efectivo, o Yape/Plin/tarjeta); solo en efectivo
  // aparece UN campo "¿Con cuánto pagas?" (vacío = exacto) y se muestra el vuelto. Devuelve null si eligió corregir,
  // o { paga_con } (null = exacto o con Yape, Plin o tarjeta). Máximo S/ 200 de vuelto.
  async function confirmarAlRecibir(detalle, total, textoCorregir) {
    const r = await Swal.fire({
      icon: 'question', title: 'Confirmar pedido',
      html: `${detalle}<br>Total a pagar al recibir: <b>${soles(total)}</b>
        <div class="text-start mt-3"><div class="fw-bold small mb-1">¿Cómo pagas al recibir?</div>
        <div class="btn-group w-100" role="group" aria-label="Cómo pagas al recibir">
          <input type="radio" class="btn-check" name="w_medio" id="w_medio_efectivo" value="efectivo" checked>
          <label class="btn btn-outline-secondary btn-sm" for="w_medio_efectivo">Efectivo</label>
          <input type="radio" class="btn-check" name="w_medio" id="w_medio_digital" value="digital">
          <label class="btn btn-outline-secondary btn-sm" for="w_medio_digital">Yape, Plin o tarjeta</label>
        </div>
        <div id="w_caja_efectivo" class="mt-2">
          <label class="small fw-bold mb-1" for="w_paga_con">¿Con cuánto pagas? (S/)</label>
          <input id="w_paga_con" class="form-control" inputmode="decimal" maxlength="7" placeholder="Déjalo vacío si pagas el monto exacto">
          <div id="w_vuelto" class="small fw-bold mt-1"></div>
        </div></div>`,
      showCancelButton: true, confirmButtonText: 'Hacer el pedido', cancelButtonText: textoCorregir, focusConfirm: false,
      didOpen: (popup) => {
        const campo = popup.querySelector('#w_paga_con');
        const mostrar = () => {
          const efectivo = popup.querySelector('#w_medio_efectivo').checked;
          popup.querySelector('#w_caja_efectivo').classList.toggle('d-none', !efectivo);
          const con = Number(campo.value.replace(',', '.'));
          popup.querySelector('#w_vuelto').textContent = efectivo && con > total ? `Vuelto: ${soles(Math.round((con - total) * 100) / 100)}` : '';
        };
        popup.querySelectorAll('[name="w_medio"]').forEach(x => x.addEventListener('change', mostrar));
        campo.addEventListener('input', () => { campo.value = campo.value.replace(/[^\d.,]/g, ''); mostrar(); });
      },
      preConfirm: () => {
        // Yape, Plin o tarjeta: no hay vuelto
        if (!document.getElementById('w_medio_efectivo').checked) return { paga_con: null };
        const texto = document.getElementById('w_paga_con').value.trim();
        if (!texto) return { paga_con: null }; // efectivo exacto
        const con = Number(texto.replace(',', '.'));
        if (!(con >= total)) return Swal.showValidationMessage(`Con cuánto pagas debe ser al menos el total: ${soles(total)}.`);
        if (con - total > 200) return Swal.showValidationMessage('El repartidor lleva como máximo S/ 200 de vuelto. Escribe un monto más cercano al total.');
        return { paga_con: con > total ? con : null };
      }
    });
    return r.isConfirmed ? r.value : null;
  }

  // ====================== PASE DE INVITADA ======================
  // Un día gratis para quien todavía no es socia: con su correo verificado, una vez por persona. Ese día la reciben en
  // recepción con su DNI; al día siguiente le llega un descuento para inscribirse.
  let _pase = null;
  async function configPase() {
    if (!_pase) { try { _pase = await api('/api/publico/pase'); } catch (e) { _pase = { activo: false }; } }
    return _pase;
  }
  async function pase() {
    const c = await configPase();
    if (!c.activo) return Swal.fire(generoWeb('Pase de invitada', 'Pase de un día'), 'Por ahora no estamos dando pases. Escríbenos y te ayudamos.', 'info');
    const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const opciones = Array.from({ length: c.dias + 1 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return [v, i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`]; });
    const f = await Swal.fire({
      title: 'Prueba un día gratis',
      html: `<div class="text-start">
          <p class="small text-muted">Ven a conocernos sin pagar. Es un pase por persona, para quien todavía no es ${generoWeb('socia', 'socio')}.${c.descuento > 0 ? ` Si te gusta, al día siguiente te enviamos un <b>descuento de ${soles(c.descuento)}</b> para inscribirte.` : ''}</p>
          ${campo('w_dni', 'DNI', 'inputmode="numeric" maxlength="8"')}
          ${camposNombre()}
          ${campo('w_cel', 'Celular', 'inputmode="numeric" maxlength="9" placeholder="9XXXXXXXX"')}
          ${campo('w_correo', 'Correo (ahí te llega tu pase)', 'type="email" maxlength="150"')}
          <label class="form-label small mb-1 mt-2" for="w_dia">¿Qué día vienes?</label>
          <select id="w_dia" class="form-select">${opciones.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
        </div>`,
      showCancelButton: true, confirmButtonText: 'Pedir mi pase', cancelButtonText: 'Cancelar', focusConfirm: false,
      didOpen: () => soloDigitos(['w_dni', 'w_cel']),
      preConfirm: () => {
        const d = { documento: val('w_dni'), nombres: val('w_nombres'), apellidos: val('w_apellidos'), telefono: val('w_cel'), correo: val('w_correo'), fecha_visita: val('w_dia') };
        d.nombre = `${d.nombres} ${d.apellidos}`.trim();
        const error = revisar({ dni: d.documento, nombres: d.nombres, apellidos: d.apellidos, celular: d.telefono, correo: d.correo });
        if (error) return Swal.showValidationMessage(error);
        return d;
      }
    });
    if (!f.isConfirmed) return;
    const verificacion = await verificarCorreo(f.value.correo);
    if (!verificacion) return;
    try {
      const r = await api('/api/publico/pase', { ...f.value, verificacion });
      Swal.fire({ icon: 'success', title: '¡Te esperamos!', html: `Tu día gratis es el <b>${escaparHTML(r.fecha_texto)}</b>.<br>Acércate a recepción con tu DNI. Te enviamos el pase a tu correo.` });
    } catch (e) { Swal.fire('No se pudo', escaparHTML(e.message), 'warning'); }
  }
  // Botón visible solo si el gimnasio da pases; con ?pase=1 (enlace del inicio) se abre solo
  document.addEventListener('DOMContentLoaded', async () => {
    const b = document.getElementById('btnPase');
    if (!b) return;
    const c = await configPase();
    b.classList.toggle('d-none', !c.activo);
    if (c.activo && new URLSearchParams(location.search).get('pase') === '1') pase();
  });

  // Compra con la sesión de Mi cuenta abierta: misma ruta que la app (/mi-cuenta/tienda), sin pedir DNI ni código de correo
  async function comprarConSesion(sesion, datos) {
    const cuerpo = { cliente_id: sesion.id, carrito: carrito.map(i => ({ id: i.id, cantidad: i.cantidad })), entrega: datos.entrega,
      ...(datos.entrega === 'Delivery' ? { envio: datos.envio, contraentrega: !!datos.contraentrega } : {}) };
    let q;
    try { q = await api('/api/publico/mi-cuenta/tienda/cotizar', cuerpo); } catch (e) { await Swal.fire('No se pudo continuar', escaparHTML(e.message), 'error'); return pagarCarrito(); }
    const detalle = [
      q.socia ? `${generoWeb('Precio de socia', 'Precio de socio')}: ahorras <b>${soles(q.descuento)}</b>` : '',
      ...(q.combos || []).map(c => `${escaparHTML(c.nombre)}${c.veces > 1 ? ` ×${c.veces}` : ''}: ahorras <b>${soles(c.descuento)}</b>`),
      datos.entrega === 'Delivery' ? `Envío: <b>${q.envio > 0 ? soles(q.envio) : 'gratis'}</b>` : 'Recojo en el gimnasio: <b>gratis</b>'
    ].filter(Boolean).join('<br>');
    clavePedido = clavePedido || nuevaClave();
    if (datos.contraentrega) {
      const ok = await confirmarAlRecibir(detalle, q.total, 'Corregir');
      if (!ok) return pagarCarrito();
      Swal.fire({ title: 'Registrando tu pedido…', text: 'No cierres esta página.', allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
      try {
        const r = await api('/api/publico/mi-cuenta/tienda/pedido', { ...cuerpo, clave: clavePedido, ...(ok.paga_con ? { paga_con: ok.paga_con } : {}) });
        carrito = []; guardarCarrito(); borrador = null; clavePedido = null; recordarEntrega(datos.envio);
        Swal.fire({ icon: 'success', title: '¡Pedido recibido!', html: `Pedido <b>${escaparHTML(r.comprobante || '')}</b>. Pagas <b>${soles(r.monto)}</b> al recibirlo${ok.paga_con ? ` con ${soles(ok.paga_con)} (vuelto ${soles(Math.round((ok.paga_con - r.monto) * 100) / 100)})` : ''}.<br><br>Síguelo en <b>Mi cuenta</b>: te avisamos cuando salga y cuando llegue.` });
      } catch (e) { await Swal.fire('No se pudo completar', escaparHTML(e.message), 'error'); cargarTienda(); return pagarCarrito(); }
      cargarTienda();
      return undefined;
    }
    const ok = await Swal.fire({ icon: 'info', title: 'Resumen', html: `${detalle}<br>Total: <b>${soles(q.total)}</b>`, showCancelButton: true, confirmButtonText: 'Continuar al pago', cancelButtonText: 'Corregir' });
    if (!ok.isConfirmed) return pagarCarrito();
    const r = await PagoOnline.pagar({ url: '/api/publico/mi-cuenta/tienda/pedido', cuerpo: { ...cuerpo, clave: clavePedido }, monto: q.total, concepto: 'Pedido tienda ' + marcaWeb(), email: '' });
    if (!r) return undefined;
    if (!r.ok) { if (!r.mostrado) Swal.fire('No se pudo completar', (r.datos && r.datos.error) || 'Intenta nuevamente.', 'error'); cargarTienda(); return undefined; }
    carrito = []; guardarCarrito(); borrador = null; clavePedido = null;
    if (datos.envio) recordarEntrega(datos.envio);
    const final = datos.entrega === 'Delivery' ? 'Te lo llevamos a tu dirección. Síguelo en <b>Mi cuenta</b>: te avisamos cuando salga y cuando llegue.' : 'Recógelo en recepción presentando tu DNI.';
    Swal.fire({ icon: 'success', title: '¡Pedido confirmado!', html: `Pagaste <b>${soles(r.datos.monto)}</b>. Pedido <b>${escaparHTML(r.datos.comprobante || '')}</b>.<br><br>${final}` });
    cargarTienda();
    return undefined;
  }

  async function pagarCarrito() {
    mapaEntrega = null; pinDeLaClienta = false; sugerencias = [];
    // El mapa abre en el gimnasio (no en Lima)
    if (window.GFMapa && !window.GFMapa.centro) api('/api/publico/direccion/centro').then(c => { if (c && Number.isFinite(c.lat)) window.GFMapa.centro = [c.lat, c.lng]; }).catch(() => {});
    const total = totalCarrito();
    const delivery = await configDelivery();
    // Con la sesión de Mi cuenta abierta no se piden sus datos (DNI, nombre, correo): solo cómo lo recibe
    let sesion = null;
    try { sesion = await api('/api/publico/mi-cuenta/sesion'); } catch (e) { sesion = null; }
    if (!sesion || !sesion.id) sesion = null;
    sesionTienda = sesion;
    const f = await Swal.fire({
      title: sesion ? 'Tu pedido' : 'Tus datos',
      html: `<div class="text-start">
          ${sesion ? `<div class="gf-comprando"><i class="bi bi-person-check"></i><span>Comprando como <b>${escaparHTML(String(sesion.nombre || '').trim())}</b><small>Con tu membresía vigente te sale el precio de ${generoWeb('socia', 'socio')}.</small></span></div>` : `
          <div class="small text-muted mb-1">Si ya eres ${generoWeb('socia', 'socio')}, usa el correo que diste en el gimnasio: con tu membresía vigente te sale el precio de ${generoWeb('socia', 'socio')}.</div>
          ${campo('w_dni', 'DNI', 'inputmode="numeric" maxlength="8"')}
          ${camposNombre()}
          ${campo('w_cel', 'Celular (te avisamos cuando esté listo)', 'inputmode="numeric" maxlength="9" placeholder="9XXXXXXXX"')}
          ${campo('w_correo', 'Correo', 'type="email" maxlength="150"')}`}
          ${delivery.activo ? `
          <div class="fw-bold small mt-3 mb-1">¿Cómo lo recibes?</div>
          <div class="form-check"><input class="form-check-input" type="radio" name="w_entrega" id="w_recojo" value="Recojo" checked>
            <label class="form-check-label small" for="w_recojo">Lo recojo en el gimnasio (gratis)</label></div>
          <div class="form-check"><input class="form-check-input" type="radio" name="w_entrega" id="w_delivery" value="Delivery">
            <label class="form-check-label small" for="w_delivery">Delivery a domicilio (${textoEnvio(delivery, total)})</label></div>
          <div id="w_zona_delivery" class="d-none">
            <button type="button" class="btn btn-outline-dark w-100 fw-bold mt-2 mb-2" id="w_mi_ubicacion"><i class="bi bi-crosshair me-2"></i>Usar mi ubicación actual</button>
            <div class="small text-muted text-center mb-1">o escribe tu dirección aquí abajo</div>
            <div class="gf-dir-caja">
              ${campo('w_dir', 'Dirección (calle, número, dpto.)', 'maxlength="200" autocomplete="off" placeholder="Ej.: Av. Las Palmeras 123, dpto. 201"')}
              <div id="w_sugerencias" class="gf-sugerencias d-none" role="listbox" aria-label="Direcciones sugeridas"></div>
            </div>
            <div class="row g-2"><div class="col-6"><label class="form-label small mb-1 mt-2" for="w_distrito">Distrito</label><select id="w_distrito" class="form-select"><option value="">Elige tu distrito</option>${(delivery.distritos || []).map(x => `<option value="${escaparHTML(x)}">${escaparHTML(textoDistrito(delivery, x, total))}</option>`).join('')}</select></div>
              <div class="col-6">${campo('w_cel_envio', 'Celular para la entrega', 'inputmode="numeric" maxlength="9" placeholder="9XXXXXXXX"')}</div></div>
            <div class="small text-muted mt-1">El delivery llega a ${escaparHTML((delivery.distritos || []).join(', '))}.</div>
            ${campo('w_ref', 'Referencia (opcional)', 'maxlength="200" placeholder="Ej.: frente al parque"')}
            <div class="fw-bold small mt-2 mb-1">Ubicación en el mapa <span class="fw-normal text-muted">(opcional, para guiar al repartidor)</span></div>
            <div id="w_mapa" class="gf-mapa-web" role="region" aria-label="Mapa del punto de entrega"></div>
            <div class="small text-muted mt-1" id="w_mapa_ayuda">Si quieres, toca el mapa en tu casa para que el repartidor llegue más rápido. Con la dirección escrita basta.</div>
            <div class="fw-bold small mt-3 mb-1">¿Cómo pagas?</div>
            <div class="form-check"><input class="form-check-input" type="radio" name="w_pago" id="w_pago_linea" value="linea" checked>
              <label class="form-check-label small" for="w_pago_linea">Ahora, con tarjeta</label></div>
            <div class="form-check"><input class="form-check-input" type="radio" name="w_pago" id="w_pago_recibir" value="recibir">
              <label class="form-check-label small" for="w_pago_recibir">Al recibir (efectivo, Yape, Plin o tarjeta)</label></div>
          </div>` : ''}
        </div>`,
      showCancelButton: true, confirmButtonText: 'Continuar', cancelButtonText: 'Volver', focusConfirm: false,
      didOpen: (popup) => {
        soloDigitos(['w_dni', 'w_cel', 'w_cel_envio']);
        popup.querySelectorAll('[name="w_entrega"]').forEach(r => r.addEventListener('change', () => {
          const esDelivery = document.getElementById('w_delivery').checked;
          document.getElementById('w_zona_delivery').classList.toggle('d-none', !esDelivery);
          const cel = document.getElementById('w_cel_envio');
          if (esDelivery && cel && !cel.value) cel.value = val('w_cel');
          // El mapa se crea recién al elegir delivery (necesita ver su tamaño)
          if (esDelivery && !mapaEntrega && window.GFMapa) {
            mapaEntrega = window.GFMapa.elegirPunto(document.getElementById('w_mapa'), llenarDireccion);
            if (!(borrador && borrador.delivery)) usarUltimaEntrega();
          }
        }));
        ['w_dir', 'w_distrito'].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('change', ubicarDireccion); });
        // Sugerencias de la dirección: escribir, flechas, Enter, tocar una
        const dir = document.getElementById('w_dir');
        if (dir) {
          dir.addEventListener('input', () => { dir.dataset.auto = ''; buscarSugerencias(); });
          dir.addEventListener('keydown', (e) => {
            if (!sugerencias.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); elegida = (elegida + (e.key === 'ArrowDown' ? 1 : -1) + sugerencias.length) % sugerencias.length; pintarSugerencias(); }
            else if (e.key === 'Enter' && elegida >= 0) { e.preventDefault(); e.stopPropagation(); elegirSugerencia(elegida); }
            else if (e.key === 'Escape') { e.stopPropagation(); sugerencias = []; pintarSugerencias(); }
          });
          dir.addEventListener('blur', () => setTimeout(() => { sugerencias = []; pintarSugerencias(); }, 200));
        }
        const caja = document.getElementById('w_sugerencias');
        if (caja) caja.addEventListener('mousedown', (e) => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); elegirSugerencia(Number(b.dataset.i)); } });
        const boton = document.getElementById('w_mi_ubicacion');
        if (boton) boton.addEventListener('click', async () => {
          if (!mapaEntrega) return;
          document.getElementById('w_mapa_ayuda').textContent = 'Buscando tu ubicación… acepta el permiso si te lo pide.';
          const aviso = await mapaEntrega.miUbicacion();
          if (aviso) document.getElementById('w_mapa_ayuda').textContent = aviso;
        });
        restaurarBorrador();
      },
      willClose: guardarBorrador,
      preConfirm: () => {
        const d = sesion ? { entrega: 'Recojo' } : { documento: val('w_dni'), nombres: val('w_nombres'), apellidos: val('w_apellidos'), telefono: val('w_cel'), correo: val('w_correo') };
        if (!sesion) {
          d.nombre = `${d.nombres} ${d.apellidos}`.trim();
          const error = revisar({ dni: d.documento, nombres: d.nombres, apellidos: d.apellidos, celular: d.telefono, correo: d.correo });
          if (error) return Swal.showValidationMessage(error);
        }
        const delivery = document.getElementById('w_delivery');
        if (delivery && delivery.checked) {
          d.entrega = 'Delivery';
          d.envio = { direccion: val('w_dir'), distrito: val('w_distrito'), referencia: val('w_ref'), celular: val('w_cel_envio') };
          if (d.envio.direccion.length < 8) return Swal.showValidationMessage('Escribe la dirección completa (calle, número y, si tiene, departamento).');
          if (!d.envio.distrito) return Swal.showValidationMessage('Escribe el distrito.');
          if (!REGLAS.celular[0].test(d.envio.celular)) return Swal.showValidationMessage('El celular para la entrega debe tener 9 dígitos y empezar con 9.');
          // El punto del mapa es opcional: solo ayuda al repartidor a llegar. Con la dirección escrita basta.
          const punto = mapaEntrega && mapaEntrega.punto();
          if (punto) { d.envio.lat = punto.lat; d.envio.lng = punto.lng; }
          d.contraentrega = document.getElementById('w_pago_recibir').checked;
        }
        return d;
      }
    });
    if (!f.isConfirmed) return verCarrito();
    if (sesion) return comprarConSesion(sesion, f.value);
    const verificacion = await verificarCorreo(f.value.correo);
    if (!verificacion) return pagarCarrito(); // canceló (o se equivocó de correo): vuelve a sus datos
    const lineas = carrito.map(i => ({ id: i.id, cantidad: i.cantidad }));
    const cuerpo = { ...f.value, verificacion, carrito: lineas };
    // Con el correo verificado, el servidor revisa el DNI (precio de socia si tiene membresía vigente) y el envío
    let q;
    try { q = await api('/api/publico/pedido/cotizar', cuerpo); } catch (e) { await Swal.fire('No se pudo continuar', escaparHTML(e.message), 'error'); return pagarCarrito(); }
    const detalle = [
      q.socia ? `${generoWeb('Precio de socia', 'Precio de socio')}: ahorras <b>${soles(q.descuento)}</b>` : '',
      ...(q.combos || []).map(c => `${escaparHTML(c.nombre)}${c.veces > 1 ? ` ×${c.veces}` : ''}: ahorras <b>${soles(c.descuento)}</b>`),
      f.value.entrega === 'Delivery' ? `Envío: <b>${q.envio > 0 ? soles(q.envio) : 'gratis'}</b>` : 'Recojo en el gimnasio: <b>gratis</b>'
    ].filter(Boolean).join('<br>');
    if (f.value.contraentrega) {
      const ok = await confirmarAlRecibir(detalle, q.total, 'Corregir mis datos');
      if (!ok) return pagarCarrito();
      clavePedido = clavePedido || nuevaClave();
      Swal.fire({ title: 'Registrando tu pedido…', text: 'No cierres esta página.', allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
      try {
        const r = await api('/api/publico/pedido', { ...cuerpo, clave: clavePedido, ...(ok.paga_con ? { paga_con: ok.paga_con } : {}) });
        carrito = []; guardarCarrito(); borrador = null; recordarEntrega(f.value.envio);
        Swal.fire({ icon: 'success', title: '¡Pedido recibido!', html: `Pedido <b>${escaparHTML(r.comprobante || '')}</b>. Pagas <b>${soles(r.monto)}</b> al recibirlo${ok.paga_con ? ` con ${soles(ok.paga_con)} (vuelto ${soles(Math.round((ok.paga_con - r.monto) * 100) / 100)})` : ''}.<br><br>Síguelo en <b>Mi cuenta</b>: te avisamos cuando salga y cuando llegue.` });
      } catch (e) { await Swal.fire('No se pudo completar', escaparHTML(e.message), 'error'); cargarTienda(); return pagarCarrito(); }
      cargarTienda();
      return;
    }
    if (q.socia || f.value.entrega === 'Delivery') {
      const ok = await Swal.fire({ icon: 'info', title: 'Resumen', html: `${detalle}<br>Total: <b>${soles(q.total)}</b>`, showCancelButton: true, confirmButtonText: 'Continuar al pago', cancelButtonText: 'Corregir mis datos' });
      if (!ok.isConfirmed) return pagarCarrito();
    }
    const r = await PagoOnline.pagar({
      url: '/api/publico/pedido', cuerpo,
      monto: q.total, concepto: 'Pedido tienda ' + marcaWeb(), email: f.value.correo
    });
    if (!r) return;
    if (!r.ok) { if (!r.mostrado) Swal.fire('No se pudo completar', r.datos.error || 'Intenta nuevamente.', 'error'); cargarTienda(); return; }
    carrito = []; guardarCarrito(); borrador = null;
    if (f.value.envio) recordarEntrega(f.value.envio);
    const final = f.value.entrega === 'Delivery'
      ? 'Te lo llevamos a tu dirección. Síguelo en <b>Mi cuenta</b>: te avisamos cuando salga y cuando llegue.'
      : 'Recógelo en recepción presentando tu DNI. Te enviamos el detalle a tu correo.';
    Swal.fire({ icon: 'success', title: '¡Pedido confirmado!', html: `Pagaste <b>${soles(r.datos.monto)}</b>. Pedido <b>${escaparHTML(r.datos.comprobante || '')}</b>.<br><br>${final}` });
    cargarTienda();
  }

  window.GirlfitWeb = { inscribir, renovar, agregar, agregarCombo, verCarrito, pase };
  // Botones con data-web="accion" (y data-id): sin onclick en el HTML, que la política CSP bloquea
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-web]');
    const accion = b && window.GirlfitWeb[b.dataset.web];
    if (accion) accion(b.dataset.id !== undefined ? Number(b.dataset.id) : undefined);
  });
  document.addEventListener('DOMContentLoaded', () => { cargarPlanes(); cargarTienda(); pintarBotonCarrito(); avisoInvitacion(); });
  // Tiempo real (script.js): el sistema cambió planes o productos (precio, oferta, stock)
  document.addEventListener('gf:actualizado', (e) => {
    const areas = (e.detail && e.detail.areas) || [];
    if (areas.includes('planes')) cargarPlanes();
    if (areas.includes('productos')) cargarTienda();
  });
})();
