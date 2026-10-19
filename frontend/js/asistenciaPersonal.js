// =============================================
// GIRL FIT - Asistencia del personal (pantalla Usuarios)
// =============================================
// Entradas y salidas que la cámara de Asistencia Facial registró a cada trabajador (reconocido por su foto de
// perfil), con el total de días y horas del período. Quién tiene la cámara lista se ve arriba.
(function () {
  const $ = (id) => document.getElementById(id);
  if (!$('ap-seccion')) return;
  const hoy = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const menosDias = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const horas = (min) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
  const fechaCorta = (f) => { const [a, m, d] = f.split('-'); return `${d}/${m}/${a}`; };
  const avatar = (u, clase = '') => {
    const ini = String(u.nombre || '').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase();
    return `<span class="gf-avatar ${clase}" aria-hidden="true">${u.tiene_foto ? `<img src="/api/mi-perfil/foto/${u.usuario_id || u.id}?v=${u.foto_version}" alt="">` : `<span>${escaparHTML(ini)}</span>`}</span>`;
  };

  let personal = []; // trabajadores activos (para "Agregar registro")
  let filas = [];
  async function cargarVinculados() {
    try {
      const r = await fetch('/api/personal/asistencias/vinculados');
      if (!r.ok) return;
      const lista = await r.json();
      personal = lista;
      const listos = lista.filter(u => u.vinculado);
      $('ap-vinculados').innerHTML = `<div class="small text-muted mb-1">Con la cámara lista (${listos.length} de ${lista.length}):</div>
        <div class="d-flex flex-wrap gap-2">${lista.map(u => `<span class="badge rounded-pill ${u.vinculado ? 'text-bg-success' : 'text-bg-light border'} d-inline-flex align-items-center gap-1 py-1 pe-2" title="${u.vinculado ? 'La cámara lo reconoce' : u.asistencia_facial ? 'Activó la opción pero su foto no sirve para reconocerlo' : 'No activó la opción en Mi perfil'}">${avatar(u, 'mini')}${escaparHTML(u.nombre)}${u.vinculado ? ' <i class="fas fa-check"></i>' : ''}</span>`).join('')}</div>`;
    } catch (e) { /* sin datos */ }
  }

  async function cargar() {
    const desde = $('ap-desde').value, hasta = $('ap-hasta').value;
    const tabla = $('ap-tabla');
    try {
      const r = await fetch(`/api/personal/asistencias?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo cargar');
      $('ap-resumen').innerHTML = d.resumen.map(u => `
        <div class="col-sm-6 col-lg-4 col-xl-3"><div class="border rounded-3 p-2 d-flex align-items-center gap-2 h-100">
          ${avatar(u)}
          <div class="small"><div class="fw-bold">${escaparHTML(u.nombre)}</div>
            <div class="text-muted">${u.dias} día${u.dias === 1 ? '' : 's'} · ${horas(u.minutos)}${u.en_turno ? ' · <span class="text-success fw-semibold">en turno</span>' : ''}${u.sin_salida ? ` · <span class="text-warning" title="Entradas sin salida marcada (no suman horas)">${u.sin_salida} sin salida</span>` : ''}</div></div>
        </div></div>`).join('');
      filas = d.filas;
      tabla.innerHTML = d.filas.length ? d.filas.map(f => `
        <tr>
          <td><div class="d-flex align-items-center gap-2">${avatar(f, 'mini')}<span>${escaparHTML(f.nombre)}</span><small class="text-muted">${escaparHTML(f.perfil)}</small></div></td>
          <td>${fechaCorta(f.fecha)}</td>
          <td>${escaparHTML(f.entrada)}</td>
          <td>${f.salida ? escaparHTML(f.salida) : '<span class="text-muted">—</span>'}</td>
          <td>${f.minutos !== null ? horas(Number(f.minutos)) : f.en_turno ? '<span class="badge text-bg-success">En turno</span>' : '<span class="badge text-bg-warning" title="Olvidó marcar su salida: corrígela con el lápiz">Sin salida</span>'}${/Manual|corregido/.test(f.metodo) ? ' <i class="fas fa-pen-nib text-muted ms-1" title="Registro agregado o corregido por un administrador"></i>' : ''}</td>
          <td class="text-end text-nowrap">
            <button type="button" class="btn btn-sm btn-outline-primary" data-ap-editar="${f.id}" title="Corregir horas"><i class="fas fa-pen"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-ap-borrar="${f.id}" title="Eliminar registro"><i class="fas fa-trash"></i></button>
          </td>
        </tr>`).join('') : '<tr><td colspan="6" class="text-center text-muted">Sin registros en este período</td></tr>';
    } catch (e) {
      tabla.innerHTML = `<tr><td colspan="6" class="text-center text-danger">${escaparHTML(e.message)}</td></tr>`;
    }
  }

  function rango(tipo) {
    const h = hoy();
    $('ap-hasta').value = h;
    $('ap-desde').value = tipo === 'mes' ? h.slice(0, 8) + '01' : tipo === 'semana' ? menosDias(h, 6) : h;
    document.querySelectorAll('[data-ap-rango]').forEach(b => b.classList.toggle('active', b.dataset.apRango === tipo));
    cargar();
  }
  document.querySelectorAll('[data-ap-rango]').forEach(b => b.addEventListener('click', () => rango(b.dataset.apRango)));
  ['ap-desde', 'ap-hasta'].forEach(id => $(id).addEventListener('change', () => {
    document.querySelectorAll('[data-ap-rango]').forEach(b => b.classList.remove('active'));
    cargar();
  }));
  // ---------- Correcciones (agregar, corregir horas, eliminar) ----------
  async function enviar(metodo, url, cuerpo) {
    const r = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
    return d;
  }
  const campoHora = (id, etiqueta, valor, ayuda) => `
    <div class="mb-2 text-start"><label class="form-label small fw-semibold mb-1" for="${id}">${etiqueta}</label>
    <input type="time" class="form-control" id="${id}" value="${escaparHTML(valor || '')}">${ayuda ? `<div class="form-text">${ayuda}</div>` : ''}</div>`;
  async function formulario(titulo, html, leer, guardar) {
    const r = await Swal.fire({
      title: titulo, html, showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar', focusConfirm: false,
      preConfirm: async () => {
        try { return await guardar(leer()); } catch (e) { Swal.showValidationMessage(e.message); return false; }
      }
    });
    if (r.isConfirmed) { showToast('Asistencia guardada', 'success'); cargar(); }
  }
  $('ap-agregar').addEventListener('click', () => {
    const opciones = personal.map(u => `<option value="${u.id}">${escaparHTML(u.nombre)} (${escaparHTML(u.perfil)})</option>`).join('');
    formulario('Agregar registro', `
      <div class="mb-2 text-start"><label class="form-label small fw-semibold mb-1" for="ap-f-usuario">Trabajador</label>
        <select class="form-select" id="ap-f-usuario">${opciones}</select></div>
      <div class="mb-2 text-start"><label class="form-label small fw-semibold mb-1" for="ap-f-fecha">Fecha</label>
        <input type="date" class="form-control" id="ap-f-fecha" value="${hoy()}" max="${hoy()}"></div>
      ${campoHora('ap-f-entrada', 'Entrada', '')}
      ${campoHora('ap-f-salida', 'Salida', '', 'Déjala vacía si aún está en turno.')}`,
      () => ({ usuario_id: Number($('ap-f-usuario').value), fecha: $('ap-f-fecha').value, entrada: $('ap-f-entrada').value, salida: $('ap-f-salida').value || null }),
      (d) => enviar('POST', '/api/personal/asistencias', d));
  });
  $('ap-tabla').addEventListener('click', async (e) => {
    const editar = e.target.closest('[data-ap-editar]');
    const borrar = e.target.closest('[data-ap-borrar]');
    if (!editar && !borrar) return;
    const id = Number(editar ? editar.dataset.apEditar : borrar.dataset.apBorrar);
    const f = filas.find(x => x.id === id);
    if (!f) return;
    if (editar) {
      formulario(`Corregir: ${escaparHTML(f.nombre)}`, `<p class="small text-muted mb-2">${fechaCorta(f.fecha)}</p>
        ${campoHora('ap-f-entrada', 'Entrada', f.entrada)}
        ${campoHora('ap-f-salida', 'Salida', f.salida, 'Déjala vacía si aún está en turno.')}`,
        () => ({ entrada: $('ap-f-entrada').value, salida: $('ap-f-salida').value || null }),
        (d) => enviar('PUT', `/api/personal/asistencias/${f.id}`, d));
    } else {
      const r = await Swal.fire({ title: '¿Eliminar este registro?', html: `${escaparHTML(f.nombre)} · ${fechaCorta(f.fecha)} ${escaparHTML(f.entrada)}`, icon: 'warning',
        showCancelButton: true, confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc3545' });
      if (!r.isConfirmed) return;
      try { await enviar('DELETE', `/api/personal/asistencias/${f.id}`); showToast('Registro eliminado', 'success'); cargar(); }
      catch (err) { Swal.fire('No se pudo', err.message, 'error'); }
    }
  });

  rango('hoy');
  cargarVinculados();
  // Tiempo real: se vuelve a cargar cuando el servidor avisa que cambió (sin refrescar la página)
  const sc = document.createElement('script');
  sc.src = '/socket.io/socket.io.js';
  sc.onload = () => {
    if (!window.io) return;
    window.io('/web', { transports: ['websocket', 'polling'] }).on('actualizado', (d) => { if (d && d.areas && d.areas.includes('personal')) (cargar(), cargarVinculados()); });
  };
  document.head.appendChild(sc);

})();
