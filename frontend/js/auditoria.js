// =============================================
// GIRL FIT - Módulo de Auditoría
// =============================================
// Pestaña 1: actividad de usuarios (bitácora) con filtros, detalle "antes / después" y exportación.
// Pestaña 2: verificación de pagos (estado, quién cobró, quién anuló y por qué) con totales.

let paginaActividad = 1;
let actividadActual = [];
let pagosCargados = false;

const COLOR_ACCION = {
  LOGIN: 'bg-info text-dark', LOGOUT: 'bg-secondary', LOGIN_FALLIDO: 'bg-warning text-dark', BLOQUEO: 'bg-danger',
  CREACION: 'bg-success', MODIFICACION: 'bg-primary', ELIMINACION: 'bg-danger', ANULACION: 'bg-danger',
  VENTA_TIENDA: 'bg-success', RECUPERACION: 'bg-warning text-dark', PAGO_EN_LINEA: 'bg-dark', CONGELAMIENTO: 'bg-info text-dark', CONSENTIMIENTO: 'bg-primary'
};
const COLOR_TX = { Aprobado: 'bg-success', Rechazado: 'bg-danger', Reembolsado: 'bg-warning text-dark', Pendiente: 'bg-info text-dark' };
const COLOR_ESTADO = { Pagado: 'bg-success', Pendiente: 'bg-warning text-dark', Anulado: 'bg-danger' };

const fechaHora = (f) => f ? new Date(f).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
const valor = (id) => document.getElementById(id).value.trim();

function parametros(campos) {
  const p = new URLSearchParams();
  for (const [clave, id] of Object.entries(campos)) { const v = valor(id); if (v) p.set(clave, v); }
  return p;
}

// ---------------- ACTIVIDAD ----------------
const FILTROS_ACTIVIDAD = { usuario_id: 'act_usuario', modulo: 'act_modulo', accion: 'act_accion', desde: 'act_desde', hasta: 'act_hasta', texto: 'act_texto' };

async function cargarFiltrosActividad() {
  try {
    const res = await fetch('/api/auditoria/actividad/filtros');
    const f = await res.json();
    if (!res.ok) throw new Error(f.error);
    document.getElementById('act_usuario').innerHTML = '<option value="">Todos</option>' + f.usuarios.map(u => `<option value="${u.id}">${escaparHTML(u.nombre)}</option>`).join('');
    document.getElementById('act_modulo').innerHTML = '<option value="">Todos</option>' + f.modulos.map(m => `<option value="${escaparHTML(m)}">${escaparHTML(m)}</option>`).join('');
    document.getElementById('act_accion').innerHTML = '<option value="">Todas</option>' + f.acciones.map(a => `<option value="${escaparHTML(a)}">${escaparHTML(a)}</option>`).join('');
  } catch (e) { console.error('Filtros de auditoría:', e); }
}

async function cargarActividad() {
  const tbody = document.getElementById('tabla-actividad');
  tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4"><i class="fas fa-spinner fa-spin"></i></td></tr>';
  const p = parametros(FILTROS_ACTIVIDAD);
  p.set('pagina', paginaActividad);
  try {
    const res = await fetch('/api/auditoria/actividad?' + p);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudo cargar la actividad');
    actividadActual = d.filas;
    tbody.innerHTML = d.filas.length === 0
      ? '<tr><td colspan="7" class="text-center text-muted py-4">No hay actividad con esos filtros</td></tr>'
      : d.filas.map((a, i) => `
        <tr>
          <td class="text-nowrap">${fechaHora(a.fecha)}</td>
          <td><strong>${escaparHTML(a.usuario || 'Sistema')}</strong>${a.perfil ? `<div class="small text-muted">${escaparHTML(a.perfil)}</div>` : ''}</td>
          <td>${a.modulo ? `<span class="badge bg-light text-dark border">${escaparHTML(a.modulo)}</span>` : '-'}</td>
          <td><span class="badge ${COLOR_ACCION[a.accion] || 'bg-secondary'}">${escaparHTML(a.accion)}</span></td>
          <td>${escaparHTML(a.descripcion)}</td>
          <td class="small text-muted">${escaparHTML(a.ip || '-')}</td>
          <td>${a.detalle ? `<button class="btn btn-outline-secondary btn-sm aud-detalle-btn" data-on-click="verDetalle" data-args="${accionArgs(i)}"><i class="fas fa-eye"></i> Detalle</button>` : ''}</td>
        </tr>`).join('');
    const desde = d.total === 0 ? 0 : (d.pagina - 1) * d.porPagina + 1;
    const hasta = Math.min(d.pagina * d.porPagina, d.total);
    document.getElementById('act_info').textContent = `${desde}–${hasta} de ${d.total} eventos`;
    document.getElementById('act_anterior').disabled = d.pagina <= 1;
    document.getElementById('act_siguiente').disabled = hasta >= d.total;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">${escaparHTML(e.message)}</td></tr>`;
  }
}

