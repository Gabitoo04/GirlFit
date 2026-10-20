// Sincronizar el estado del botón de tema en esta vista
function syncConfigThemeButton() {
    const isDark = document.documentElement.classList.contains('dark-theme');
    const configBtn = document.getElementById('btn-config-theme');
    const configText = document.getElementById('theme-status-text');
    
    if(configBtn && configText) {
        if (isDark) {
            configBtn.innerHTML = '<i class="fas fa-sun me-2"></i> Cambiar a Modo Claro';
            configBtn.className = 'btn btn-light fw-bold text-dark';
            configText.innerHTML = 'Modo actual: <b>Oscuro</b>';
        } else {
            configBtn.innerHTML = '<i class="fas fa-moon me-2"></i> Cambiar a Modo Oscuro';
            configBtn.className = 'btn btn-dark fw-bold';
            configText.innerHTML = 'Modo actual: <b>Claro</b>';
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    syncConfigThemeButton();
    
    // Interceptar el clic para actualizar el UI inmediatamente
    const btn = document.getElementById('btn-config-theme');
    if(btn) {
        btn.addEventListener('click', () => {
            setTimeout(syncConfigThemeButton, 50);
        });
    }
});


// ===== Datos del Gimnasio (razón social, RUC...) =====
async function cargarEmpresa() {
    const form = document.getElementById('formEmpresa');
    if (!form) return;
    try {
        const res = await fetch('/api/empresa');
        const e = await res.json();
        if (!res.ok) throw new Error(e.error);
        document.getElementById('emp_razon').value = e.razon_social || '';
        document.getElementById('emp_ruc').value = e.ruc || '';
        document.getElementById('emp_tel').value = e.telefono || '';
        document.getElementById('emp_dir').value = e.direccion || '';
        document.getElementById('emp_correo').value = e.correo || '';
        document.getElementById('empresa-ejemplo').classList.toggle('d-none', !e.ejemplo);
    } catch (err) { /* sin permiso o sin conexión: el formulario queda vacío */ }
}

document.addEventListener('DOMContentLoaded', () => {
    cargarEmpresa();
    const form = document.getElementById('formEmpresa');
    if (!form) return;
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const boton = document.getElementById('emp_guardar');
        boton.disabled = true;
        try {
            const res = await fetch('/api/empresa', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
                razon_social: document.getElementById('emp_razon').value, ruc: document.getElementById('emp_ruc').value,
                telefono: document.getElementById('emp_tel').value, direccion: document.getElementById('emp_dir').value,
                correo: document.getElementById('emp_correo').value }) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) return Swal.fire('Revisa los datos', d.error || 'No se pudo guardar', 'warning');
            document.getElementById('empresa-ejemplo').classList.add('d-none');
            showToast('Datos del gimnasio guardados', 'success');
        } finally { boton.disabled = false; }
    });
});

// ===== Facturación electrónica SUNAT (solo lectura: el modo se cambia en el .env) =====
const FACT_MODOS = {
    desactivado: ['Desactivada', 'bg-secondary', 'No se emiten boletas electrónicas: cada pago lleva solo su nota de venta interna (NV-...). Para activarla, el técnico configura FACTURACION_MODO en el archivo .env del servidor.'],
    pruebas: ['Modo pruebas', 'bg-warning text-dark', 'Las boletas se emiten en la cuenta de PRUEBA del proveedor: no llegan a SUNAT ni tienen validez. Sirve para revisar que todo funcione antes de pasar a producción.'],
    produccion: ['Producción', 'bg-success', 'Cada pago cobrado genera su boleta electrónica real en SUNAT.']
};
const FACT_ESTADOS = { Pendiente: 'bg-secondary', Enviado: 'bg-info text-dark', Aceptado: 'bg-success', Rechazado: 'bg-danger', Error: 'bg-warning text-dark' };

async function cargarFacturacion() {
    const modo = document.getElementById('fact-modo');
    if (!modo) return;
    let f;
    try {
        const res = await fetch('/api/facturacion');
        f = await res.json();
        if (!res.ok) throw new Error(f.error);
    } catch (e) { modo.textContent = 'Sin acceso'; return; }
    const [nombre, clase, texto] = FACT_MODOS[f.modo] || [f.modo, 'bg-danger', ''];
    modo.textContent = nombre;
    modo.className = 'badge ms-2 ' + clase;
    document.getElementById('fact-explicacion').textContent = texto + (f.activo ? ` Desde el ${f.desde.split('-').reverse().join('/')}, series ${f.series.boleta} (boletas) y ${f.series.nota} (notas de crédito), proveedor ${f.proveedor}.` : '');
    const problemas = document.getElementById('fact-problemas');
    problemas.innerHTML = f.problemas.map(p => `<li>${escaparHTML(p)}</li>`).join('');
    problemas.classList.toggle('d-none', !f.problemas.length);
    document.getElementById('fact-procesar').classList.toggle('d-none', !f.activo);

    const resumen = {};
    f.resumen.filter(r => r.modo === (f.modo === 'desactivado' ? r.modo : f.modo)).forEach(r => { resumen[r.estado] = (resumen[r.estado] || 0) + r.cantidad; });
    document.getElementById('fact-resumen').innerHTML = Object.keys(resumen).map(e => `<span class="badge ${FACT_ESTADOS[e] || 'bg-secondary'} fs-6 fw-normal">${escaparHTML(e)}: <b>${resumen[e]}</b></span>`).join('');

    document.getElementById('fact-tabla-caja').classList.toggle('d-none', !f.ultimos.length);
    document.getElementById('fact-tabla').innerHTML = f.ultimos.map(c => `<tr>
        <td class="text-nowrap"><b>${escaparHTML(c.tipo)} ${escaparHTML(c.serie)}-${c.numero}</b>${c.modifica ? `<br><span class="text-muted">anula ${escaparHTML(c.modifica)}</span>` : ''}${c.modo === 'pruebas' ? ' <span class="badge bg-warning text-dark">prueba</span>' : ''}</td>
        <td>${escaparHTML(c.cliente_nombre)}</td>
        <td class="text-nowrap">${escaparHTML(c.nota_venta || '')}</td>
        <td class="text-end text-nowrap">${soles(c.total)}</td>
        <td><span class="badge ${FACT_ESTADOS[c.estado] || 'bg-secondary'}">${escaparHTML(c.estado)}</span>${c.enlace_pdf ? ` <a href="${escaparHTML(c.enlace_pdf)}" target="_blank" rel="noopener">PDF</a>` : ''}</td>
        <td class="text-muted" style="max-width: 280px;">${escaparHTML(c.respuesta || '')}</td>
    </tr>`).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    cargarFacturacion();
    const boton = document.getElementById('fact-procesar');
    if (!boton) return;
    boton.addEventListener('click', async () => {
        boton.disabled = true;
        try {
            const res = await fetch('/api/facturacion/procesar', { method: 'POST' });
            const r = await res.json().catch(() => ({}));
            if (!res.ok) return Swal.fire('No se pudo enviar', r.error || 'Intenta de nuevo', 'warning');
            showToast(r.error ? 'Error: ' + r.error : `Enviados: ${r.enviados || 0} · Aceptados: ${r.aceptados || 0}${r.errores ? ' · Con error: ' + r.errores : ''}`, r.error || r.errores ? 'warning' : 'success');
            cargarFacturacion();
        } finally { boton.disabled = false; }
    });
});
