// =============================================
// GIRL FIT - Cierre de caja diario
// =============================================
const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);
const fechaCorta = (t) => t ? String(t).slice(0, 10).split('-').reverse().join('/') : '-';
let esperadoEfectivo = 0;

function hoyTexto() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function kpi(titulo, valor, detalle, icono, color = '#f192b9') {
  return `<div class="col-md-3"><div class="card rep-card p-3 h-100">
    <div class="d-flex justify-content-between"><span class="text-muted small fw-bold text-uppercase">${titulo}</span><i class="fas ${icono} fa-lg" style="color:${color}"></i></div>
    <div class="valor">${valor}</div><div class="small text-muted">${detalle}</div></div></div>`;
}

function textoDiferencia(dif) {
  if (dif === 0) return '<span class="text-success">Cuadra exacto</span>';
  return dif > 0 ? `<span class="text-primary">Sobran ${soles(dif)}</span>` : `<span class="text-danger">Faltan ${soles(-dif)}</span>`;
}

async function cargarCaja() {
  const fecha = document.getElementById('caja_fecha').value;
  try {
    const res = await fetch(`/api/caja?fecha=${fecha}`);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudo cargar la caja');
    const a = d.actual;
    esperadoEfectivo = a.esperadoEfectivo;

    document.getElementById('caja_kpis').innerHTML =
      kpi('Total cobrado', soles(a.totalCobrado), `${a.cantidadPagos} pago(s)`, 'fa-coins') +
      kpi('Efectivo esperado', soles(a.esperadoEfectivo), 'lo que debería haber en caja', 'fa-money-bill-wave', '#198754') +
      kpi('Anulados', a.anulados.length, 'no cuentan en la caja', 'fa-ban', '#dc3545') +
      kpi('Pendientes', soles(a.pendientes.total), `${a.pendientes.cantidad} sin cobrar`, 'fa-clock', '#ffc107');

    document.getElementById('caja_por_metodo').innerHTML = a.porMetodo.length
      ? a.porMetodo.map(m => `<tr><td>${escaparHTML(m.metodo)}</td><td class="text-end">${m.cantidad}</td><td class="text-end fw-bold">${soles(m.total)}</td></tr>`).join('')
      : '<tr><td colspan="3" class="text-muted">Sin cobros este día</td></tr>';
    document.getElementById('caja_por_usuario').innerHTML = a.porUsuario.length
      ? a.porUsuario.map(u => `<tr><td>${escaparHTML(u.usuario)}</td><td class="text-end">${u.cantidad}</td><td class="text-end">${soles(u.efectivo)}</td><td class="text-end fw-bold">${soles(u.total)}</td></tr>`).join('')
      : '<tr><td colspan="4" class="text-muted">Sin cobros este día</td></tr>';
    document.getElementById('caja_anulados_box').style.display = a.anulados.length ? '' : 'none';
    document.getElementById('caja_anulados').innerHTML = a.anulados.map(p =>
      `<tr><td>${escaparHTML(p.comprobante || '#' + p.id)}</td><td>${escaparHTML(p.metodo_pago)}</td><td class="text-end">${soles(p.monto)}</td><td>${escaparHTML(p.anulado_por || '-')}</td><td class="small">${escaparHTML(p.anulado_motivo || '')}</td></tr>`).join('');

    const estado = document.getElementById('caja_estado');
    const form = document.getElementById('caja_form_box');
    if (d.cerrado) {
      const c = d.cierre;
      form.style.display = 'none';
      estado.innerHTML = `<div class="alert ${d.cambiosPosteriores ? 'alert-warning' : 'alert-success'} mb-0">
        <i class="fas fa-lock me-2"></i><strong>Caja cerrada</strong> por ${escaparHTML(c.cerradoPor || '?')} el ${new Date(c.cerradoEn).toLocaleString('es-PE')} —
        Contado ${soles(c.declaradoEfectivo)} de ${soles(c.esperadoEfectivo)} esperados: ${textoDiferencia(c.diferencia)}.
        ${c.observaciones ? `<div class="small mt-1">Obs.: ${escaparHTML(c.observaciones)}</div>` : ''}
        ${d.cambiosPosteriores ? '<div class="fw-bold mt-1"><i class="fas fa-exclamation-triangle me-1"></i>Hubo cambios en los pagos de este día después del cierre (los montos de arriba son los actuales). Revísalo en Auditoría.</div>' : ''}
      </div>`;
    } else {
      form.style.display = '';
      estado.innerHTML = `<div class="alert alert-info mb-0"><i class="fas fa-lock-open me-2"></i>La caja de este día está <strong>abierta</strong>. Cuenta el efectivo y ciérrala al final del turno.</div>`;
      actualizarDiferencia();
    }
  } catch (e) {
    document.getElementById('caja_estado').innerHTML = `<div class="alert alert-danger mb-0">${escaparHTML(e.message)}</div>`;
  }
}

