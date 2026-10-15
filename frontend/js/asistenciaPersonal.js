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

  async function cargarVinculados() {
    try {
      const r = await fetch('/api/personal/asistencias/vinculados');
      if (!r.ok) return;
      const lista = await r.json();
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
            <div class="text-muted">${u.dias} día${u.dias === 1 ? '' : 's'} · ${horas(u.minutos)}${u.sin_salida ? ` · <span class="text-warning" title="Entradas sin salida marcada (no suman horas)">${u.sin_salida} sin salida</span>` : ''}</div></div>
        </div></div>`).join('');
      tabla.innerHTML = d.filas.length ? d.filas.map(f => `
        <tr>
          <td><div class="d-flex align-items-center gap-2">${avatar(f, 'mini')}<span>${escaparHTML(f.nombre)}</span><small class="text-muted">${escaparHTML(f.perfil)}</small></div></td>
          <td>${fechaCorta(f.fecha)}</td>
          <td>${escaparHTML(f.entrada)}</td>
          <td>${f.salida ? escaparHTML(f.salida) : '<span class="text-muted">—</span>'}</td>
          <td>${f.minutos === null ? '<span class="badge text-bg-light border">Sin salida</span>' : horas(Number(f.minutos))}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="text-center text-muted">Sin registros en este período</td></tr>';
    } catch (e) {
      tabla.innerHTML = `<tr><td colspan="5" class="text-center text-danger">${escaparHTML(e.message)}</td></tr>`;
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
  rango('hoy');
  cargarVinculados();
})();
