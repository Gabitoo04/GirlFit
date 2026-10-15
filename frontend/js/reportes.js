// =============================================
// GIRL FIT - Reportes
// =============================================
const graficos = {};
const ROSA = '#f192b9', ROSA_SUAVE = 'rgba(241, 146, 185, 0.25)', GRIS = '#6c757d';
const fechaCorta = (t) => t ? String(t).slice(0, 10).split('-').reverse().join('/') : '-';
const DIAS_SEMANA = ['', 'Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function hoyTexto(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function rangoActual() {
  return { desde: document.getElementById('rep_desde').value, hasta: document.getElementById('rep_hasta').value };
}
async function pedir(url) {
  const res = await fetch(url);
  const d = await res.json();
  if (!res.ok) throw new Error(d.error || 'Error cargando el reporte');
  return d;
}

function dibujar(id, config) {
  if (graficos[id]) graficos[id].destroy();
  graficos[id] = new Chart(document.getElementById(id), config);
}

function kpi(titulo, valor, detalle, icono) {
  return `<div class="col-md-3"><div class="card rep-card p-3 h-100">
    <div class="d-flex justify-content-between"><span class="text-muted small fw-bold text-uppercase">${titulo}</span><i class="fas ${icono} fa-lg" style="color:${ROSA}"></i></div>
    <div class="valor">${valor}</div><div class="small text-muted">${detalle}</div></div></div>`;
}

