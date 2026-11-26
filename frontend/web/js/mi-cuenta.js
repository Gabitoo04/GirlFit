// =============================================
// GIRL FIT - Mi cuenta (clientas): membresía, rutina, asistencias y pagos
// =============================================
// Ingreso: DNI o correo + contraseña (la primera vez la crea con un código al correo). La sesión dura 2 horas, o 30 días
// si marca "Mantener mi sesión en este dispositivo" (marcado por defecto en la app de las clientas, /app).
// Un apoderado entra con SU documento y ve a los menores a su cargo (y su propia cuenta, si también es socia).
(function () {
  // App de las clientas (/app): en el celular conviene quedar dentro; el service worker muestra "Sin conexión"
  const MODO_APP = document.documentElement.classList.contains('modo-app');
  if (MODO_APP) {
    document.querySelectorAll('.mc-recordar-check').forEach(c => { c.checked = true; });
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});
  }
  const $ = (id) => document.getElementById(id);
  // A quién pedirle la rutina: a quien se la armó (con su género) o al equipo
  const quienRutina = (r) => (r && r.entrenador ? `${r.entrenador.genero === 'Masculino' ? 'a tu entrenador' : 'a tu entrenadora'} ${esc(r.entrenador.nombre)}` : 'al equipo de entrenamiento');
  const esc = (t) => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '-');
  const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);
  if (!$('mcIngreso')) return;

  async function api(url, cuerpo) {
    const res = await fetch(url, cuerpo === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    const datos = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(datos.error || 'No se pudo completar. Intenta de nuevo.'); e.status = res.status; throw e; }
    return datos;
  }
  const mensaje = (id, texto, tipo) => { const el = $(id); el.textContent = texto || ''; el.className = 'mc-mensaje' + (texto ? ' ' + (tipo || 'error') : ''); };
  const ocupado = (boton, si, texto) => { boton.disabled = si; if (texto) boton.textContent = texto; };

  // ---------- Ingreso: DNI o correo + contraseña (la primera vez la crea con un código al correo) ----------
  let actual = null; // id de la cuenta que se está viendo (propia o de un menor a cargo)
  let usuarioClave = '';
  const paso = (n) => [1, 2, 3].forEach(i => $('mcPaso' + i).classList.toggle('d-none', i !== n));

  $('mcFormIngresar').addEventListener('submit', async (e) => {
    e.preventDefault();
    mensaje('mcMensaje1', '');
    const boton = $('mcEntrar');
    ocupado(boton, true, 'Entrando…');
    try {
      pintar(await api('/api/publico/mi-cuenta/ingresar', { usuario: $('mcUsuario').value, password: $('mcClave').value, recordar: $('mcRecordar').checked }));
      $('mcClave').value = '';
      barraSesion();
    } catch (err) {
      mensaje('mcMensaje1', err.message);
    } finally { ocupado(boton, false, 'Entrar'); }
  });

  $('mcIrClave').addEventListener('click', () => {
    $('mcUsuario2').value = $('mcUsuario').value.trim();
    mensaje('mcMensaje2', '');
    paso(2);
    $('mcUsuario2').focus();
  });

  $('mcFormCodigo').addEventListener('submit', async (e) => {
    e.preventDefault();
    mensaje('mcMensaje2', '');
    const boton = $('mcEnviar');
    ocupado(boton, true, 'Enviando…');
    try {
      const r = await api('/api/publico/mi-cuenta/codigo', { usuario: $('mcUsuario2').value });
      usuarioClave = $('mcUsuario2').value.trim();
      $('mcCorreo').textContent = r.correo;
      $('mcVence').textContent = r.vence_minutos || 15;
      ['mcCodigo', 'mcNueva', 'mcNueva2'].forEach(id => { $(id).value = ''; });
      mensaje('mcMensaje3', '');
      paso(3);
      $('mcCodigo').focus();
    } catch (err) {
      mensaje('mcMensaje2', err.message);
    } finally { ocupado(boton, false, 'Enviarme el código'); }
  });

  $('mcFormClave').addEventListener('submit', async (e) => {
    e.preventDefault();
    mensaje('mcMensaje3', '');
    if ($('mcNueva').value !== $('mcNueva2').value) return mensaje('mcMensaje3', 'Las contraseñas no coinciden.');
    const boton = $('mcGuardar');
    ocupado(boton, true, 'Guardando…');
    try {
      pintar(await api('/api/publico/mi-cuenta/clave', { usuario: usuarioClave, codigo: $('mcCodigo').value, password: $('mcNueva').value, recordar: $('mcRecordar2').checked }));
      ['mcCodigo', 'mcNueva', 'mcNueva2'].forEach(id => { $(id).value = ''; });
      paso(1);
      barraSesion();
    } catch (err) {
      mensaje('mcMensaje3', err.message);
    } finally { ocupado(boton, false, 'Guardar y entrar'); }
  });

  document.querySelectorAll('.mcVolver').forEach(b => b.addEventListener('click', () => { paso(1); mensaje('mcMensaje1', ''); }));
  $('mcReenviar').addEventListener('click', () => { $('mcUsuario2').value = usuarioClave; $('mcFormCodigo').requestSubmit(); });
  $('mcSalir').addEventListener('click', async () => {
    await api('/api/publico/mi-cuenta/salir', {}).catch(() => {});
    $('mcPanel').classList.add('d-none');
    $('mcIngreso').classList.remove('d-none');
    paso(1);
    $('mcFormIngresar').reset();
    barraSesion();
  });
  // La barra de arriba muestra el nombre de quien ingresó (script.js)
  function barraSesion() { if (window.GF && GF.pintarSesion) GF.pintarSesion(); }

  // ---------- Eliminar mi cuenta (30 días desactivada; si vuelve a ingresar antes, la recupera) ----------
  let ultimoResumen = null;
  const fechaDMA = (t) => String(t || '').slice(0, 10).split('-').reverse().join('/');
  $('mcEliminarAbrir').addEventListener('click', () => {
    $('mcEliminarForm').reset();
    mensaje('mcEliminarMensaje', '');
    const m = ultimoResumen && ultimoResumen.membresia && ultimoResumen.membresia.situacion !== 'Vencida' ? ultimoResumen.membresia : null;
    $('mcEliminarMembresia').textContent = m ? `Tienes ${m.plan} hasta el ${fechaDMA(m.vence)}: al borrarse la cuenta se pierde, sin devolución.` : '';
    $('mcEliminarMembresia').classList.toggle('d-none', !m);
    bootstrap.Modal.getOrCreateInstance($('mcEliminar')).show();
  });
  $('mcEliminarForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('mcEliminarPalabra').value.trim().toUpperCase() !== 'ELIMINAR') return mensaje('mcEliminarMensaje', 'Escribe ELIMINAR para confirmar.');
    const boton = $('mcEliminarBoton');
    ocupado(boton, true, 'Eliminando…');
    try {
      const r = await api('/api/publico/mi-cuenta/eliminar', { password: $('mcEliminarClave').value, confirmacion: 'ELIMINAR' });
      bootstrap.Modal.getOrCreateInstance($('mcEliminar')).hide();
      $('mcPanel').classList.add('d-none');
      $('mcIngreso').classList.remove('d-none');
      paso(1);
      $('mcFormIngresar').reset();
      barraSesion();
      mensaje('mcMensaje1', r.tipo === 'apoderado'
        ? 'Se eliminó tu acceso a Mi cuenta. Las cuentas de las menores a tu cargo siguen en el gimnasio; para eliminarlas, acércate a recepción.'
        : `Tu cuenta quedó desactivada y se borrará el ${fechaDMA(r.se_borra_el)}. Si cambias de opinión, vuelve a ingresar antes de esa fecha y la recuperas.`, 'ok');
    } catch (e) {
      mensaje('mcEliminarMensaje', e.message);
    } finally { ocupado(boton, false, 'Eliminar'); }
  });

  // ---------- Pestañas (diseño del prototipo): Membresía, Datos, Rutina, Mi progreso, Clases, Asistencias, Pagos, Mis pedidos ----------
  // La pestaña elegida se recuerda en esta pestaña del navegador (si recarga, vuelve a la misma).
  const leerTab = () => { try { return sessionStorage.getItem('gf_mc_tab') || 'membresia'; } catch (e) { return 'membresia'; } };
  let tabActual = leerTab();
  function irTab(t, guardar = true) {
    const boton = document.querySelector(`#mcTabs [data-tab="${t}"]`);
    if (!boton || boton.classList.contains('d-none')) t = 'membresia';
    tabActual = t;
    if (guardar) { try { sessionStorage.setItem('gf_mc_tab', t); } catch (e) { /* sin almacenamiento */ } }
    document.querySelectorAll('#mcTabs [data-tab]').forEach(b => { const si = b.dataset.tab === t; b.classList.toggle('activa', si); b.setAttribute('aria-selected', si); });
    document.querySelectorAll('#mcPanel [data-seccion]').forEach(sec => { sec.hidden = sec.dataset.seccion !== t; });
    // Un mapa que se dibujó escondido necesita volver a medirse al mostrarse
    if (t === 'pedidos') setTimeout(() => seguidores.forEach(x => { x.ajustar(); }), 50);
  }
  $('mcTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) { irTab(b.dataset.tab); b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }
  });
  irTab(tabActual, false); // "Mis pedidos" aparece cuando cargan sus pedidos: ahí se vuelve a ella si era la elegida

  // ---------- Panel ----------
  const SITUACION = { 'Vigente': 'ok', 'Por vencer': 'aviso', 'Congelada': 'info', 'Vencida': 'mal' };
  function pintar(d) {
    // Cuenta que se está viendo (al ingresar, al cambiar de cuenta o al actualizarse) y sus clases de la semana
    actual = d.id;
    ultimoResumen = d; // para avisar de su membresía al eliminar la cuenta
    // Había pedido eliminar su cuenta y volvió antes de los 30 días: la recuperó
    if (d.cuenta_recuperada && !$('mcRecuperada')) {
      const aviso = document.createElement('div');
      aviso.id = 'mcRecuperada';
      aviso.className = 'alert alert-success alert-dismissible fade show';
      aviso.setAttribute('role', 'status');
      aviso.innerHTML = '<b>¡Bienvenida de vuelta!</b> Recuperaste tu cuenta: ya no se eliminará. Todo sigue como lo dejaste.<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Cerrar"></button>';
      $('mcPanel').prepend(aviso);
    }
    cargarClases();
    cargarProgreso();
    $('mcIngreso').classList.add('d-none');
    $('mcPanel').classList.remove('d-none');
    const cuenta = (d.cuentas || []).find(x => x.id === d.id);
    $('mcSaludo').textContent = cuenta && cuenta.menor ? 'Cuenta de ' : '¡Hola, ';
    $('mcNombre').textContent = d.nombre.split(' ')[0];
    $('mcCierre').textContent = cuenta && cuenta.menor ? '' : '!';
    $('mcIniciales').textContent = (d.nombre.trim()[0] || '?').toUpperCase();
    const mem = d.membresia;
    $('mcSubtitulo').textContent = mem ? `${mem.plan} · ${mem.situacion === 'Vencida' ? 'venció' : 'vence'} el ${fecha(mem.vence)}` : 'Aún no tienes una membresía';
    // Varias cuentas (apoderado): botones para pasar de una a otra
    $('mcCuentas').classList.toggle('d-none', !(d.cuentas && d.cuentas.length > 1));
    $('mcCuentas').innerHTML = '<span class="mc-sub fw-bold">Ver la cuenta de:</span>' + (d.cuentas || []).map(x => `<button type="button" class="mc-cuenta${x.id === d.id ? ' activa' : ''}" data-id="${x.id}"><i class="bi ${x.menor ? 'bi-emoji-smile' : 'bi-person'}"></i> ${esc(x.nombre.split(' ')[0])}</button>`).join('');

    const m = d.membresia;
    pintarMembresia(m, d);
    const r = d.rutina;
    $('mcRutina').innerHTML = !r
      ? '<p class="mc-vacio">Aún no tienes una rutina asignada. Pídela al equipo de entrenamiento en el gimnasio.</p>'
      : `<h3>${esc(r.nombre)}</h3>${r.entrenador ? `<p class="mc-sub mb-1"><i class="bi bi-person-check"></i> Te la armó ${r.entrenador.genero === 'Masculino' ? 'tu entrenador' : 'tu entrenadora'} ${esc(r.entrenador.nombre)}</p>` : ''}
        <p class="mc-sub">${esc(r.dias_semana || '')}${r.enfoque ? ' · ' + esc(r.enfoque) : ''} · desde el ${fecha(r.desde)}${r.vence && !r.vencida ? ` · <strong>vigente hasta el ${fecha(r.vence)}</strong>` : ''}</p>
        ${r.vencida ? `<p class="mc-aviso-vence"><i class="bi bi-hourglass-bottom"></i> Tu rutina venció el ${fecha(r.vence)}. Pídele ${quienRutina(r)} una nueva para seguir avanzando.</p>` : ''}
        ${r.indicaciones ? `<p class="mc-nota"><i class="bi bi-chat-heart"></i> ${esc(r.indicaciones)}</p>` : ''}
        ${r.dias ? `<div class="mc-dias-rutina">${r.dias.map(dia => `
          <details class="mc-dia"><summary>${esc(dia.dia)}</summary>
            ${dia.musculos.map(mu => `<p><strong>${esc(mu.nombre)}:</strong> ${mu.ejercicios.map(ej => `<button type="button" class="mc-ejercicio" data-ejercicio="${esc(ej)}"><i class="bi bi-play-circle"></i> ${esc(ej)}</button>`).join(' ')}</p>`).join('')}
          </details>`).join('')}</div>` : `<p class="mc-texto">${esc(r.texto || '')}</p>`}`;

    $('mcAsistMes').textContent = d.asistencias_mes;
    paginaAsist = 1;
    cargarAsistencias();

    pagina = 1;
    cargarPagos();
    cargarPedidos();
    cargarComunidad();
    cargarCiclo();

    const ap = d.apoderado;
    const fila = (icono, k, v, clase = '') => `<div class="mc-dato"><i class="bi ${icono}"></i><span>${k}</span><b class="${clase}">${v}</b></div>`;
    $('mcDatos').innerHTML = fila('bi-person', 'Nombre completo', esc(d.nombre)) + fila('bi-credit-card-2-front', 'DNI', esc(d.documento || '-')) + (ap
      ? fila('bi-people', 'Apoderado', `${esc(ap.nombre)} (${esc((ap.parentesco || '').toLowerCase())})`) + fila('bi-envelope', 'Correo', esc(ap.correo || '-')) +
        fila('bi-camera', 'Aviso con foto en cada ingreso', ap.aviso_ingreso ? 'Activado' : 'No activado', ap.aviso_ingreso ? 'ok' : '')
      : fila('bi-envelope', 'Correo', esc(d.correo || '-')) + fila('bi-phone', 'Celular', esc(d.celular || '-'))) +
      fila('bi-person-bounding-box', 'Ingreso con rostro o huella', d.biometria ? 'Autorizado' : 'No autorizado', d.biometria ? 'ok' : '') +
      (ap ? '<p class="mc-sub mt-3 mb-0">Los datos de contacto son los de tu apoderado. Para cambiarlos, o si tu nombre o DNI están mal, acércate a recepción.</p>'
        : `<button type="button" class="mc-renovar-suave mc-editar-datos" data-editar-datos><i class="bi bi-pencil"></i> Cambiar mi correo o celular</button>
           <p class="mc-sub mt-2 mb-0">Tu nombre y tu DNI solo se corrigen en recepción.</p>`);
  }

  // Tarjeta oscura de la membresía (con el logo, días restantes y barra) y al lado sus beneficios y cómo entra
  const ETIQUETA_SITUACION = { 'Vigente': 'ok', 'Por vencer': 'aviso', 'Congelada': 'info', 'Vencida': 'mal' };
  function pintarMembresia(m, d) {
    if (!m) {
      $('mcMembresia').innerHTML = `<div class="mc-memb">
          <div class="mc-memb-top"><img src="/img/logo-web.png" alt="" class="mc-memb-logo"></div>
          <div><span class="mc-memb-k">Membresía</span><b class="mc-memb-plan">Aún no tienes una</b><span class="mc-memb-fechas">Elige la que más te guste y paga en línea.</span></div>
          <button type="button" class="mc-memb-boton" data-renovar><i class="bi bi-gem"></i>Elegir mi membresía</button>
        </div>`;
    } else {
      const vencida = m.situacion === 'Vencida';
      const dias = vencida ? 0 : Number(m.dias_restantes) || 0;
      const total = Math.max(1, Math.round((new Date(String(m.vence).slice(0, 10)) - new Date(String(m.desde).slice(0, 10))) / 86400000));
      const pct = Math.max(0, Math.min(100, Math.round(dias / total * 100)));
      $('mcMembresia').innerHTML = `<div class="mc-memb">
          <div class="mc-memb-top"><img src="/img/logo-web.png" alt="" class="mc-memb-logo"><span class="mc-memb-estado ${ETIQUETA_SITUACION[m.situacion] || ''}">${esc(m.situacion)}</span></div>
          <div class="mc-memb-medio">
            <div class="mc-memb-info"><span class="mc-memb-k">Membresía</span><b class="mc-memb-plan">${esc(m.plan)}</b><span class="mc-memb-fechas">Del ${fecha(m.desde)} al <b>${fecha(m.vence)}</b></span></div>
            <div class="mc-memb-dias"><b>${dias}</b><span>día${dias === 1 ? '' : 's'} restante${dias === 1 ? '' : 's'}</span></div>
          </div>
          <div class="mc-memb-barra" role="progressbar" aria-label="Días que le quedan" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
          ${m.congelamiento ? `<span class="mc-memb-fechas"><i class="bi bi-snow"></i> Congelada del ${fecha(m.congelamiento.desde)} al ${fecha(m.congelamiento.hasta)}</span>` : ''}
          <button type="button" class="mc-memb-boton" data-renovar><i class="bi bi-arrow-repeat"></i>Renovar mi membresía</button>
          <span class="mc-memb-nota">Paga en línea con tarjeta o Yape${vencida ? '' : ': empieza al terminar la actual, no pierdes días'}.</span>
        </div>`;
    }
    const ben = (m && m.beneficios) || [];
    $('mcMembExtra').innerHTML = `
      ${ben.length ? `<details class="mc-beneficios" open><summary><i class="bi bi-stars"></i> Tus beneficios (${ben.length})</summary>
        <ul>${ben.map(b => `<li><i class="bi bi-check-circle-fill"></i>${esc(b)}</li>`).join('')}</ul></details>`
        : '<p class="mc-vacio"><i class="bi bi-stars"></i> Aquí verás los beneficios de tu membresía.</p>'}
      <div class="mc-acceso"><i class="bi ${d.biometria ? 'bi-person-bounding-box' : 'bi-credit-card-2-front'}"></i>${d.biometria ? 'Entras con tu rostro o tu huella.' : 'Entras con tu DNI en recepción.'} Este mes: <b>${Number(d.asistencias_mes) || 0}</b> ingreso${Number(d.asistencias_mes) === 1 ? '' : 's'}.</div>`;
  }

  // ---------- Cambiar su correo y su celular (el nombre y el DNI solo en recepción) ----------
  // Si cambia el correo, le llega un código al correo nuevo para confirmar que es suyo (con él entra a Mi cuenta).
  async function editarDatos() {
    if (!window.Swal || !ultimoResumen) return;
    const d = ultimoResumen;
    const colores = { confirmButtonColor: '#AD5577', cancelButtonColor: '#6c757d' };
    const f = await Swal.fire({
      title: 'Cambiar mis datos', ...colores, showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar', focusConfirm: false,
      html: `<div class="text-start">
        <label class="form-label fw-bold small mb-1" for="mcEdCorreo">Correo</label>
        <input id="mcEdCorreo" type="email" class="form-control mb-1" maxlength="100" autocomplete="email" value="${esc(d.correo || '')}">
        <small class="mc-sub d-block mb-3">Con este correo entras a Mi cuenta y recuperas tu contraseña. Si lo cambias, te enviaremos un código para confirmarlo.</small>
        <label class="form-label fw-bold small mb-1" for="mcEdCelular">Celular</label>
        <input id="mcEdCelular" class="form-control" inputmode="numeric" maxlength="9" autocomplete="tel" value="${esc(d.celular || '')}">
      </div>`,
      didOpen: () => { const c = document.getElementById('mcEdCelular'); c.addEventListener('input', () => { c.value = c.value.replace(/\D/g, '').slice(0, 9); }); },
      preConfirm: () => {
        const correo = document.getElementById('mcEdCorreo').value.trim().toLowerCase();
        const telefono = document.getElementById('mcEdCelular').value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) { Swal.showValidationMessage('Escribe un correo válido'); return false; }
        if (!/^9\d{8}$/.test(telefono)) { Swal.showValidationMessage('El celular debe tener 9 números y empezar con 9'); return false; }
        return { correo, telefono };
      }
    });
    if (!f.isConfirmed) return;
    const { correo, telefono } = f.value;
    let verificacion;
    if (correo !== String(d.correo || '').toLowerCase()) {
      try { await api('/api/publico/correo/codigo', { correo }); } catch (e) { Swal.fire({ icon: 'error', title: 'No se pudo enviar el código', text: e.message, ...colores }); return; }
      const c = await Swal.fire({
        title: 'Revisa tu correo', ...colores, showCancelButton: true, confirmButtonText: 'Confirmar', cancelButtonText: 'Cancelar', showLoaderOnConfirm: true,
        html: `Enviamos un código de 6 números a <b>${esc(correo)}</b>. Escríbelo aquí:`,
        input: 'text', inputAttributes: { inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', 'aria-label': 'Código' },
        preConfirm: async (codigo) => {
          try { return (await api('/api/publico/correo/verificar', { correo, codigo })).verificacion; }
          catch (e) { Swal.showValidationMessage(esc(e.message)); return false; }
        }
      });
      if (!c.isConfirmed) return;
      verificacion = c.value;
    }
    try {
      const r = await api('/api/publico/mi-cuenta/datos', { cliente_id: actual, correo, telefono, verificacion });
      Swal.fire({ icon: 'success', title: r.cambios.length ? 'Datos actualizados' : 'Sin cambios', ...colores, timer: 2200, showConfirmButton: false });
      cargar(actual).catch(() => {});
    } catch (e) { Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: e.message, ...colores }); }
  }
  $('mcDatos').addEventListener('click', (e) => { if (e.target.closest('[data-editar-datos]')) editarDatos(); });

  // ---------- Historial de pagos con váucher en PDF (10 por página) ----------
  let pagina = 1;
  const ESTADO_PAGO = { Cancelado: '<span class="mc-etiqueta mal">Anulado</span>', Pendiente: '<span class="mc-etiqueta aviso">En revisión</span>' };
  // ---------- Asistencias: filtro por periodo y de 7 en 7 con Anteriores / Siguientes (como los pagos) ----------
  const PERIODOS = [['semana', 'Esta semana'], ['mes', 'Este mes'], ['mes_pasado', 'Mes pasado'], ['todo', 'Todas']];
  const VACIO = { semana: 'Esta semana todavía no hay asistencias.', mes: 'Este mes todavía no hay asistencias.', mes_pasado: 'El mes pasado no hubo asistencias.', todo: 'Todavía no hay asistencias registradas.' };
  let periodoAsist = 'mes';
  let paginaAsist = 1;
  const POR_PAGINA_ASIST = 7;
  const filaAsistencia = (a) => `<li><span>${fecha(a.fecha)} · ${esc(a.fecha.slice(11))}${a.salida ? ` – ${esc(a.salida)}` : ''}</span>${a.estado === 'Ingreso Exitoso' ? '<i class="bi bi-check-circle-fill ok"></i>' : '<span class="mc-etiqueta mal">Denegado</span>'}</li>`;
  async function cargarAsistencias() {
    const caja = $('mcAsistencias');
    try {
      const h = await api(`/api/publico/mi-cuenta/asistencias?cliente=${encodeURIComponent(actual)}&periodo=${periodoAsist}&desde=${(paginaAsist - 1) * POR_PAGINA_ASIST}&cantidad=${POR_PAGINA_ASIST}`);
      const asistencias = h.asistencias;
      const paginas = Math.max(1, Math.ceil(h.total / POR_PAGINA_ASIST));
      const nombre = (PERIODOS.find(p => p[0] === h.periodo) || [, ''])[1].toLowerCase();
      caja.innerHTML = `<div class="mc-filtros" role="group" aria-label="Ver asistencias de">${PERIODOS.map(([v, t]) =>
          `<button type="button" class="mc-filtro${v === h.periodo ? ' activo' : ''}" data-periodo="${v}" aria-pressed="${v === h.periodo}">${t}</button>`).join('')}</div>
        ${asistencias.length
          ? `<p class="mc-sub mb-1">${h.ingresos} ingreso${h.ingresos === 1 ? '' : 's'} · ${esc(nombre)}</p><ul class="mc-lista">${asistencias.map(filaAsistencia).join('')}</ul>`
          : `<p class="mc-vacio">${VACIO[h.periodo]}</p>`}
        ${paginas > 1 ? `<div class="mc-paginas">
          <button type="button" class="mc-clase-btn cancelar" data-pagina-asist="${paginaAsist - 1}" ${paginaAsist <= 1 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i> Anteriores</button>
          <span class="mc-sub">Página ${paginaAsist} de ${paginas}</span>
          <button type="button" class="mc-clase-btn cancelar" data-pagina-asist="${paginaAsist + 1}" ${paginaAsist >= paginas ? 'disabled' : ''}>Siguientes <i class="bi bi-chevron-right"></i></button>
        </div>` : ''}`;
    } catch (err) { caja.innerHTML = `<p class="mc-vacio">${esc(err.message)}</p>`; }
  }
  $('mcAsistencias').addEventListener('click', (e) => {
    const f = e.target.closest('[data-periodo]');
    if (f) { periodoAsist = f.dataset.periodo; paginaAsist = 1; cargarAsistencias(); return; }
    const b = e.target.closest('[data-pagina-asist]');
    if (b && !b.disabled) { paginaAsist = Number(b.dataset.paginaAsist); cargarAsistencias(); }
  });

  async function cargarPagos() {
    const caja = $('mcPagos');
    try {
      const h = await api(`/api/publico/mi-cuenta/pagos?cliente=${encodeURIComponent(actual)}&pagina=${pagina}`);
      if (!h.total) { caja.innerHTML = '<p class="mc-vacio">Aún no hay pagos registrados.</p>'; return; }
      caja.innerHTML = `<ul class="mc-lista mc-pagos">${h.pagos.map(p => `<li>
          <span>${fecha(p.fecha)} · ${esc(p.concepto)}<small>${esc(p.metodo_pago)}${p.canal === 'En línea' ? ' (en línea)' : ''}${p.comprobante ? ' · ' + esc(p.comprobante) : ''} ${ESTADO_PAGO[p.estado] || ''}</small></span>
          <span class="mc-pago-fin"><strong class="${p.estado === 'Cancelado' ? 'anulado' : ''}">${soles(p.monto)}</strong>
          ${p.voucher ? `<a class="mc-voucher" href="/api/publico/mi-cuenta/pagos/${p.id}/voucher?cliente=${encodeURIComponent(actual)}" download><i class="bi bi-download"></i> Váucher</a>` : ''}</span>
        </li>`).join('')}</ul>
        ${h.paginas > 1 ? `<div class="mc-paginas">
          <button type="button" class="mc-clase-btn cancelar" data-pagina="${h.pagina - 1}" ${h.pagina <= 1 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i> Anteriores</button>
          <span class="mc-sub">Página ${h.pagina} de ${h.paginas} · ${h.total} pagos</span>
          <button type="button" class="mc-clase-btn cancelar" data-pagina="${h.pagina + 1}" ${h.pagina >= h.paginas ? 'disabled' : ''}>Siguientes <i class="bi bi-chevron-right"></i></button>
        </div>` : ''}`;
    } catch (err) { caja.innerHTML = `<p class="mc-vacio">${esc(err.message)}</p>`; }
  }
  $('mcPagos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pagina]');
    if (!b || b.disabled) return;
    pagina = Number(b.dataset.pagina);
    cargarPagos();
  });

  // ---------- Pedidos de la tienda con su seguimiento (recojo o delivery) ----------
  // Delivery: Por enviar -> En camino -> Entregado. Recojo: Por recoger -> Entregado. En tiempo real (área "cuentas").
  // Mientras va "En camino" se ve el mapa con el repartidor moviéndose en vivo (mapaDelivery.js, WebSocket "/delivery").
  const TEXTO_PASO = { 'Por recoger': 'Listo para recoger', 'Por enviar': 'Preparando', 'En camino': 'En camino', Entregado: 'Entregado' };
  const seguidores = new Map(); // venta_id -> mapa en vivo abierto
  let firmaPedidos = ''; // los avisos en tiempo real llegan por cualquier cambio: si sus pedidos no cambiaron, no se toca nada
  function cerrarSeguidores() { seguidores.forEach(s => s.cerrar()); seguidores.clear(); firmaPedidos = ''; }
  // "En vivo" solo si la última ubicación es de hace menos de 90 s; si no, hace cuánto fue
  const hora = (d) => d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  function textoVivo(en) {
    const d = new Date(en);
    if (isNaN(d)) return 'Esperando su ubicación…';
    const seg = (Date.now() - d.getTime()) / 1000;
    if (seg < 90) return `En vivo · ${hora(d)}`;
    const min = Math.round(seg / 60);
    return `Última ubicación hace ${min < 60 ? `${min} min` : `más de ${Math.floor(min / 60)} h`} (${hora(d)}). Puede estar sin señal.`;
  }
  const enCamino = (p) => p.tipo_entrega === 'Delivery' && p.entrega === 'En camino';
  // Los mapas de pedidos que siguen "En camino" se conservan tal cual (zoom, conexión en vivo); solo se cierran los
  // que ya llegaron y se abren los que recién salieron
  function abrirMapas(pedidos) {
    const siguen = new Set(pedidos.filter(enCamino).map(p => p.id));
    seguidores.forEach((s, id) => { if (!siguen.has(id)) { s.cerrar(); seguidores.delete(id); } });
    if (!window.GFMapa) return;
    pedidos.filter(enCamino).forEach(p => {
      if (seguidores.has(p.id)) { const s = seguidores.get(p.id); s.ajustar(); s.refrescar(); return; }
      const caja = $(`mcMapa${Number(p.id)}`);
      if (!caja) return;
      seguidores.set(p.id, window.GFMapa.seguir(caja, p.id, (s) => {
        const quien = $(`mcRep${Number(p.id)}`);
        if (!quien) return;
        if (s.repartidor) {
          const r = s.repartidor;
          quien.innerHTML = `${r.tiene_foto ? `<img class="mc-rep-foto" src="/api/publico/mi-cuenta/repartidor/${Number(r.id)}/foto?v=${Number(r.foto_version) || 0}" alt="">` : '<i class="bi bi-person-circle mc-rep-foto"></i>'}
            <span><strong>${esc(r.nombre)}</strong> te lo lleva · ${esc(r.vehiculo)}${r.placa ? ' ' + esc(r.placa) : ''}<br><small class="mc-sub" data-vivo>${s.ubicacion ? esc(textoVivo(s.ubicacion.en)) : 'Esperando su ubicación…'}</small></span>`;
        }
        else if (s.entrega && !s.error) {
          // "Enviar con otra persona" (mototaxi, aplicativo): no hay repartidor del gimnasio que comparta su ubicación
          quien.innerHTML = `<i class="bi bi-truck mc-rep-foto"></i><span><strong>${esc(p.repartidor || 'Otra persona')}</strong> te lo lleva<br><small class="mc-sub">No tenemos su ubicación en vivo: en el mapa ves tu punto de entrega.</small></span>`;
        }
        if (s.en_vivo) { const v = quien.querySelector('[data-vivo]'); if (v) v.textContent = textoVivo(s.en_vivo); }
      }));
    });
  }
  // WhatsApp o teléfono del gimnasio (Gestión de Tienda) para dudas de un pedido que todavía no llega
  let contactoP = null;
  const contactoGimnasio = () => (contactoP = contactoP || api('/api/config_web').then(c => {
    const tel = String(c.telefono || '').replace(/[^\d+ ]/g, '').trim();
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com|whatsapp\.com)\//.test(c.whatsapp || '')) return { href: c.whatsapp, texto: 'Escríbenos por WhatsApp', icono: 'bi-whatsapp', nueva: true };
    if (tel.replace(/\D/g, '').length >= 6) return { href: 'tel:' + tel.replace(/[^\d+]/g, ''), texto: `Llámanos al ${tel}`, icono: 'bi-telephone' };
    return null;
  }).catch(() => null));
  // Retos y amigas: su racha (semanas seguidas con N visitas), los retos con su avance, sus cupones para canjear en
  // recepción y su código de "Trae a tu amiga" para compartir
  async function cargarComunidad() {
    const caja = $('mcComunidad');
    if (!caja) return;
    let d;
    try { d = await api(`/api/publico/mi-cuenta/comunidad?cliente=${encodeURIComponent(actual)}`); } catch (e) { caja.innerHTML = `<div class="mc-tarjeta"><p class="text-danger mb-0">${esc(e.message)}</p></div>`; return; }
    const r = d.racha;
    const cupones = d.cupones.filter(c => c.estado === 'Disponible' && !c.vencido);
    const a = d.amigas || {};
    caja.innerHTML = `
      <div class="row g-3">
        <div class="col-md-6"><div class="mc-tarjeta mc-racha">
          <h4><i class="bi bi-fire"></i>Tu racha</h4>
          <div class="mc-racha-n"><span>${r.semanas}</span> ${r.semanas === 1 ? 'semana' : 'semanas'} seguidas</div>
          <p class="mc-sub mb-1">Esta semana: <b>${r.esta_semana} de ${r.meta_semana}</b> visitas${r.esta_semana >= r.meta_semana ? ' ✔' : ''}. Tu mejor racha: ${r.mejor} ${r.mejor === 1 ? 'semana' : 'semanas'}.</p>
          <p class="mc-sub mb-0">Cuenta cada semana en que vienes ${r.meta_semana} veces o más. Descansar entre días no la corta.</p>
        </div></div>
        <div class="col-md-6"><div class="mc-tarjeta">
          <h4><i class="bi bi-gift"></i>Mis premios</h4>
          ${cupones.length ? cupones.map(c => `<div class="mc-cupon"><div><b>${esc(c.premio)}</b><div class="mc-sub">${esc(c.reto)}${c.vence ? ` · canjéalo hasta el ${fecha(c.vence)}` : ''}</div></div><code>${esc(c.codigo)}</code></div>`).join('')
            : '<p class="mc-sub mb-0">Cumple un reto y aquí aparece tu cupón. Muéstralo en recepción para recibir tu premio.</p>'}
        </div></div>
        ${d.retos.length ? `<div class="col-12"><div class="mc-tarjeta"><h4><i class="bi bi-trophy"></i>Retos</h4>
          ${d.retos.map(x => `<div class="mc-reto"><div class="d-flex justify-content-between gap-2"><b>${esc(x.nombre)}</b><span class="mc-sub">${x.valor}/${x.meta}</span></div>
            <div class="mc-reto-barra"><div style="width:${Math.round(x.valor * 100 / x.meta)}%"></div></div>
            <div class="mc-sub">Premio: ${esc(x.premio)}${x.cumplido ? ' · <b class="text-success">¡Logrado!</b>' : ''}</div></div>`).join('')}
        </div></div>` : ''}
        ${a.activo ? `<div class="col-12"><div class="mc-tarjeta mc-amigas">
          <h4><i class="bi bi-heart"></i>Trae a tu amiga</h4>
          <p class="mb-2">Si una amiga se inscribe con tu código, <b>tú ganas ${a.dias_invita} días</b> y <b>ella empieza con ${a.dias_amiga} días extra</b>.</p>
          <div class="mc-codigo-amiga"><code>${esc(a.codigo)}</code>
            <a class="btn btn-sm mc-btn-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`¡Entrena conmigo en GIRL FIT! Inscríbete con mi código ${a.codigo} y empiezas con ${a.dias_amiga} días gratis: ${a.enlace}`)}"><i class="bi bi-whatsapp"></i> Compartir</a>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-copiar="${esc(a.enlace)}"><i class="bi bi-link-45deg"></i> Copiar enlace</button></div>
          <p class="mc-sub mt-2 mb-0">${a.amigas.length ? `Invitaste a ${a.amigas.length}: ${a.amigas.map(x => esc(x.nombre)).join(', ')} · ganaste ${a.dias_ganados} días` : 'Todavía no invitas a nadie.'}${a.dias_a_favor ? ` · tienes <b>${a.dias_a_favor} días a favor</b> para tu próxima membresía` : ''}</p>
        </div></div>` : ''}
      </div>`;
    const copiar = caja.querySelector('[data-copiar]');
    if (copiar) copiar.addEventListener('click', async () => { try { await navigator.clipboard.writeText(copiar.dataset.copiar); copiar.innerHTML = '<i class="bi bi-check2"></i> Copiado'; } catch (e) { /* sin portapapeles */ } });
  }
  async function cargarPedidos() {
    const tarjeta = $('mcPedidosTarjeta');
    try {
      const pedidos = await api(`/api/publico/mi-cuenta/pedidos?cliente=${encodeURIComponent(actual)}`);
      tarjeta.classList.toggle('d-none', !pedidos.length);
      pestanaPedidos(pedidos);
      if (!pedidos.length) { cerrarSeguidores(); $('mcPedidos').innerHTML = ''; return; }
      const contacto = await contactoGimnasio();
      const firma = JSON.stringify([pedidos, contacto]);
      if (firma === firmaPedidos) return;
      firmaPedidos = firma;
      // Guarda los mapas abiertos antes de redibujar, para volver a ponerlos en su lugar
      const abiertos = new Map();
      seguidores.forEach((s, id) => abiertos.set(id, [$(`mcRep${id}`), $(`mcMapa${id}`)]));
      $('mcPedidos').innerHTML = pedidos.map(p => {
        const actualPaso = p.pasos.indexOf(p.entrega);
        const texto = (paso) => (paso === 'Por enviar' && p.listo ? 'Listo, sale pronto' : TEXTO_PASO[paso] || paso);
        const pasos = p.pasos.map((paso, i) => `<li class="mc-paso${i < actualPaso ? ' hecho' : ''}${i === actualPaso ? ' actual' : ''}"><span class="mc-paso-punto">${i <= actualPaso ? '<i class="bi bi-check-lg"></i>' : i + 1}</span>${esc(texto(paso))}</li>`).join('');
        const enVivo = p.tipo_entrega === 'Delivery' && p.entrega === 'En camino'
          ? `<div class="mc-rep" id="mcRep${Number(p.id)}"></div><div class="gf-mapa-web alto mt-2" id="mcMapa${Number(p.id)}" role="region" aria-label="Mapa de tu pedido"></div>` : '';
        const detalle = p.tipo_entrega === 'Delivery'
          ? `<i class="bi bi-geo-alt"></i> ${esc(p.direccion_envio || '')}, ${esc(p.distrito_envio || '')}${p.entrega === 'En camino' && p.repartidor ? ` · lo lleva ${esc(p.repartidor)}` : ''}`
          : '<i class="bi bi-shop"></i> Recógelo en recepción con tu DNI';
        const pago = p.contraentrega && p.estado_pago === 'Pendiente' ? `<span class="mc-etiqueta aviso">Pagas ${soles(p.total)} al recibir${p.vuelto > 0 ? ` · con ${soles(p.paga_con)} (vuelto ${soles(p.vuelto)})` : ''}</span>` : '';
        return `<div class="mc-pedido" data-pedido="${Number(p.id)}">
          <div class="d-flex justify-content-between flex-wrap gap-2"><strong>${esc(p.comprobante || 'Pedido')} · ${fecha(p.fecha)}</strong><span>${soles(p.total)}${p.costo_envio > 0 ? ` <small class="mc-sub">(envío ${soles(p.costo_envio)})</small>` : ''}</span></div>
          <p class="mc-sub mb-1">${esc(p.productos || '')}</p>
          <ol class="mc-pasos">${pasos}</ol>
          <p class="mc-sub mb-0">${detalle} ${pago}</p>
          ${contacto && p.entrega !== 'Entregado' ? `<p class="mc-sub mb-0 mt-1">¿Dudas con tu pedido? <a href="${esc(contacto.href)}"${contacto.nueva ? ' target="_blank" rel="noopener"' : ''}><i class="bi ${contacto.icono}"></i> ${esc(contacto.texto)}</a></p>` : ''}
          ${p.cancelable ? `<div class="mc-cancelar-pedido mt-2" data-cancelar-pedido="${Number(p.id)}"><button type="button" class="btn btn-sm btn-outline-secondary" data-paso="preguntar">Cancelar pedido</button></div>` : ''}
          ${p.con_foto && p.entrega === 'Entregado' ? `<details class="mc-foto-entrega mt-2"><summary class="mc-sub"><i class="bi bi-camera"></i> Ver la foto de la entrega</summary><img src="/api/publico/mi-cuenta/pedidos/${Number(p.id)}/foto-entrega" alt="Foto de la entrega de tu pedido" loading="lazy" class="img-fluid rounded mt-2" style="max-height:320px"></details>` : ''}
          ${enVivo}
        </div>`;
      }).join('');
      abiertos.forEach(([rep, mapa], id) => {
        const nuevoRep = $(`mcRep${id}`), nuevoMapa = $(`mcMapa${id}`);
        if (rep && nuevoRep) nuevoRep.replaceWith(rep);
        if (mapa && nuevoMapa) nuevoMapa.replaceWith(mapa);
      });
      abrirMapas(pedidos);
    } catch (err) { tarjeta.classList.add('d-none'); pestanaPedidos([]); }
  }
  // La pestaña "Mis pedidos" solo aparece si tiene pedidos; el número cuenta los que todavía no le llegan
  function pestanaPedidos(pedidos) {
    const b = document.querySelector('#mcTabs [data-tab="pedidos"]');
    b.classList.toggle('d-none', !pedidos.length);
    const activos = pedidos.filter(p => p.entrega !== 'Entregado').length;
    $('mcPedidosN').textContent = activos;
    $('mcPedidosN').classList.toggle('d-none', !activos);
    if (!pedidos.length && tabActual === 'pedidos') irTab('membresia', false);
    else if (pedidos.length && leerTab() === 'pedidos' && tabActual !== 'pedidos') irTab('pedidos');
  }

  // Cancelar un pedido por pagar al recibir mientras se prepara: primero pregunta, luego cancela
  $('mcPedidos').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cancelar-pedido] button');
    if (!b) return;
    const caja = b.closest('[data-cancelar-pedido]');
    if (b.dataset.paso === 'preguntar') {
      caja.innerHTML = `<span class="mc-sub me-2">¿Cancelar este pedido?</span><button type="button" class="btn btn-sm btn-danger me-1" data-paso="si">Sí, cancelar</button><button type="button" class="btn btn-sm btn-outline-secondary" data-paso="no">No</button>`;
      return;
    }
    if (b.dataset.paso === 'no') { caja.innerHTML = '<button type="button" class="btn btn-sm btn-outline-secondary" data-paso="preguntar">Cancelar pedido</button>'; return; }
    caja.querySelectorAll('button').forEach(x => { x.disabled = true; });
    try {
      await api(`/api/publico/mi-cuenta/pedidos/${Number(caja.dataset.cancelarPedido)}/cancelar`, {});
      caja.innerHTML = '<span class="mc-etiqueta ok">Pedido cancelado</span>';
      setTimeout(cargarPedidos, 1500);
    } catch (err) {
      caja.innerHTML = `<span class="mc-sub text-danger">${esc(err.message)}</span>`;
      setTimeout(cargarPedidos, 4000);
    }
  });

  // ---------- Renovar en línea desde Mi cuenta (sin ir al gimnasio) ----------
  // Elige la membresía, ve desde cuándo empieza y paga con tarjeta o Yape (Mercado Pago, pagoOnline.js). El cobro y el
  // registro son los mismos de la página Membresías; la sesión de Mi cuenta reemplaza al DNI y el celular.
  const diaSiguiente = (f) => { const d = new Date(String(f).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }; // fecha AAAA-MM-DD + 1 día
  async function renovarEnLinea() {
    if (!window.Swal || !window.PagoOnline) return;
    const m = ultimoResumen && ultimoResumen.membresia;
    let planes;
    try { planes = await api('/api/publico/planes'); } catch (e) { Swal.fire('No se pudo cargar', e.message, 'error'); return; }
    if (!planes.length) { Swal.fire('Sin membresías', 'Por ahora no hay membresías disponibles en línea. Acércate a recepción.', 'info'); return; }
    const precio = (p) => Number(p.precio); // ya viene con la oferta aplicada (precio_normal = sin oferta)
    const actualId = m && (planes.find(p => p.nombre === m.plan) || {}).id;
    const elegido = await Swal.fire({
      title: m ? 'Renovar membresía' : 'Elige tu membresía',
      html: `<div class="mc-planes text-start" role="radiogroup" aria-label="Membresías">${planes.map(p => `
        <label class="mc-plan"><input type="radio" name="mcPlan" value="${Number(p.id)}" ${p.id === actualId ? 'checked' : ''}>
          <span class="mc-plan-info"><strong>${esc(p.nombre)}</strong><small>${p.duracion_dias ? Number(p.duracion_dias) + ' días' : ''}${p.precio_normal ? ' · en oferta' : ''}</small></span>
          <span class="mc-plan-precio">${p.precio_normal ? `<s>${soles(p.precio_normal)}</s> ` : ''}${soles(precio(p))}</span></label>`).join('')}</div>`,
      showCancelButton: true, confirmButtonColor: '#AD5577', cancelButtonColor: '#6c757d', confirmButtonText: 'Continuar', cancelButtonText: 'Cancelar', focusConfirm: false,
      preConfirm: () => { const r = document.querySelector('input[name="mcPlan"]:checked'); if (!r) { Swal.showValidationMessage('Elige una membresía'); return false; } return Number(r.value); }
    });
    if (!elegido.isConfirmed) return;
    const plan = planes.find(p => p.id === elegido.value);
    const sigue = m && m.situacion !== 'Vencida';
    const ok = await Swal.fire({
      icon: 'info', title: plan.nombre,
      html: `${sigue ? `Tu membresía actual sigue vigente hasta el <b>${fecha(m.vence)}</b>. La nueva se suma a continuación y empieza el <b>${fecha(diaSiguiente(m.vence))}</b>, así no pierdes ningún día.` : 'Tu nueva membresía empieza hoy.'}<br><br>Total: <b>${soles(precio(plan))}</b>`,
      showCancelButton: true, confirmButtonColor: '#AD5577', cancelButtonColor: '#6c757d', confirmButtonText: `Pagar ${soles(precio(plan))}`, cancelButtonText: 'Cancelar'
    });
    if (!ok.isConfirmed) return;
    const r = await PagoOnline.pagar({
      url: '/api/publico/mi-cuenta/renovar', cuerpo: { cliente_id: actual, plan_id: plan.id },
      monto: precio(plan), concepto: `Renovación ${plan.nombre}`, email: (ultimoResumen && ultimoResumen.correo) || ''
    });
    if (!r) return;
    if (!r.ok) { if (!r.mostrado) Swal.fire('No se pudo completar', (r.datos && r.datos.error) || 'Intenta nuevamente.', 'error'); return; }
    Swal.fire({ icon: 'success', confirmButtonColor: '#AD5577', title: '¡Membresía renovada!', html: `Vigente del <b>${fecha(r.datos.inicio)}</b> al <b>${fecha(r.datos.vence)}</b>.<br>Comprobante: <b>${esc(r.datos.comprobante || '')}</b><br><small>Si tienes correo registrado, te enviamos el comprobante.</small>` });
    cargar(actual).catch(() => {});
  }
  $('mcMembresia').addEventListener('click', (e) => { if (e.target.closest('[data-renovar]')) renovarEnLinea(); });

  // ---------- Guía de cada ejercicio: fotos, pasos y músculos que trabaja ----------
  const modal = () => bootstrap.Modal.getOrCreateInstance($('mcGuia'));
  async function verGuia(nombre) {
    $('mcGuiaTitulo').textContent = nombre;
    $('mcGuiaCuerpo').innerHTML = '<p class="mc-vacio">Cargando…</p>';
    modal().show();
    try {
      const g = await api('/api/publico/ejercicios/guia?nombre=' + encodeURIComponent(nombre));
      $('mcGuiaCuerpo').innerHTML = `
        ${g.fotos.length ? `<div class="mc-guia-fotos">${g.fotos.map((f, i) => `<figure><img src="${esc(f)}" alt="${esc(g.nombre)}: ${i ? 'final' : 'inicio'}" loading="lazy"><figcaption>${i ? 'Final' : 'Inicio'}</figcaption></figure>`).join('')}</div>` : ''}
        <div class="mc-guia-info">
          <div class="mc-guia-mapa">${window.MapaCuerpo ? MapaCuerpo.svg(g.musculo, g.secundarios) : ''}<div class="mc-sub">${window.MapaCuerpo ? MapaCuerpo.leyenda() : ''}</div></div>
          <div>
            <p><strong>Trabaja:</strong> ${esc(g.musculo)}${g.secundarios.length ? `<br><span class="mc-sub">También: ${esc(g.secundarios.join(', '))}</span>` : ''}</p>
            <p><strong>Equipo:</strong> ${esc(g.equipo || '-')}</p>
            ${g.pasos ? `<ol class="mc-guia-pasos">${g.pasos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : '<p class="mc-sub">Pide en el gimnasio que te muestren la técnica la primera vez.</p>'}
          </div>
        </div>
        ${g.fuente_fotos ? `<p class="mc-sub mc-guia-fuente">Fotos: ${esc(g.fuente_fotos)}.</p>` : ''}`;
    } catch (err) {
      $('mcGuiaCuerpo').innerHTML = `<p class="mc-vacio">${esc(err.message)}</p>`;
    }
  }
  $('mcRutina').addEventListener('click', (e) => { const b = e.target.closest('[data-ejercicio]'); if (b) verGuia(b.dataset.ejercicio); });

  // ---------- Rutina según su ciclo (arriba de la rutina): fase de hoy, intensidad e ideas. Solo lo ve ella ----------
  const COLOR_FASE = { menstrual: '#D9466B', folicular: '#E8892B', ovulatoria: '#C99A06', lutea: '#7B61B8' };
  const SUAVE_FASE = { menstrual: '#FCE8EE', folicular: '#FDF0E2', ovulatoria: '#FBF3D5', lutea: '#EFEAF8' };
  const DIAS_C = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const corta = (f) => { const [a, m, d] = f.split('-').map(Number); return `${DIAS_C[new Date(a, m - 1, d).getDay()]} ${d}/${m}`; };
  const hoyTexto = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let ciclo = null;
  let modoCiclo = null; // null | 'activar' | 'periodo' | 'ajustes'
  let cicloDe = null; // de qué cuenta es (un apoderado puede cambiar de cuenta)
  async function cargarCiclo() {
    if (modoCiclo && cicloDe === actual) return; // está llenando el formulario: no se le borra lo que escribe
    try { ciclo = await api('/api/publico/mi-cuenta/ciclo' + (actual ? '?cliente=' + encodeURIComponent(actual) : '')); cicloDe = actual; modoCiclo = null; pintarCiclo(); } catch (e) { $('mcCiclo').innerHTML = ''; }
  }
  function formularioCiclo() {
    const d = ciclo;
    const hoy = hoyTexto();
    const min = (() => { const x = new Date(); x.setDate(x.getDate() - 90); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })();
    const lim = d.limites;
    const titulo = { activar: 'Entrena según tu ciclo', periodo: 'Me llegó el periodo', ajustes: 'Ajustes de tu ciclo' }[modoCiclo];
    return `<div class="mc-tarjeta mc-ciclo"><h3>${titulo}</h3>
      ${modoCiclo === 'activar' ? '<p class="mc-sub">Te decimos qué intensidad te conviene cada día. <strong>Solo lo ves tú</strong>: el gimnasio no ve estos datos.</p>' : ''}
      <form id="mcCicloForm" class="mc-ciclo-form">
        ${modoCiclo !== 'ajustes' ? `<label>${modoCiclo === 'activar' ? '¿Cuándo empezó tu último periodo? <span class="mc-sub">(si no te acuerdas, déjalo vacío)</span>' : '¿Qué día empezó?'}
          <input type="date" name="inicio" min="${min}" max="${hoy}" value="${hoy}" ${modoCiclo === 'periodo' ? 'required' : ''}></label>` : ''}
        ${modoCiclo !== 'periodo' ? `<label>¿Cada cuántos días te llega? <span class="mc-sub">(si no sabes, deja 28)</span>
            <input type="number" name="duracion_ciclo" min="${lim.ciclo.min}" max="${lim.ciclo.max}" value="${d.duracion_ciclo || 28}" required></label>
          <label>¿Cuántos días te dura?
            <input type="number" name="duracion_periodo" min="${lim.periodo.min}" max="${lim.periodo.max}" value="${d.duracion_periodo || 5}" required></label>
          ${d.aprendido ? `<p class="mc-sub">Con tus registros, tu ciclo dura unos ${d.ciclo_promedio} días: usamos ese número.</p>` : ''}` : ''}
        ${modoCiclo === 'ajustes' && d.registros && d.registros.length ? `<div class="mc-ciclo-registros"><strong>Tus últimos periodos</strong>
          ${d.registros.map(f => `<div><span>${corta(f)}</span><button type="button" class="mc-enlace" data-quitar-periodo="${f}">Quitar</button></div>`).join('')}</div>` : ''}
        <p class="mc-mensaje" id="mcCicloMsg"></p>
        <div class="mc-ciclo-botones">
          <button type="submit" class="mc-clase-btn">${modoCiclo === 'activar' ? 'Activar' : 'Guardar'}</button>
          <button type="button" class="mc-clase-btn cancelar" data-ciclo-modo="">Cancelar</button>
        </div>
        ${modoCiclo === 'ajustes' ? '<button type="button" class="mc-eliminar" data-borrar-ciclo><i class="bi bi-trash3"></i>Dejar de usarlo y borrar mis datos</button>' : ''}
        <p class="mc-sub mc-ciclo-aviso">${esc(d.aviso)}</p>
      </form></div>`;
  }
  function pintarCiclo() {
    const caja = $('mcCiclo');
    const d = ciclo;
    if (!d) { caja.innerHTML = ''; return; }
    if (modoCiclo) { caja.innerHTML = formularioCiclo(); return; }
    if (!d.activo) {
      caja.innerHTML = `<button type="button" class="mc-ciclo-invitar" data-ciclo-modo="activar">
        <span class="mc-ciclo-circulo" style="background:${COLOR_FASE.menstrual}"><i class="bi bi-flower1"></i></span>
        <span><strong>Entrena según tu ciclo</strong><span class="mc-sub d-block">Te decimos qué intensidad te conviene cada día. Solo lo ves tú.</span></span>
        <i class="bi bi-chevron-right ms-auto"></i></button>`;
      return;
    }
    const f = d.fase;
    if (!f) {
      caja.innerHTML = `<div class="mc-tarjeta mc-ciclo"><h3>Tu ciclo</h3><p class="mc-sub">Anota el día en que te llegue el periodo y te mostramos tu fase.</p>
        <div class="mc-ciclo-botones"><button type="button" class="mc-clase-btn" data-ciclo-modo="periodo"><i class="bi bi-droplet"></i> Me llegó el periodo</button>
        <button type="button" class="mc-enlace" data-ciclo-modo="ajustes">Ajustes</button></div></div>`;
      return;
    }
    const total = d.tramos.reduce((s, t) => s + (t.hasta - t.desde + 1), 0);
    caja.innerHTML = `<div class="mc-tarjeta mc-ciclo" style="border-color:${SUAVE_FASE[f.clave]}">
      <div class="mc-ciclo-cabeza">
        <span class="mc-ciclo-circulo" style="background:${COLOR_FASE[f.clave]}">${d.dia}</span>
        <div><h3>${esc(f.nombre)}</h3><span class="mc-sub">Día ${d.dia_real} de tu ciclo</span></div>
        <span class="mc-ciclo-pastilla" style="background:${SUAVE_FASE[f.clave]};color:${COLOR_FASE[f.clave]}">Intensidad ${esc(f.intensidad.toLowerCase())}</span>
      </div>
      <div class="mc-ciclo-barra" aria-label="Fases de tu ciclo">
        ${d.tramos.map(t => `<span title="${esc(t.nombre)}: días ${t.desde} a ${t.hasta}" style="flex:${t.hasta - t.desde + 1};background:${t.clave === f.clave ? COLOR_FASE[t.clave] : SUAVE_FASE[t.clave]}"></span>`).join('')}
        <i style="left:${Math.min(99, ((d.dia - 0.5) * 100) / total)}%"></i>
      </div>
      <p class="mt-2 mb-1">${esc(f.consejo)}</p>
      <details class="mc-ciclo-ideas"><summary>Ideas para hoy</summary>
        <ul>${f.ideas.map(x => `<li><i class="bi bi-check-circle-fill" style="color:${COLOR_FASE[f.clave]}"></i> ${esc(x)}</li>`).join('')}</ul></details>
      <p class="mc-sub mb-0">${d.retraso ? `Tu periodo podría llegar en cualquier momento (${d.retraso} ${d.retraso === 1 ? 'día' : 'días'} después de lo esperado). Anótalo cuando empiece.`
        : `Próximo periodo: aprox. el ${corta(d.proximo_periodo)}${d.dias_para_proximo ? ` (en ${d.dias_para_proximo} ${d.dias_para_proximo === 1 ? 'día' : 'días'})` : ''}.`}</p>
      <div class="mc-ciclo-acciones">
        <button type="button" class="mc-enlace" data-ciclo-modo="periodo"><i class="bi bi-droplet"></i> Me llegó el periodo</button>
        <button type="button" class="mc-enlace" data-ciclo-modo="ajustes"><i class="bi bi-sliders"></i> Ajustes</button>
      </div></div>`;
  }
  $('mcCiclo').addEventListener('click', async (e) => {
    const m = e.target.closest('[data-ciclo-modo]');
    if (m) { modoCiclo = m.dataset.cicloModo || null; pintarCiclo(); return; }
    const q = e.target.closest('[data-quitar-periodo]');
    const borrar = e.target.closest('[data-borrar-ciclo]');
    if (q && confirm(`¿Quitar el periodo del ${corta(q.dataset.quitarPeriodo)}?`)) {
      try { ciclo = await api('/api/publico/mi-cuenta/ciclo/periodo/quitar', { cliente_id: actual, fecha: q.dataset.quitarPeriodo }); pintarCiclo(); } catch (err) { mensaje('mcCicloMsg', err.message); }
    } else if (borrar && confirm('Se borran tus registros del ciclo para siempre. ¿Continuar?')) {
      try { ciclo = await api('/api/publico/mi-cuenta/ciclo/borrar', { cliente_id: actual }); modoCiclo = null; pintarCiclo(); mostrarAviso('Se borraron tus datos del ciclo'); } catch (err) { mensaje('mcCicloMsg', err.message); }
    }
  });
  $('mcCiclo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(e.target));
    const boton = e.target.querySelector('[type=submit]');
    boton.disabled = true;
    try {
      const modo = modoCiclo;
      ciclo = modo === 'periodo'
        ? await api('/api/publico/mi-cuenta/ciclo/periodo', { cliente_id: actual, fecha: datos.inicio })
        : await api('/api/publico/mi-cuenta/ciclo', { cliente_id: actual, duracion_ciclo: Number(datos.duracion_ciclo), duracion_periodo: Number(datos.duracion_periodo), ...(datos.inicio ? { inicio: datos.inicio } : {}) });
      modoCiclo = null;
      pintarCiclo();
      mostrarAviso({ activar: 'Listo: tu rutina sigue tu ciclo', periodo: 'Periodo anotado', ajustes: 'Ajustes guardados' }[modo]);
    } catch (err) { boton.disabled = false; mensaje('mcCicloMsg', err.message); }
  });

  // ---------- Mi progreso: "Hice mi entrenamiento de hoy", racha y calorías aproximadas ----------
  // Calorías ≈ MET (entrenamiento con pesas moderado: 5) × peso (kg) × horas. El peso solo se guarda en este
  // dispositivo (localStorage); si no lo pone, se usan 60 kg. Siempre se muestra como aproximado.
  const MET = 5;
  const clavePeso = () => 'gf_peso_' + actual;
  const leerPeso = () => { try { return Number(localStorage.getItem(clavePeso())) || null; } catch (e) { return null; } };
  const guardarPeso = (kg) => { try { kg ? localStorage.setItem(clavePeso(), String(kg)) : localStorage.removeItem(clavePeso()); } catch (e) { /* sin almacenamiento */ } };
  const calorias = (minutos) => Math.round(MET * (leerPeso() || 60) * minutos / 60);
  const semanaCorta = (f) => { const [, m, d] = f.split('-').map(Number); return `${d}/${m}`; };

  async function cargarProgreso() {
    const caja = $('mcProgreso');
    try {
      const p = await api('/api/publico/mi-cuenta/progreso' + (actual ? '?cliente=' + encodeURIComponent(actual) : ''));
      const maxSes = Math.max(3, ...p.semanas.map(s => s.sesiones));
      const peso = leerPeso();
      caja.innerHTML = `
        <div class="mc-progreso-hoy">
          ${p.hoy
            ? `<div><span class="mc-etiqueta ok"><i class="bi bi-check-circle-fill"></i> Entrenaste hoy · ${p.hoy.minutos} min</span>
                <span class="mc-sub ms-2">≈ ${calorias(p.hoy.minutos)} kcal</span></div>
               <button type="button" class="mc-clase-btn cancelar" data-deshacer>Deshacer</button>`
            : `<div><strong>¿Ya entrenaste hoy?</strong><div class="mc-sub">Márcalo para ver tu avance.</div></div>
               <div class="mc-progreso-marcar">
                 <select id="mcMinutos" aria-label="Duración del entrenamiento"><option value="30">30 min</option><option value="45">45 min</option><option value="60" selected>60 min</option><option value="90">90 min</option></select>
                 <button type="button" class="mc-clase-btn" data-marcar><i class="bi bi-lightning-charge-fill"></i> Hice mi entrenamiento</button>
               </div>`}
        </div>
        <div class="mc-progreso-cifras">
          <div><span>${p.este_mes.sesiones}</span>entrenamientos este mes</div>
          <div><span>${p.este_mes.minutos}</span>minutos este mes</div>
          <div><span>${p.racha_semanas}</span>semana${p.racha_semanas === 1 ? '' : 's'} seguida${p.racha_semanas === 1 ? '' : 's'} 🔥</div>
          <div><span>≈ ${calorias(p.este_mes.minutos).toLocaleString('es-PE')}</span>kcal este mes</div>
        </div>
        <div class="mc-progreso-grafico" aria-label="Entrenamientos por semana">
          ${p.semanas.map(s => `<div class="mc-barra" title="Semana del ${semanaCorta(s.inicio)}: ${s.sesiones} entrenamiento(s), ${s.minutos} min">
            <div class="mc-barra-valor" style="height:${Math.round((s.sesiones / maxSes) * 100)}%"><span>${s.sesiones || ''}</span></div>
            <small>${semanaCorta(s.inicio)}</small></div>`).join('')}
        </div>
        <div class="mc-progreso-peso">
          <label for="mcPeso">Tu peso para estimar calorías (opcional):</label>
          <input id="mcPeso" type="number" min="25" max="250" step="0.5" inputmode="decimal" placeholder="kg" value="${peso || ''}">
          <span class="mc-sub">Solo se guarda en este dispositivo. ${peso ? '' : 'Sin peso se calcula con 60 kg.'} Las calorías son un estimado.</span>
        </div>`;
    } catch (err) { caja.innerHTML = `<p class="mc-vacio">${esc(err.message)}</p>`; }
  }
  $('mcProgreso').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-marcar], [data-deshacer]');
    if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.marcar !== undefined) await api('/api/publico/mi-cuenta/entrenamientos', { cliente_id: actual, minutos: Number($('mcMinutos').value) });
      else await api('/api/publico/mi-cuenta/entrenamientos/deshacer', { cliente_id: actual });
    } catch (err) { b.disabled = false; return; }
    cargarProgreso();
  });
  $('mcProgreso').addEventListener('change', (e) => {
    if (e.target.id !== 'mcPeso') return;
    const kg = Number(e.target.value);
    guardarPeso(kg >= 25 && kg <= 250 ? kg : null);
    cargarProgreso();
  });

  // ---------- Clases de la semana: reservar, cancelar o esperar cupo ----------
  const fechaClase = (f) => { const [a, m, d] = f.split('-').map(Number); const t = new Date(a, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }); return t.charAt(0).toUpperCase() + t.slice(1); };
  // Minutos que faltan para empezar (negativo = ya empezó) y minutos que van de la clase
  const fechaHora = (fecha, hora) => { const [a, m, d] = fecha.split('-').map(Number); const [hh, mm] = hora.split(':').map(Number); return new Date(a, m - 1, d, hh, mm); };
  const textoMin = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ' ' + (n % 60) + ' min' : ''}` : `${n} min`);
  const horaBonita = (h) => { const [hh, mm] = h.split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`; };

  // Tiempo de una clase reservada: cuánto falta para que empiece o, si ya empezó, cuánto lleva (con barra)
  function tiempoReserva(s) {
    const inicio = fechaHora(s.fecha, s.hora);
    const ahora = new Date();
    const faltan = Math.ceil((inicio - ahora) / 60000);
    if (faltan > 0) {
      const pronto = faltan <= 60;
      const pct = pronto ? Math.round((60 - faltan) / 60 * 100) : 0;
      return `<div class="mc-tiempo${pronto ? ' pronto' : ''}">
        <div class="mc-tiempo-texto"><i class="bi bi-alarm"></i> ${faltan <= 1 ? 'Empieza en 1 minuto' : faltan < 24 * 60 ? `Empieza en ${textoMin(faltan)}` : `Empieza el ${esc(fechaClase(s.fecha).toLowerCase())}`} · a las ${horaBonita(s.hora)}</div>
        ${pronto ? `<div class="mc-barra-tiempo" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>` : ''}
      </div>`;
    }
    const van = Math.min(s.duracion_min, Math.floor((ahora - inicio) / 60000));
    const pct = Math.round(van / s.duracion_min * 100);
    return `<div class="mc-tiempo en-curso">
      <div class="mc-tiempo-texto"><i class="bi bi-play-circle-fill"></i> <strong>En curso:</strong> van ${textoMin(van)} de ${textoMin(s.duracion_min)} · termina a las ${horaBonita(s.hora_fin)}</div>
      <div class="mc-barra-tiempo" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <div class="mc-sub">Aún puedes unirte: quedan ${textoMin(s.duracion_min - van)}.</div>
    </div>`;
  }

  let ultimasClases = [];
  // Filtro de clases: esta semana (por defecto), la próxima o lo que queda del mes. Las reservas siempre se ven arriba.
  const PERIODOS_CLASES = [['semana', 'Esta semana'], ['proxima', 'Próxima semana'], ['mes', 'Este mes']];
  let periodoClases = 'semana';
  const textoDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function rangoClases(periodo) {
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const lunes = new Date(hoy); lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
    const dias = (base, n) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
    if (periodo === 'proxima') return [textoDia(dias(lunes, 7)), textoDia(dias(lunes, 13))];
    if (periodo === 'mes') return [textoDia(hoy), textoDia(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0))];
    return [textoDia(hoy), textoDia(dias(lunes, 6))];
  }
  const VACIO_CLASES = { semana: 'No hay más clases esta semana.', proxima: 'Aún no hay clases la próxima semana.', mes: 'No hay más clases este mes.' };
  function pintarClases() {
    const caja = $('mcClases');
    const filtros = `<div class="mc-filtros" role="group" aria-label="Ver clases de">${PERIODOS_CLASES.map(([v, t]) =>
      `<button type="button" class="mc-filtro${v === periodoClases ? ' activo' : ''}" data-periodo-clases="${v}" aria-pressed="${v === periodoClases}">${t}</button>`).join('')}</div>`;
    const [desde, hasta] = rangoClases(periodoClases);
    const lista = ultimasClases;
    // Arriba, sus reservas con el tiempo; abajo, todas las clases por día para reservar
    const mias = lista.filter(s => s.mi_reserva && s.mi_reserva.estado === 'Reservada');
    const reservas = mias.length ? `<div class="mc-mis-reservas"><div class="mc-clase-dia"><i class="bi bi-bookmark-heart-fill"></i> Tus reservas</div>
      ${mias.map(s => `<div class="mc-reserva${s.en_curso ? ' en-curso' : ''}">
        <div class="mc-reserva-cab"><strong>${esc(s.nombre)}</strong><span class="mc-sub">${esc(fechaClase(s.fecha))} · ${esc(s.hora)} a ${esc(s.hora_fin)}${s.sede ? ' · ' + esc(s.sede) : ''}</span></div>
        ${tiempoReserva(s)}
      </div>`).join('')}</div>` : '';
    const libres = lista.filter(s => !s.en_curso && s.fecha >= desde && s.fecha <= hasta);
    const porDia = {};
    libres.forEach(s => { (porDia[s.fecha] = porDia[s.fecha] || []).push(s); });
    caja.innerHTML = reservas + filtros + (libres.length ? '' : `<p class="mc-vacio">${VACIO_CLASES[periodoClases]}</p>`) + Object.entries(porDia).map(([fecha, sesiones]) => `
      <div class="mc-clase-dia">${esc(fechaClase(fecha))}</div>
      ${sesiones.map(s => {
        const r = s.mi_reserva;
        const boton = r
          ? `<button type="button" class="mc-clase-btn cancelar" data-cancelar="${r.id}">${r.estado === 'Reservada' ? 'Cancelar' : 'Salir de la espera'}</button>`
          : `<button type="button" class="mc-clase-btn" data-reservar="${s.clase_id}" data-fecha="${s.fecha}">${s.disponibles > 0 ? 'Reservar' : 'Unirme a la espera'}</button>`;
        const estado = r ? (r.estado === 'Reservada' ? '<span class="mc-etiqueta ok">Reservada</span>' : `<span class="mc-etiqueta aviso">En espera · puesto ${r.puesto}</span>`)
          : `<span class="mc-sub">${s.disponibles > 0 ? `${s.disponibles} cupo${s.disponibles === 1 ? '' : 's'} libre${s.disponibles === 1 ? '' : 's'}` : `Llena${s.en_espera ? ` · ${s.en_espera} en espera` : ''}`}</span>`;
        return `<div class="mc-clase">
          <div class="mc-clase-hora">${esc(s.hora)}<small>a ${esc(s.hora_fin)}</small></div>
          <div class="mc-clase-info"><strong>${esc(s.nombre)}${s.unica ? ' <span class="mc-etiqueta aviso">Clase especial</span>' : ''}</strong><span class="mc-sub">${s.duracion_min} min${s.entrenadora ? ' · ' + esc(s.entrenadora) : ''}${s.sede ? ' · ' + esc(s.sede) : ''}</span>${estado}</div>
          ${boton}
        </div>`;
      }).join('')}`).join('');
  }
  async function cargarClases() {
    try {
      ultimasClases = await api('/api/publico/mi-cuenta/clases' + (actual ? '?cliente=' + encodeURIComponent(actual) : ''));
      pintarClases();
    } catch (err) { $('mcClases').innerHTML = `<p class="mc-vacio">${esc(err.message)}</p>`; }
  }
  // El tiempo de sus reservas avanza solo (cada 30 s); cuando una clase termina se vuelve a pedir la lista
  setInterval(() => {
    if ($('mcPanel').classList.contains('d-none') || !ultimasClases.length) return;
    const termino = ultimasClases.some(s => s.mi_reserva && fechaHora(s.fecha, s.hora).getTime() + s.duracion_min * 60000 <= Date.now());
    if (termino) cargarClases(); else if (ultimasClases.some(s => s.mi_reserva)) pintarClases();
  }, 30000);
  $('mcClases').addEventListener('click', async (e) => {
    const p = e.target.closest('[data-periodo-clases]');
    if (p) { periodoClases = p.dataset.periodoClases; pintarClases(); return; }
    const b = e.target.closest('[data-reservar], [data-cancelar]');
    if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.reservar) {
        const r = await api('/api/publico/mi-cuenta/reservas', { cliente_id: actual, clase_id: Number(b.dataset.reservar), fecha: b.dataset.fecha });
        mostrarAviso(r.estado === 'Reservada' ? `¡Listo! Reservaste ${r.clase} a las ${r.hora}.` : `La clase está llena: quedaste en la lista de espera de ${r.clase}. Te avisaremos por correo si se libera un cupo.`);
      } else {
        await api('/api/publico/mi-cuenta/reservas/' + b.dataset.cancelar + '/cancelar', { cliente_id: actual });
        mostrarAviso('Reserva cancelada. ¡Gracias por liberar el cupo!');
      }
    } catch (err) { mostrarAviso(err.message, true); }
    cargarClases();
  });
  function mostrarAviso(texto, error) {
    const a = $('mcAvisoClases') || Object.assign(document.createElement('div'), { id: 'mcAvisoClases' });
    a.className = 'mc-aviso-clases' + (error ? ' error' : '');
    a.textContent = texto;
    $('mcClases').before(a);
    clearTimeout(mostrarAviso.t);
    mostrarAviso.t = setTimeout(() => a.remove(), 6000);
  }

  const cargar = (id) => api('/api/publico/mi-cuenta' + (id ? '?cliente=' + encodeURIComponent(id) : '')).then(pintar);
  $('mcCuentas').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) cargar(b.dataset.id).catch(() => {}); });
  // Si ya había ingresado (la sesión dura 2 horas), se muestra el panel directo
  cargar().catch(() => {});
  // Tiempo real: le asignan una rutina, se registra un pago o una asistencia -> el panel se actualiza solo
  document.addEventListener('gf:actualizado', (e) => {
    const areas = (e.detail && e.detail.areas) || [];
    if ($('mcPanel').classList.contains('d-none')) return;
    if (areas.includes('contacto')) { contactoP = null; cargarPedidos(); } // cambiaron el WhatsApp o el teléfono
    if (areas.includes('cuentas')) cargar(actual).catch(() => {});
    else if (areas.includes('comunidad')) cargarComunidad(); // activaron un reto o canjearon un premio
    if (areas.includes('ciclo')) cargarCiclo(); // lo anotó en la app o en otro dispositivo
    else if (areas.includes('clases')) cargarClases(); // otra clienta reservó o canceló: cambian los cupos
  });
})();
