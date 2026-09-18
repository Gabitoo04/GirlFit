// DASHBOARD - Cargar estadísticas y gráficos
// =============================================
async function loadDashboard() {
  try {
    const response = await fetch('/api/dashboard-stats');
    const data = await response.json();

    if (response.ok && data.success) {
      const stats = data.stats;

      // Actualizar tarjetas con datos reales
      
      // Actualizar tarjetas con datos reales y quitar skeleton
      ['stat-usuarios', 'stat-ingresos', 'stat-perfiles', 'stat-productos'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.classList.remove('skeleton');
      });
      document.getElementById('stat-usuarios').textContent = stats.usuariosActivos;

      document.getElementById('stat-ingresos').textContent = 'S/. ' + Number(stats.ingresosHoy).toFixed(2);
      document.getElementById('stat-perfiles').textContent = stats.perfilesCreados;
      document.getElementById('stat-productos').textContent = stats.productosBajos;

      // Renderizar gráficos
      renderChartIngresos(stats.ingresosSemana);
      renderChartPerfiles(stats.distribucionPerfiles);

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

  // Si no hay datos, mostrar días de la semana vacíos
  const labels = ingresosSemana.length > 0
    ? ingresosSemana.map(d => d.dia)
    : ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const valores = ingresosSemana.length > 0
    ? ingresosSemana.map(d => d.total)
    : [0, 0, 0, 0, 0, 0, 0];

  // Crear un gradiente sutil para el fondo de la línea
  const gradient = ctx.createLinearGradient(0, 0, 0, 300);
  gradient.addColorStop(0, 'rgba(241, 146, 185, 0.5)'); // Rosa GirlFit
  gradient.addColorStop(1, 'rgba(241, 146, 185, 0.0)');

  if (!Chart.getChart(ctx.canvas)) {
    new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: 'Ingresos ($)',
          data: valores,
          backgroundColor: gradient,
          borderColor: '#f192b9',
          borderWidth: 3,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: '#f192b9',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          fill: true,
          tension: 0.4 // Hace la línea curva/suave
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { stepSize: 1, font: { weight: 'bold' } },
            grid: { color: 'rgba(255,255,255,0.1)' }
          },
          x: {
            ticks: { font: { weight: 'bold' } },
            grid: { display: false }
          }
        }
      }
    });
  } else {
    // Actualizar datos
    const chart = Chart.getChart(ctx.canvas);
    chart.data.labels = labels;
    chart.data.datasets[0].data = valores;
    chart.update();
  }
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
        <td>${a.usuario || 'Desconocido'}</td>
        <td><span class="badge ${badgeColor}">${a.accion}</span></td>
        <td>${a.descripcion}</td>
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