async function cargarIngresosYAsistencias() {
  const { desde, hasta } = rangoActual();
  const agrupar = document.getElementById('rep_agrupar').value;
  const q = `desde=${desde}&hasta=${hasta}`;
  try {
    const [ing, asis] = await Promise.all([
      pedir(`/api/reportes/ingresos?${q}&agrupar=${agrupar}`),
      pedir(`/api/reportes/asistencias?${q}`)
    ]);

    const dias = ing.porPeriodo.length || 1;
    document.getElementById('rep_kpis').innerHTML =
      kpi('Ingresos cobrados', soles(ing.resumen.total), `${ing.resumen.cantidad} pago(s)`, 'fa-coins') +
      kpi('Pago promedio', soles(ing.resumen.cantidad ? ing.resumen.total / ing.resumen.cantidad : 0), 'lo que paga cada clienta por cobro', 'fa-receipt') +
      kpi('Asistencias', Number(asis.resumen.ingresos || 0), `${asis.resumen.clientas || 0} clienta(s) distintas`, 'fa-door-open') +
      kpi('Ingresos denegados', Number(asis.resumen.denegados || 0), 'membresía vencida o congelada', 'fa-ban');

    dibujar('grafico_ingresos', {
      type: 'bar',
      data: {
        labels: ing.porPeriodo.map(p => agrupar === 'mes' ? p.periodo : fechaCorta(p.periodo).slice(0, 5)),
        datasets: [{ label: 'Ingresos (S/)', data: ing.porPeriodo.map(p => Number(p.total)), backgroundColor: ROSA, borderRadius: 4 }]
      },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => soles(c.raw) } } }, scales: { y: { beginAtZero: true } } }
    });

    const filas = (lista, clave) => lista.length
      ? lista.map(r => `<tr><td>${escaparHTML(r[clave] || '-')}</td><td class="text-end text-muted small">${r.cantidad}</td><td class="text-end fw-bold">${soles(r.total)}</td></tr>`).join('')
      : '<tr><td class="text-muted">Sin ingresos en el rango</td></tr>';
    document.getElementById('rep_por_metodo').innerHTML = filas(ing.porMetodo, 'metodo');
    document.getElementById('rep_por_tipo').innerHTML = filas(ing.porTipo, 'tipo');

    dibujar('grafico_asistencias', {
      type: 'line',
      data: {
        labels: asis.porDia.map(d => fechaCorta(d.dia).slice(0, 5)),
        datasets: [
          { label: 'Ingresos', data: asis.porDia.map(d => Number(d.ingresos)), borderColor: ROSA, backgroundColor: ROSA_SUAVE, fill: true, tension: 0.3 },
          { label: 'Denegados', data: asis.porDia.map(d => Number(d.denegados)), borderColor: GRIS, tension: 0.3 }
        ]
      },
      options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });

    const horas = Array.from({ length: 24 }, (_, h) => h).filter(h => h >= 5 && h <= 23);
    const porHora = Object.fromEntries(asis.porHora.map(h => [h.hora, Number(h.ingresos)]));
    dibujar('grafico_horas', {
      type: 'bar',
      data: { labels: horas.map(h => `${h}:00`), datasets: [{ label: 'Ingresos', data: horas.map(h => porHora[h] || 0), backgroundColor: ROSA, borderRadius: 4 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });
  } catch (e) {
    document.getElementById('rep_kpis').innerHTML = `<div class="col-12"><div class="alert alert-danger mb-0">${escaparHTML(e.message)}</div></div>`;
  }
}

async function cargarPorVencer() {
  const tbody = document.getElementById('rep_tabla_vencer');
  try {
    const d = await pedir(`/api/reportes/por-vencer?dias=${document.getElementById('rep_dias_vencer').value}`);
    tbody.innerHTML = d.filas.length === 0
      ? '<tr><td colspan="6" class="text-center text-muted">Ninguna membresía por vencer sin renovar</td></tr>'
      : d.filas.map(f => `<tr>
          <td><strong>${escaparHTML(f.nombre)}</strong><div class="small text-muted">${escaparHTML(f.documento || 'S/D')}</div></td>
          <td class="small">${escaparHTML(f.telefono || '-')}<br>${escaparHTML(f.correo || 'sin correo')}</td>
          <td>${escaparHTML(f.tipo)}</td>
          <td><strong>${fechaCorta(f.vence)}</strong><div class="small ${f.dias_restantes <= 1 ? 'text-danger' : 'text-muted'}">${f.dias_restantes <= 0 ? 'vence hoy' : f.dias_restantes === 1 ? 'mañana' : 'en ' + f.dias_restantes + ' días'}</div></td>
          <td class="small">${f.ultimo_aviso ? escaparHTML(f.ultimo_aviso.split(' ')[0].split('-').reverse().join('/') + ' ' + f.ultimo_aviso.split(' ')[1]) : '<span class="text-muted">—</span>'}</td>
          <td class="text-nowrap">
            ${f.correo ? `<button class="btn btn-sm btn-outline-primary" data-on-click="recordar" data-args="${accionArgs(f.membresia_id, '$el')}" title="Enviar recordatorio por correo"><i class="fas fa-envelope"></i> Recordar</button>` : ''}
            <a class="btn btn-sm btn-outline-success" href="pagos?renovar=${f.cliente_id}"><i class="fas fa-sync-alt"></i> Renovar</a>
          </td></tr>`).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-danger">${escaparHTML(e.message)}</td></tr>`;
  }
}

async function cargarInactivas() {
  const tbody = document.getElementById('rep_tabla_inactivas');
  try {
    const d = await pedir(`/api/reportes/inactivas?dias=${document.getElementById('rep_dias_inactivas').value}`);
    tbody.innerHTML = d.filas.length === 0
      ? '<tr><td colspan="4" class="text-center text-muted">Todas las clientas con membresía vienen con regularidad</td></tr>'
      : d.filas.map(f => `<tr>
          <td><strong>${escaparHTML(f.nombre)}</strong><div class="small text-muted">${escaparHTML(f.documento || 'S/D')}</div></td>
          <td class="small">${escaparHTML(f.telefono || '-')}<br>${escaparHTML(f.correo || 'sin correo')}</td>
          <td>${fechaCorta(f.vence)}</td>
          <td>${f.ultima_asistencia ? `${fechaCorta(f.ultima_asistencia)} <span class="badge bg-warning text-dark">hace ${f.dias_sin_venir} días</span>` : '<span class="badge bg-danger">Nunca vino</span>'}</td>
        </tr>`).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="4" class="text-danger">${escaparHTML(e.message)}</td></tr>`;
  }
}

// ---------- Retención ----------
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const nombreMes = (m) => { const [a, n] = m.split('-').map(Number); return `${MESES[n - 1]} ${String(a).slice(2)}`; };

async function cargarRetencion() {
  try {
    const d = await pedir(`/api/reportes/retencion?meses=${document.getElementById('rep_meses_retencion').value}`);
    const r = d.resumen;
    document.getElementById('rep_kpis_retencion').innerHTML =
      kpi('Tasa de renovación', r.tasa === null ? '-' : `${r.tasa}%`, `${r.renovaron} de ${r.vencieron} renovaron`, 'fa-redo-alt') +
      kpi('No renovaron', r.vencieron - r.renovaron, `en los últimos ${d.meses} meses`, 'fa-user-minus') +
      kpi('Clientas nuevas', r.nuevas, `primera membresía en ${d.meses} meses`, 'fa-user-plus') +
      kpi('Activas hoy', r.activas, 'con membresía vigente', 'fa-users');
    dibujar('grafico_retencion', {
      type: 'bar',
      data: {
        labels: d.porMes.map(m => nombreMes(m.mes)),
        datasets: [
          { label: 'Renovaron', data: d.porMes.map(m => m.renovaron), backgroundColor: ROSA, borderRadius: 4, stack: 'vencieron' },
          { label: 'No renovaron', data: d.porMes.map(m => m.no_renovaron), backgroundColor: 'rgba(108,117,125,0.35)', borderRadius: 4, stack: 'vencieron' },
          { label: 'Nuevas', data: d.porMes.map(m => m.nuevas), backgroundColor: 'rgba(46,158,107,0.6)', borderRadius: 4, stack: 'nuevas' }
        ]
      },
      options: {
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Clientas' } } },
        plugins: { tooltip: { callbacks: { footer: (items) => { const m = d.porMes[items[0].dataIndex]; return m.tasa === null ? 'Sin vencimientos ese mes' : `Tasa de renovación: ${m.tasa}%`; } } } }
      }
    });
  } catch (e) {
    document.getElementById('rep_kpis_retencion').innerHTML = `<div class="col-12 text-danger">${escaparHTML(e.message)}</div>`;
  }
}

async function cargarNoRenovaron() {
  const tbody = document.getElementById('rep_tabla_no_renovaron');
  try {
    const d = await pedir(`/api/reportes/no-renovaron?dias=${document.getElementById('rep_dias_no_renovaron').value}`);
    tbody.innerHTML = d.filas.length === 0
      ? '<tr><td colspan="5" class="text-center text-muted">Nadie dejó vencer su membresía en ese periodo</td></tr>'
      : d.filas.map(f => `<tr>
          <td><strong>${escaparHTML(f.nombre)}</strong><div class="small text-muted">${escaparHTML(f.documento || 'S/D')}</div></td>
          <td class="small">${escaparHTML(f.telefono || '-')}<br>${escaparHTML(f.correo || 'sin correo')}</td>
          <td>${escaparHTML(f.tipo || '-')}</td>
          <td>${fechaCorta(f.vencio)} <span class="badge bg-secondary">hace ${f.dias} días</span></td>
          <td>${f.asistencias}</td>
        </tr>`).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${escaparHTML(e.message)}</td></tr>`;
  }
}

window.recordar = async function(membresiaId, boton) {
  boton.disabled = true;
  try {
    const res = await fetch(`/api/reportes/vencimientos/${membresiaId}/recordar`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudo enviar');
    if (typeof showToast === 'function') showToast('Recordatorio enviado por correo', 'success');
    cargarPorVencer();
  } catch (e) {
    Swal.fire('No se envió', e.message, 'error');
    boton.disabled = false;
  }
};

function exportar(reporte) {
  const { desde, hasta } = rangoActual();
  const extra = reporte === 'por-vencer' ? `dias=${document.getElementById('rep_dias_vencer').value}`
    : reporte === 'retencion' ? `meses=${document.getElementById('rep_meses_retencion').value}`
    : reporte === 'no-renovaron' ? `dias=${document.getElementById('rep_dias_no_renovaron').value}`
    : reporte === 'inactivas' ? `dias=${document.getElementById('rep_dias_inactivas').value}`
    : `desde=${desde}&hasta=${hasta}&agrupar=${document.getElementById('rep_agrupar').value}`;
  window.location.href = `/api/reportes/${reporte}/exportar?${extra}`;
}

function fijarRango(tipo) {
  const hoy = new Date();
  let desde;
  if (tipo === 'mes') desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  else desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (Number(tipo) - 1));
  document.getElementById('rep_desde').value = hoyTexto(desde);
  document.getElementById('rep_hasta').value = hoyTexto(hoy);
  cargarIngresosYAsistencias();
}

document.addEventListener('DOMContentLoaded', () => {
  fijarRango('30');
  cargarPorVencer();
  cargarInactivas();
  cargarRetencion();
  cargarNoRenovaron();
  document.getElementById('rep_meses_retencion').addEventListener('change', cargarRetencion);
  document.getElementById('rep_dias_no_renovaron').addEventListener('change', cargarNoRenovaron);
  document.getElementById('formRango').addEventListener('submit', (e) => { e.preventDefault(); cargarIngresosYAsistencias(); });
  document.getElementById('rep_agrupar').addEventListener('change', cargarIngresosYAsistencias);
  document.querySelectorAll('[data-rango]').forEach(b => b.addEventListener('click', () => fijarRango(b.dataset.rango)));
  document.querySelectorAll('[data-exportar]').forEach(b => b.addEventListener('click', () => exportar(b.dataset.exportar)));
  document.getElementById('rep_dias_vencer').addEventListener('change', cargarPorVencer);
  document.getElementById('rep_dias_inactivas').addEventListener('change', cargarInactivas);
});
