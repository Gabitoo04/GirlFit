
document.addEventListener('DOMContentLoaded', () => {
    const d = new Date();
    const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const inputFecha = document.getElementById('filtro-fecha-actividad');
    if (inputFecha) inputFecha.value = today;
    cargarActividades();
});

async function cargarActividades() {
    try {
        const fecha = document.getElementById('filtro-fecha-actividad')?.value || '';
        const res = await fetch('/api/bitacora/todas' + (fecha ? '?fecha='+fecha : ''));
        const data = await res.json();
        const tbody = document.getElementById('tabla-actividades');
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">No hay registros de actividad.</td></tr>';
            return;
        }

        tbody.innerHTML = data.map(a => {
            const fecha = new Date(a.fecha).toLocaleString('es-PE');
            let badgeClass = 'bg-secondary';
            if(a.accion === 'LOGIN') badgeClass = 'bg-info text-dark';
            if(a.accion === 'CREACION') badgeClass = 'bg-success';
            if(a.accion === 'MODIFICACION') badgeClass = 'bg-warning text-dark';
            if(a.accion === 'ELIMINACION') badgeClass = 'bg-danger';

            return `<tr>
                <td>${a.id}</td>
                <td><strong>${escaparHTML(a.usuario || 'Sistema')}</strong></td>
                <td><span class="badge ${badgeClass}">${escaparHTML(a.accion)}</span></td>
                <td>${escaparHTML(a.descripcion)}</td>
                <td>${fecha}</td>
            </tr>`;
        }).join('');
    } catch (e) {
        console.error('Error cargando actividades:', e);
    }
}
