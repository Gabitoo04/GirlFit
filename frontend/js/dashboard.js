// DASHBOARD - Cargar estadísticas y gráficos
// =============================================
async function loadDashboard() {
  try {
    const response = await fetch('/api/dashboard/stats');
    const data = await response.json();

    if (response.ok && data.success) {
      const stats = data.stats;

      // Actualizar tarjetas con datos reales
      
      // Actualizar tarjetas con datos reales y quitar skeleton
      ['stat-usuarios', 'stat-ingresos', 'stat-clientes', 'stat-productos'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.classList.remove('skeleton');
      });
      document.getElementById('stat-usuarios').textContent = stats.usuariosActivos;

      document.getElementById('stat-ingresos').textContent = 'S/. ' + Number(stats.ingresosHoy).toFixed(2);
      document.getElementById('stat-clientes').textContent = stats.clientesActivos;
      document.getElementById('stat-productos').textContent = stats.productosBajos;

      // Renderizar gráficos
      renderChartIngresos(stats.ingresosSemana);
      // Llenar tabla de nuevos clientes
      const tbody = document.getElementById('tabla-nuevos-clientes');
      if(stats.nuevosClientes && stats.nuevosClientes.length > 0) {
        tbody.innerHTML = stats.nuevosClientes.map(c => {
          const fecha = new Date(c.fecha_registro).toLocaleDateString('es-PE');
          const badgeClass = c.estado === 'Activo' ? 'bg-success' : 'bg-danger';
          return `<tr>
            <td class="fw-bold">${escaparHTML(c.nombre)}</td>
            <td class="text-muted" style="font-size:0.85rem">${fecha}</td>
            <td><span class="badge ${badgeClass}">${c.estado}</span></td>
          </tr>`;
        }).join('');
      } else {
        tbody.innerHTML = '<tr><td colspan="3" class="text-center text-muted">No hay clientes recientes</td></tr>';
      }

    } else {
      console.error('Error al cargar estadísticas:', data.error);
    }

  } catch (error) {
    console.error('Error al cargar el dashboard:', error);
  }
}

// =============================================
// GRÁFICO DE BARRAS - Ingresos por Día
// =============================================
function renderChartIngresos(ingresosSemana) {
  const ctx = document.getElementById('chartIngresos').getContext('2d');

  // El backend devuelve { fecha: "2026-09-25", total: 402 }
  // Generamos los últimos 7 días y cruzamos con los datos reales
  const ultimos7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const isoDate = d.toISOString().split('T')[0];
    const label = d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' });
    ultimos7.push({ isoDate, label });
  }

  // Mapear datos del backend por fecha
  const dataMap = {};
  (ingresosSemana || []).forEach(row => {
    const fecha = row.fecha instanceof Date
      ? row.fecha.toISOString().split('T')[0]
      : String(row.fecha).split('T')[0];
    dataMap[fecha] = parseFloat(row.total) || 0;
  });

  const labels = ultimos7.map(d => d.label);
  const valores = ultimos7.map(d => dataMap[d.isoDate] || 0);

  // Crear un gradiente sutil para el fondo de la línea
  const gradient = ctx.createLinearGradient(0, 0, 0, 300);
  gradient.addColorStop(0, 'rgba(241, 146, 185, 0.4)');
  gradient.addColorStop(1, 'rgba(241, 146, 185, 0.0)');

  if (Chart.getChart(ctx.canvas)) {
    Chart.getChart(ctx.canvas).destroy();
  }

  new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'S/. Ingresos',
        data: valores,
        backgroundColor: gradient,
        borderColor: '#f192b9',
        borderWidth: 3,
        pointBackgroundColor: '#ffffff',
        pointBorderColor: '#f192b9',
        pointBorderWidth: 2,
        pointRadius: 5,
        pointHoverRadius: 7,
        fill: true,
        tension: 0.4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => 'S/. ' + ctx.parsed.y.toFixed(2)
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            font: { weight: 'bold' },
            callback: v => 'S/.' + v
          },
          grid: { color: 'rgba(0,0,0,0.06)' }
        },
        x: {
          ticks: { font: { weight: 'bold', size: 11 } },
          grid: { display: false }
        }
      }
    }
  });
}

// =============================================
// GRÁFICO DE DONA - Distribución por Perfil
// =============================================
function renderChartPerfiles(distribucion) {
  const ctx = document.getElementById('chartPerfiles').getContext('2d');

  const labels = distribucion.map(d => d.perfil);
  const valores = distribucion.map(d => d.total);

  if (Chart.getChart(ctx.canvas)) {
    Chart.getChart(ctx.canvas).destroy();
  }

  new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: valores,
        backgroundColor: ['#f192b9', '#f5d03a', '#434547'],
        borderColor: ['#fff', '#fff', '#fff'],
        borderWidth: 3,
        hoverOffset: 10
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '60%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            padding: 20,
            usePointStyle: true,
            pointStyleWidth: 12,
            font: { size: 14, weight: 'bold' },
            color: document.documentElement.classList.contains('dark-theme') ? '#e0e0e0' : '#666'
          }
        }
      }
    }
  });
}

// =============================================
// BITÁCORA (ACTIVIDAD RECIENTE)
// =============================================

async function cargarBitacoraReciente() {
  const tabla = document.getElementById('tabla-bitacora');
  if (!tabla) return;

  try {
    const response = await fetch('/api/bitacora/reciente');
    if (!response.ok) throw new Error('Error al obtener bitácora');

    const actividades = await response.json();

    if (actividades.length === 0) {
      tabla.innerHTML = '<tr><td colspan="4" class="text-center">No hay actividad reciente.</td></tr>';
      return;
    }

    tabla.innerHTML = actividades.map(a => {
      const fecha = new Date(a.fecha).toLocaleString('es-ES');
      let badgeColor = 'bg-secondary';
      if (a.accion === 'LOGIN') badgeColor = 'bg-info text-dark';
      if (a.accion === 'REGISTRO') badgeColor = 'bg-success';
      if (a.accion === 'RECUPERACION') badgeColor = 'bg-warning text-dark';

      return `<tr>
        <td>${fecha}</td>
        <td>${escaparHTML(a.usuario || 'Desconocido')}</td>
        <td><span class="badge ${badgeColor}">${escaparHTML(a.accion)}</span></td>
        <td>${escaparHTML(a.descripcion)}</td>
      </tr>`;
    }).join('');
  } catch (error) {
    console.error(error);
    tabla.innerHTML = '<tr><td colspan="4" class="text-center text-danger">Error al cargar la actividad.</td></tr>';
  }
}

// Agregar cargarBitacoraReciente al cargar el dashboard
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('tabla-bitacora')) {
    cargarBitacoraReciente();
  }
});

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('stat-usuarios')) {
    loadDashboard();
  }
  if (document.getElementById('tabla-bitacora')) {
    cargarBitacoraReciente();
  }
});