// "modulos_agregados" -> "Módulos agregados"
const NOMBRES_CAMPO = { modulos_agregados: 'Módulos agregados', modulos_quitados: 'Módulos quitados', metodo_pago: 'Método de pago', cliente_id: 'Clienta (id)', pago_id: 'Pago (id)', membresia_id: 'Membresía (id)', stock_devuelto: 'Stock devuelto' };
function nombreCampo(k) {
  if (NOMBRES_CAMPO[k]) return NOMBRES_CAMPO[k];
  const t = String(k).replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Listas de texto como etiquetas; objetos como texto compacto
function mostrarValor(v) {
  if (Array.isArray(v) && v.every(x => typeof x !== 'object')) {
    return v.length ? v.map(x => `<span class="badge bg-light text-dark border me-1">${escaparHTML(x)}</span>`).join('') : '<span class="text-muted">(ninguno)</span>';
  }
  if (v && typeof v === 'object') return `<code class="text-wrap small">${escaparHTML(JSON.stringify(v))}</code>`;
  return escaparHTML(v ?? '-');
}

// Muestra el detalle: tabla "antes / después" si son cambios, o los datos tal cual
window.verDetalle = function(i) {
  const a = actividadActual[i];
  if (!a) return;
  const det = a.detalle;
  const esCambio = (v) => v && typeof v === 'object' && 'antes' in v && 'despues' in v;
  let html = `<p class="mb-2"><strong>${escaparHTML(a.usuario || 'Sistema')}</strong> · ${fechaHora(a.fecha)} · ${escaparHTML(a.accion)}</p>
              <p class="text-muted">${escaparHTML(a.descripcion)}</p>`;
  if (det && typeof det === 'object' && !Array.isArray(det)) {
    const cambios = Object.entries(det).filter(([, v]) => esCambio(v));
    const otros = Object.entries(det).filter(([, v]) => !esCambio(v));
    if (cambios.length) {
      html += `<h6 class="fw-bold">Cambios</h6><table class="table table-sm table-bordered"><thead><tr><th>Campo</th><th>Antes</th><th>Después</th></tr></thead><tbody>
        ${cambios.map(([k, v]) => `<tr><td>${escaparHTML(k)}</td><td class="text-danger">${escaparHTML(v.antes ?? '(vacío)')}</td><td class="text-success">${escaparHTML(v.despues ?? '(vacío)')}</td></tr>`).join('')}
      </tbody></table>`;
    }
    if (otros.length) {
      html += `<h6 class="fw-bold">Datos</h6><table class="table table-sm"><tbody>
        ${otros.map(([k, v]) => `<tr><td class="fw-bold" style="width:30%">${escaparHTML(nombreCampo(k))}</td><td>${mostrarValor(v)}</td></tr>`).join('')}
      </tbody></table>`;
    }
  } else {
    html += `<pre class="small bg-light p-2 rounded">${escaparHTML(typeof det === 'string' ? det : JSON.stringify(det, null, 2))}</pre>`;
  }
  html += `<p class="small text-muted mb-0">Registro: ${escaparHTML(a.entidad || '-')}${a.entidad_id ? ' #' + a.entidad_id : ''} · IP ${escaparHTML(a.ip || '-')}</p>`;
  document.getElementById('detalle_cuerpo').innerHTML = html;
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalDetalle')).show();
};

function exportarActividad() {
  // Descarga directa: el navegador envía la cookie de sesión
  window.location.href = '/api/auditoria/actividad/exportar?' + parametros(FILTROS_ACTIVIDAD);
}

// ---------------- PAGOS ----------------
const FILTROS_PAGOS = { desde: 'pag_desde', hasta: 'pag_hasta', estado: 'pag_estado', metodo: 'pag_metodo', texto: 'pag_texto' };

async function cargarPagos() {
  pagosCargados = true;
  cargarTransacciones();
  const tbody = document.getElementById('tabla-pagos-auditoria');
  tbody.innerHTML = '<tr><td colspan="10" class="text-center py-4"><i class="fas fa-spinner fa-spin"></i></td></tr>';
  try {
    const res = await fetch('/api/auditoria/pagos?' + parametros(FILTROS_PAGOS));
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudieron cargar los pagos');

    // Tarjetas por estado
    const est = Object.fromEntries(d.resumen.porEstado.map(e => [e.estado, e]));
    document.getElementById('pag_tarjetas').innerHTML = ['Pagado', 'Pendiente', 'Anulado'].map(nombre => {
      const e = est[nombre] || { cantidad: 0, total: 0 };
      const icono = { Pagado: 'fa-check-circle text-success', Pendiente: 'fa-clock text-warning', Anulado: 'fa-ban text-danger' }[nombre];
      const titulo = { Pagado: 'Cobrado', Pendiente: 'Pendiente de cobro', Anulado: 'Anulado' }[nombre];
      return `<div class="col-md-4"><div class="card aud-card p-3">
        <div class="d-flex justify-content-between"><span class="text-muted small fw-bold text-uppercase">${titulo}</span><i class="fas ${icono} fa-lg"></i></div>
        <div class="valor">${soles(e.total)}</div><div class="small text-muted">${e.cantidad} pago(s)</div></div></div>`;
    }).join('');

    const filasResumen = (lista, clave) => lista.length === 0
      ? '<tr><td colspan="3" class="text-muted text-center">Sin cobros</td></tr>'
      : lista.map(r => `<tr><td>${escaparHTML(r[clave])}</td><td class="text-end">${r.cantidad}</td><td class="text-end fw-bold">${soles(r.total)}</td></tr>`).join('');
    document.getElementById('pag_por_metodo').innerHTML = filasResumen(d.resumen.porMetodo, 'metodo');
    document.getElementById('pag_por_usuario').innerHTML = filasResumen(d.resumen.porUsuario, 'usuario');

    tbody.innerHTML = d.filas.length === 0
      ? '<tr><td colspan="10" class="text-center text-muted py-4">No hay pagos con esos filtros</td></tr>'
      : d.filas.map(p => `
        <tr class="${p.estado === 'Anulado' ? 'fila-anulada' : ''}">
          <td class="text-nowrap">${fechaHora(p.fecha_pago)}</td>
          <td class="text-nowrap">${escaparHTML(p.comprobante || '-')}</td>
          <td><strong>${escaparHTML(p.cliente)}</strong><div class="small text-muted">${escaparHTML(p.documento || 'S/D')}</div></td>
          <td>${escaparHTML(p.tipo)}</td>
          <td>${escaparHTML(p.concepto)}</td>
          <td>${escaparHTML(p.metodo_pago || '-')}${p.canal === 'En línea'
            ? ` <span class="badge bg-dark">En línea</span><div><button class="btn btn-link btn-sm p-0" data-on-click="verificarPago" data-args="${accionArgs(Number(p.id))}"><i class="fas fa-check-double"></i> Verificar</button></div>` : ''}</td>
          <td class="text-end fw-bold" ${p.estado === 'Anulado' ? 'style="text-decoration: line-through;"' : ''}>${soles(p.monto)}</td>
          <td><span class="badge ${COLOR_ESTADO[p.estado] || 'bg-secondary'}">${escaparHTML(p.estado)}</span></td>
          <td>${p.registrado_por ? escaparHTML(p.registrado_por) : '<span class="text-muted small">Sin registro</span>'}</td>
          <td class="small">${p.estado === 'Anulado'
            ? `<strong>${escaparHTML(p.anulado_por || '?')}</strong> · ${fechaHora(p.anulado_en)}<div class="text-danger">${escaparHTML(p.anulado_motivo || '')}</div>`
            : '-'}</td>
        </tr>`).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="10" class="text-center text-danger py-4">${escaparHTML(e.message)}</td></tr>`;
  }
}

// Intentos de cobro en línea (incluye rechazados y reembolsados, que no siempre generan un pago)
async function cargarTransacciones() {
  const tbody = document.getElementById('tabla-transacciones');
  try {
    const res = await fetch('/api/auditoria/transacciones?' + parametros({ desde: 'pag_desde', hasta: 'pag_hasta' }));
    const filas = await res.json();
    if (!res.ok) throw new Error(filas.error || 'No se pudieron cargar los cobros en línea');
    tbody.innerHTML = !filas.length
      ? '<tr><td colspan="8" class="text-center text-muted py-3">Sin cobros en línea en ese rango</td></tr>'
      : filas.map(t => `
        <tr>
          <td class="text-nowrap">${fechaHora(t.creado_en)}</td>
          <td>${escaparHTML(t.concepto)}${t.modo_prueba ? ' <span class="badge bg-warning text-dark">PRUEBA</span>' : ''}</td>
          <td class="text-nowrap">${escaparHTML(t.tarjeta_marca || t.metodo)} •••• ${escaparHTML(t.tarjeta_ultimos4 || '')}</td>
          <td class="text-end fw-bold">${soles(t.monto)}</td>
          <td><span class="badge ${COLOR_TX[t.estado] || 'bg-secondary'}">${escaparHTML(t.estado)}</span></td>
          <td class="small">${escaparHTML(t.mensaje || '')}<div class="text-muted">${escaparHTML(t.referencia || '')}</div></td>
          <td class="text-nowrap">${escaparHTML(t.comprobante || '-')}</td>
          <td>${escaparHTML(t.usuario || '-')}</td>
        </tr>`).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-3">${escaparHTML(e.message)}</td></tr>`;
  }
}

window.verificarPago = async function(id) {
  Swal.fire({ title: 'Consultando la pasarela...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const res = await fetch(`/api/auditoria/pagos/${id}/verificar`);
    const v = await res.json();
    if (!res.ok) throw new Error(v.error || 'No se pudo verificar');
    if (!v.aplica) return Swal.fire('Pago presencial', v.mensaje, 'info');
    const pas = v.pasarela || {};
    Swal.fire({
      icon: v.coincide ? 'success' : 'warning',
      title: v.coincide ? 'Coincide con la pasarela' : 'Hay diferencias',
      html: `<table class="table table-sm text-start mb-2">
          <tr><th></th><th>Sistema</th><th>Pasarela${pas.modo_prueba ? ' (prueba)' : ''}</th></tr>
          <tr><td>Monto</td><td>${v.sistema ? soles(v.sistema.monto) : '-'}</td><td>${pas.monto !== undefined ? soles(pas.monto) : '-'}</td></tr>
          <tr><td>Estado</td><td>${escaparHTML(v.sistema ? (v.sistema.estado === 'Cancelado' ? 'Anulado' : v.sistema.estado) : '-')}</td><td>${escaparHTML(pas.estado || 'No encontrado')}</td></tr>
        </table>
        <div class="small text-muted">Referencia: ${escaparHTML(pas.referencia || '-')}</div>
        ${v.problemas && v.problemas.length ? `<ul class="text-start text-danger small mt-2">${v.problemas.map(p => `<li>${escaparHTML(p)}</li>`).join('')}</ul>` : ''}`
    });
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
  }
};

// ---------------- INICIO ----------------
document.addEventListener('DOMContentLoaded', () => {
  // Por defecto: últimos 30 días
  const hoy = new Date();
  const hace30 = new Date(hoy.getTime() - 30 * 24 * 3600 * 1000);
  const f = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  ['act_desde', 'pag_desde'].forEach(id => document.getElementById(id).value = f(hace30));
  ['act_hasta', 'pag_hasta'].forEach(id => document.getElementById(id).value = f(hoy));

  cargarFiltrosActividad();
  cargarActividad();

  document.getElementById('formFiltrosActividad').addEventListener('submit', (e) => { e.preventDefault(); paginaActividad = 1; cargarActividad(); });
  document.getElementById('btn-limpiar-actividad').addEventListener('click', () => {
    Object.values(FILTROS_ACTIVIDAD).forEach(id => document.getElementById(id).value = '');
    paginaActividad = 1; cargarActividad();
  });
  document.getElementById('btn-exportar-actividad').addEventListener('click', exportarActividad);
  document.getElementById('act_anterior').addEventListener('click', () => { paginaActividad--; cargarActividad(); });
  document.getElementById('act_siguiente').addEventListener('click', () => { paginaActividad++; cargarActividad(); });

  document.getElementById('formFiltrosPagos').addEventListener('submit', (e) => { e.preventDefault(); cargarPagos(); });
  document.getElementById('btn-limpiar-pagos').addEventListener('click', () => {
    Object.values(FILTROS_PAGOS).forEach(id => document.getElementById(id).value = '');
    cargarPagos();
  });
  // Los pagos se cargan la primera vez que se abre la pestaña
  document.getElementById('btn-tab-pagos').addEventListener('shown.bs.tab', () => { if (!pagosCargados) cargarPagos(); });
});
