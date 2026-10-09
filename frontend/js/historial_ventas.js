
let ventasData = [];

document.addEventListener('DOMContentLoaded', () => {
  cargarHistorialVentas();
});

async function cargarHistorialVentas() {
  try {
    const res = await fetch('/api/pagos'); // Reutilizamos el endpoint general de pagos que trae TODO
    if (res.ok) {
      ventasData = await res.json();
      renderizarVentas(ventasData);
    } else {
      if(typeof showToast === 'function') showToast('Error al cargar el historial', 'error');
    }
  } catch (err) {
    console.error(err);
  }
}

function escapeHtml(unsafe) {
  return (unsafe || '').toString()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderizarVentas(data) {
  const contenedor = document.getElementById('contenedor-ventas');
  if (!contenedor) return;

  if (data.length === 0) {
    contenedor.innerHTML = '<div class="text-center text-muted py-5"><i class="fas fa-file-invoice-dollar fa-3x mb-3"></i><p>No hay transacciones registradas.</p></div>';
    return;
  }

  // Ordenar data de mas reciente a mas antiguo
  const dataSorted = [...data].sort((a, b) => new Date(b.fecha_pago) - new Date(a.fecha_pago));

  // Agrupar por mes
  const grupos = {};
  dataSorted.forEach(v => {
    const d = new Date(v.fecha_pago);
    const nombreMes = d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    const capitalized = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
    
    if (!grupos[capitalized]) grupos[capitalized] = [];
    grupos[capitalized].push(v);
  });

  contenedor.innerHTML = '';

  // Calcular total general
  const totalGeneral = data.reduce((acc, v) => acc + (v.estado === 'Pagado' ? parseFloat(v.monto) || 0 : 0), 0);

  for (const [mesYear, ventas] of Object.entries(grupos)) {
    const totalMes = ventas.filter(v => v.estado === 'Pagado').reduce((acc, v) => acc + (parseFloat(v.monto) || 0), 0);

    const card = document.createElement('div');
    card.className = 'card border-0 shadow-sm mb-4';
    card.style.borderRadius = '12px';
    card.style.overflow = 'hidden';

    const cardHeader = document.createElement('div');
    cardHeader.className = 'd-flex align-items-center justify-content-between px-4 py-3';
    cardHeader.style.background = 'linear-gradient(135deg, #dee2e6 0%, #d1d4d7 100%)';
    cardHeader.style.borderBottom = '1px solid #dee2e6';
    cardHeader.innerHTML = `
      <div class="d-flex align-items-center gap-2">
        <i class="far fa-calendar-alt" style="color: #495057;"></i>
        <span class="fw-bold" style="color: #495057; font-size: 1rem;">${escapeHtml(mesYear)}</span>
        <span class="badge rounded-pill ms-2" style="background-color: #6c757d; color: #fff; font-size: 0.75rem;">${ventas.length} transacciones</span>
      </div>
      <div class="fw-bold" style="color: #28a745; font-size: 0.95rem;">
        <i class="fas fa-check-circle me-1"></i>Total: S/. ${totalMes.toFixed(2)}
      </div>`;

    const cardBody = document.createElement('div');
    cardBody.className = 'card-body p-0';

    const tableResp = document.createElement('div');
    tableResp.className = 'table-responsive';

    // Color por método de pago
    const metodoColor = { 'Yape': '#6f42c1', 'Plin': '#198754', 'Efectivo': '#0dcaf0', 'Transferencia': '#0d6efd', 'Tarjeta': '#fd7e14' };

    const table = document.createElement('table');
    table.className = 'table table-hover align-middle mb-0';
    table.innerHTML = `
      <thead class="table-active">
        <tr>
          <th>ID</th>
          <th>Día y Hora</th>
          <th>Cliente</th>
          <th>Concepto</th>
          <th>Método</th>
          <th>Monto</th>
          <th>Nota de Venta</th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>
        ${ventas.map(v => {
          const d = new Date(v.fecha_pago);
          const diaNombre = d.toLocaleDateString('es-ES', { weekday: 'short' });
          const fechaHora = d.toLocaleDateString('es-ES') + ' ' + d.toLocaleTimeString('es-ES', {hour: '2-digit', minute:'2-digit'});
          const mc = metodoColor[v.metodo_pago] || '#6c757d';
          return `
          <tr style="border-bottom: 1px solid #f0f0f0;">
            <td style="padding: 12px 16px;"><span class="badge bg-light text-dark border fw-normal">#${escapeHtml(String(v.id))}</span></td>
            <td><span class="text-capitalize text-muted" style="font-size: 0.85rem;">${escapeHtml(diaNombre)}</span><br><span class="fw-bold" style="font-size: 0.9rem;">${escapeHtml(fechaHora)}</span></td>
            <td><span class="fw-bold">${escapeHtml(v.cliente_nombre || (v.Cliente && v.Cliente.nombre) || v.usuario_nombre || '-')}</span></td>
            <td style="max-width: 220px;"><span class="text-truncate d-block" title="${escapeHtml(v.concepto)}">${escapeHtml(v.concepto)}</span></td>
            <td><span class="badge rounded-pill" style="background-color: ${mc}; color: #fff;">${escapeHtml(v.metodo_pago)}</span></td>
            <td><span class="fw-bold" style="color: #495057; font-size: 1rem;">S/. ${parseFloat(v.monto).toFixed(2)}</span></td>
            <td><small class="text-muted">${escapeHtml(v.comprobante || '-')}</small></td>
            <td><span class="badge rounded-pill ${v.estado === 'Pagado' ? 'bg-success' : v.estado === 'Pendiente' ? 'bg-warning text-dark' : 'bg-secondary'}">${escapeHtml(v.estado)}</span></td>
          </tr>
          `;
        }).join('')}
      </tbody>
    `;

    tableResp.appendChild(table);
    cardBody.appendChild(tableResp);
    card.appendChild(cardHeader);
    card.appendChild(cardBody);
    
    contenedor.appendChild(card);

  }
}

window.filtrarVentas = function(origen) {
  const inputDia = document.getElementById('filtroDia');
  const inputMes = document.getElementById('filtroMes');
  
  if (origen === 'dia' && inputDia.value) {
      inputMes.value = ''; // Limpia el otro
  } else if (origen === 'mes' && inputMes.value) {
      inputDia.value = ''; // Limpia el otro
  }

  const valDia = inputDia.value;
    const valMes = inputMes.value;
    const inputTexto = document.getElementById('buscador-historial');
    const valTexto = inputTexto ? inputTexto.value.toLowerCase() : '';
  
    let filtrados = ventasData;
    
    if (valTexto) {
      filtrados = filtrados.filter(v => {
        const cliente = (v.usuario_nombre || v.cliente_nombre || '').toLowerCase();
        const concepto = (v.concepto || '').toLowerCase();
        const comprobante = (v.comprobante || '').toLowerCase();
        return cliente.includes(valTexto) || concepto.includes(valTexto) || comprobante.includes(valTexto);
      });
    }

  if (valDia) {
    filtrados = filtrados.filter(v => {
      const d = new Date(v.fecha_pago);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${yyyy}-${mm}-${dd}` === valDia;
    });
  } else if (valMes) {
    filtrados = filtrados.filter(v => {
      const d = new Date(v.fecha_pago);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${yyyy}-${mm}` === valMes;
    });
  }

  renderizarVentas(filtrados);
};

window.limpiarFiltros = function() {
  document.getElementById('filtroDia').value = '';
  document.getElementById('filtroMes').value = '';
  const buscador = document.getElementById('buscador-historial');
  if(buscador) buscador.value = '';
  renderizarVentas(ventasData);
};

// =============================================
// Pedidos de la página web (para recoger en recepción)
// =============================================
async function cargarPedidosWeb() {
  const bloque = document.getElementById('bloque-pedidos-web');
  const tbody = document.getElementById('tabla-pedidos-web');
  if (!bloque) return;
  try {
    const res = await fetch('/api/ventas/pedidos-web');
    const pedidos = await res.json();
    if (!res.ok) throw new Error(pedidos.error || 'No se pudieron cargar los pedidos web');
    bloque.classList.toggle('d-none', pedidos.length === 0);
    const pendientes = pedidos.filter(p => p.entrega === 'Por recoger').length;
    const atrasados = pedidos.filter(p => p.entrega === 'Por recoger' && p.dias >= 7).length;
    document.getElementById('pedidos-pendientes-badge').textContent = pendientes ? `${pendientes} por recoger${atrasados ? ` · ${atrasados} con más de 7 días` : ''}` : '';
    tbody.innerHTML = pedidos.map(p => `
      <tr>
        <td class="text-nowrap">${new Date(p.fecha_venta).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td>
        <td class="text-nowrap">${escaparHTML(p.comprobante || '-')}</td>
        <td><strong>${escaparHTML(p.cliente)}</strong><div class="small text-muted">DNI ${escaparHTML(p.documento || 'S/D')}${p.telefono ? ' · ' + escaparHTML(p.telefono) : ''}</div></td>
        <td class="small">${escaparHTML(p.productos || '')}</td>
        <td class="text-end fw-bold">S/ ${Number(p.total).toFixed(2)}</td>
        <td>${p.entrega === 'Por recoger'
          ? (p.dias >= 7
              ? `<span class="badge bg-danger">Sin recoger hace ${p.dias} días</span><div class="small text-danger">Llámala o anula el pago en Pagos (se reembolsa)</div>`
              : `<span class="badge bg-warning text-dark">Por recoger</span><div class="small text-muted">${p.dias ? 'hace ' + p.dias + ' día(s)' : 'hoy'}${p.recordatorio_en ? ' · recordatorio enviado' : ''}</div>`)
          : `<span class="badge bg-success">Entregado</span><div class="small text-muted">${escaparHTML(p.entregado_por || '')}</div>`}</td>
        <td>${p.entrega === 'Por recoger' ? `<button class="btn btn-sm btn-gym fw-bold" onclick="entregarPedido(${Number(p.id)})"><i class="fas fa-hand-holding me-1"></i>Entregar</button>` : ''}</td>
      </tr>`).join('');
  } catch (e) {
    bloque.classList.remove('d-none');
    tbody.innerHTML = `<tr><td colspan="7" class="text-danger text-center">${escaparHTML(e.message)}</td></tr>`;
  }
}

window.entregarPedido = async function(id) {
  const r = await Swal.fire({ icon: 'question', title: 'Entregar pedido', text: '¿Verificaste el DNI de la clienta y le entregaste los productos?', showCancelButton: true, confirmButtonText: 'Sí, entregado', cancelButtonText: 'Cancelar' });
  if (!r.isConfirmed) return;
  const res = await fetch(`/api/ventas/${id}/entregar`, { method: 'POST' });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return Swal.fire('Error', d.error || 'No se pudo marcar como entregado', 'error');
  if (typeof showToast === 'function') showToast('Pedido entregado', 'success');
  cargarPedidosWeb();
};

document.addEventListener('DOMContentLoaded', cargarPedidosWeb);
