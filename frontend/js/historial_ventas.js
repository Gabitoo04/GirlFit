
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

  for (const [mesYear, ventas] of Object.entries(grupos)) {
    const card = document.createElement('div');
    card.className = 'card bg-transparent text-light border-secondary mb-4';
    card.style.boxShadow = '0 4px 6px rgba(0,0,0,0.3)';

    const cardHeader = document.createElement('div');
    cardHeader.className = 'card-header fw-bold d-flex align-items-center';
    cardHeader.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
    cardHeader.style.color = 'var(--gf-pink)';
    cardHeader.innerHTML = `<i class="far fa-calendar-alt me-2"></i> Ventas de ${escapeHtml(mesYear)} <span class="badge bg-secondary ms-auto">${ventas.length}</span>`;

    const cardBody = document.createElement('div');
    cardBody.className = 'card-body p-0';

    const tableResp = document.createElement('div');
    tableResp.className = 'table-responsive';

    const table = document.createElement('table');
    table.className = 'table table-dark table-hover align-middle mb-0';
    table.innerHTML = `
      <thead style="background-color: rgba(255,255,255,0.02);">
        <tr>
          <th>ID</th>
          <th>D�a y Hora</th>
          <th>Cliente / Usuario</th>
          <th>Concepto</th>
          <th>M�todo</th>
          <th>Monto</th>
          <th>Comprobante</th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>
        ${ventas.map(v => {
          const d = new Date(v.fecha_pago);
          const diaNombre = d.toLocaleDateString('es-ES', { weekday: 'short' });
          const fechaHora = `${d.toLocaleDateString('es-ES')} ${d.toLocaleTimeString('es-ES', {hour: '2-digit', minute:'2-digit'})}`;
          return `
          <tr>
            <td><span class="badge bg-light text-dark border">#${escapeHtml(v.id)}</span></td>
            <td><span class="text-capitalize">${escapeHtml(diaNombre)}</span>, ${escapeHtml(fechaHora)}</td>
            <td class="fw-bold">${escapeHtml(v.usuario_nombre || 'N/A')}</td>
            <td>${escapeHtml(v.concepto)}</td>
            <td><span class="badge bg-secondary">${escapeHtml(v.metodo_pago)}</span></td>
            <td class="fw-bold text-success">S/. ${parseFloat(v.monto).toFixed(2)}</td>
            <td><small class="text-light">${escapeHtml(v.comprobante || '-')}</small></td>
            <td><span class="badge bg-${v.estado === 'Pagado' ? 'success' : 'warning'}">${escapeHtml(v.estado)}</span></td>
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