function actualizarDiferencia() {
  const valor = document.getElementById('caja_declarado').value;
  const el = document.getElementById('caja_diferencia');
  if (valor === '') { el.innerHTML = '—'; return; }
  el.innerHTML = textoDiferencia(Math.round((Number(valor) - esperadoEfectivo) * 100) / 100);
}

async function cerrarCaja(e) {
  e.preventDefault();
  const fecha = document.getElementById('caja_fecha').value;
  const declarado = document.getElementById('caja_declarado').value;
  const observaciones = document.getElementById('caja_observaciones').value.trim();
  const dif = Math.round((Number(declarado) - esperadoEfectivo) * 100) / 100;
  if (dif !== 0 && observaciones.length < 5) {
    Swal.fire('Falta explicar la diferencia', 'Hay una diferencia en el efectivo: escribe el motivo en observaciones.', 'warning');
    return;
  }
  const ok = await Swal.fire({
    title: `¿Cerrar la caja del ${fechaCorta(fecha)}?`,
    html: `Efectivo esperado: <b>${soles(esperadoEfectivo)}</b><br>Contado: <b>${soles(declarado)}</b><br>${textoDiferencia(dif)}<br><small class="text-muted">Un cierre no se puede modificar después.</small>`,
    icon: 'question', showCancelButton: true, confirmButtonText: 'Cerrar caja', cancelButtonText: 'Cancelar'
  });
  if (!ok.isConfirmed) return;
  try {
    const res = await fetch('/api/caja/cerrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fecha, declarado_efectivo: declarado, observaciones }) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudo cerrar la caja');
    Swal.fire('Caja cerrada', `Diferencia: ${dif === 0 ? 'ninguna' : soles(dif)}`, 'success');
    document.getElementById('formCierre').reset();
    cargarCaja();
    cargarHistorial();
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  }
}

async function cargarHistorial() {
  const tbody = document.getElementById('caja_historial');
  try {
    const res = await fetch('/api/caja/historial?limite=30');
    const filas = await res.json();
    if (!res.ok) throw new Error(filas.error);
    tbody.innerHTML = filas.length === 0
      ? '<tr><td colspan="7" class="text-center text-muted">Aún no hay cierres registrados</td></tr>'
      : filas.map(c => {
          const dif = Number(c.diferencia);
          return `<tr>
            <td><a href="#" onclick="verDia('${c.fecha}'); return false;">${fechaCorta(c.fecha)}</a></td>
            <td class="text-end">${soles(c.total_cobrado)}</td><td class="text-end">${soles(c.esperado_efectivo)}</td><td class="text-end">${soles(c.declarado_efectivo)}</td>
            <td class="text-end fw-bold ${dif < 0 ? 'text-danger' : dif > 0 ? 'text-primary' : 'text-success'}">${dif === 0 ? '—' : soles(dif)}</td>
            <td>${escaparHTML(c.cerrado_por || '-')}</td><td class="small">${escaparHTML(c.observaciones || '')}</td></tr>`;
        }).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-danger">${escaparHTML(e.message || 'Error')}</td></tr>`;
  }
}

window.verDia = function(fecha) {
  document.getElementById('caja_fecha').value = fecha;
  cargarCaja();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

document.addEventListener('DOMContentLoaded', () => {
  const inputFecha = document.getElementById('caja_fecha');
  inputFecha.value = hoyTexto();
  inputFecha.max = hoyTexto();
  inputFecha.addEventListener('change', cargarCaja);
  document.getElementById('caja_declarado').addEventListener('input', actualizarDiferencia);
  document.getElementById('formCierre').addEventListener('submit', cerrarCaja);
  cargarCaja();
  cargarHistorial();
});
