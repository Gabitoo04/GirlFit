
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
    cardHeader.style.background = 'linear-gradient(135deg, #fff5f8 0%, #fce4ef 100%)';
    cardHeader.style.borderBottom = '1px solid #dee2e6';
    cardHeader.innerHTML = `
      <div class="d-flex align-items-center gap-2">
        <i class="far fa-calendar-alt" style="color: var(--gf-pink);"></i>
        <span class="fw-bold" style="color: var(--gf-pink); font-size: 1rem;">${escapeHtml(mesYear)}</span>
        <span class="badge rounded-pill ms-2" style="background-color: var(--gf-pink); color: #fff; font-size: 0.75rem;">${ventas.length} transacciones</span>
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
      <thead style="background-color: #f8f9fa; border-bottom: 1px solid #dee2e6;">
        <tr>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px; padding: 12px 16px;">ID</th>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px;">Día y Hora</th>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px;">Cliente</th>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px;">Concepto</th>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px;">Método</th>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px;">Monto</th>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px;">Comprobante</th>
          <th class="text-muted" style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.5px;">Estado</th>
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
            <td><span class="fw-bold" style="color: var(--gf-pink); font-size: 1rem;">S/. ${parseFloat(v.monto).toFixed(2)}</span></td>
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

  let filtrados = ventasData;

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
  renderizarVentas(ventasData);
};
