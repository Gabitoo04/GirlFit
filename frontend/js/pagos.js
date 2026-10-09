// =============================================
// GIRL FIT - Módulo de Pagos
// =============================================

document.addEventListener('DOMContentLoaded', () => {
  if (typeof cargarPagos === 'function') cargarPagos();
  if (typeof cargarUsuariosSelectPago === 'function') cargarUsuariosSelectPago();
  
  const formAdmin = document.getElementById('formPago');
  if (formAdmin) formAdmin.addEventListener('submit', guardarPago);
});

async function cargarUsuariosSelectPago() {
  try {
    // Los pagos son de clientas (pagos.cliente_id → clientes), no del staff
    const res = await fetch('/api/clientes');
    const data = await res.json();
    const select = document.getElementById('pago_usuario');
    if (!select) return;
    const opts = data.filter(c => c.estado === 'Activo').map(c =>
      `<option value="${c.id}">${c.documento ? c.documento + ' - ' : ''}${c.nombre}</option>`
    ).join('');
    select.innerHTML = '<option value="">Selecciona un cliente...</option>' + opts;
  } catch (e) { console.error(e); }
}

async function cargarPagos() {
  try {
    const res = await fetch('/api/pagos');
    const data = await res.json();
    window._pagosData = data;
    
    const tbody = document.getElementById('tabla-pagos');
    if (!tbody) return;
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center">No hay pagos registrados</td></tr>';
      return;
    }
    
    const metodoColors = { 'Efectivo': '#0dcaf0', 'Yape': '#6f42c1', 'Plin': '#00b4d8', 'Tarjeta': '#fd7e14', 'Transferencia': '#20c997' };
    tbody.innerHTML = data.map(p => {
      const fecha = new Date(p.fecha_pago).toLocaleDateString('es-PE', { hour: '2-digit', minute: '2-digit' });
      let estadoBadge = 'bg-secondary';
      if (p.estado === 'Pagado') estadoBadge = 'bg-success';
      if (p.estado === 'Cancelado') estadoBadge = 'bg-danger';
      if (p.estado === 'Pendiente') estadoBadge = 'bg-warning text-dark';
      
      const mc = metodoColors[p.metodo_pago] || '#6c757d';

      const anulado = p.estado === 'Cancelado';
      const infoAnulacion = anulado
        ? `<div class="small text-danger">Anulado${p.anulado_en ? ' el ' + new Date(p.anulado_en).toLocaleDateString('es-PE') : ''}: ${escaparHTML(p.anulado_motivo || '')}</div>`
        : '';

      return `<tr class="${anulado ? 'text-muted' : ''}">
        <td>${p.id}</td>
        <td><strong>${escaparHTML(p.Cliente ? p.Cliente.nombre : (p.cliente_nombre || 'Desconocido'))}</strong></td>
        <td>${escaparHTML(p.concepto)}${infoAnulacion}</td>
        <td class="fw-bold" style="color: var(--gf-pink);${anulado ? ' text-decoration: line-through;' : ''}">S/. ${Number(p.monto).toFixed(2)}</td>
        <td><span class="badge" style="background-color: ${mc};">${escaparHTML(p.metodo_pago)}</span>${p.canal === 'En línea' ? ' <span class="badge bg-dark" title="Cobrado por la pasarela">En línea</span>' : ''}</td>
        <td><span class="badge ${estadoBadge}">${anulado ? 'Anulado' : escaparHTML(p.estado)}</span></td>
        <td>${escaparHTML(p.comprobante || "-")}</td>
        <td>${fecha}</td>
        <td class="admin-action-col text-end">
            <button class="btn btn-sm btn-outline-info" title="Imprimir Nota de Venta" onclick="imprimirComprobante(${p.id})"><i class="fas fa-file-invoice"></i></button>
            ${anulado ? '' : `
            <button class="btn btn-sm btn-outline-primary" title="Editar" onclick="editarPago(${p.id})"><i class="fas fa-edit"></i></button>
            <button class="btn btn-sm btn-outline-danger" title="Anular (no se borra: queda en el historial)" onclick="anularPago(${p.id})"><i class="fas fa-ban"></i></button>`}
          </td>
      </tr>`;
    }).join('');
  } catch (err) { console.error(err); }
}

async function guardarPago(e) {
  e.preventDefault();
  const id = document.getElementById('pago_id').value;
  const data = {
    cliente_id: document.getElementById('pago_usuario').value,
    concepto: document.getElementById('pago_concepto').value,
    monto: document.getElementById('pago_monto').value,
    metodo_pago: document.getElementById('pago_metodo').value,
    estado: document.getElementById('pago_estado').value,
    comprobante: document.getElementById('pago_comprobante').value
  };

  try {
    const res = await fetch(id ? `/api/pagos/${id}` : '/api/pagos', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalPago')).hide();
      cargarPagos();
      if (typeof showToast === 'function') {
        showToast(id ? 'Pago actualizado correctamente' : 'Pago registrado correctamente', 'success');
      } else {
         Swal.fire('Atención', 'Pago guardado correctamente', 'info');
      }
    } else {
      const err = await res.json();
      if (typeof showToast === 'function') { showToast(err.error || 'Error al guardar', 'error'); }
      else { Swal.fire('Atención', err.error || 'Error al guardar', 'info'); }
    }
  } catch (err) { 
     if(typeof showToast === 'function') { showToast('Error de conexión', 'error'); } 
  }
}

// Los pagos no se borran: se anulan con motivo (queda en el historial y en la bitácora)
window.anularPago = async function(id) {
  const p = (window._pagosData || []).find(x => x.id === id);
  const r = await Swal.fire({
    title: 'Anular pago',
    html: `${p ? `<b>${escaparHTML(p.comprobante || '#' + p.id)}</b> · S/ ${Number(p.monto).toFixed(2)}<br>` : ''}
           <small class="text-muted">El pago quedará como "Anulado" en el historial. Si pertenece a una membresía, esta se cancelará; si es una venta, se devolverá el stock. Si se cobró en línea, se reembolsará en la pasarela.</small>`,
    input: 'text',
    inputLabel: 'Motivo de la anulación',
    inputPlaceholder: 'Ej.: cobro duplicado, error de monto...',
    inputValidator: (v) => (!v || v.trim().length < 5) ? 'Escribe el motivo (mínimo 5 caracteres)' : undefined,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    confirmButtonText: 'Anular pago',
    cancelButtonText: 'Cancelar'
  });
  if (!r.isConfirmed) return;
  try {
    const res = await fetch(`/api/pagos/${id}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo: r.value.trim() })
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'No se pudo anular el pago');
    const extra = [d.membresiaCancelada ? `Membresía "${d.membresiaCancelada.tipo}" cancelada` : '', d.stockDevuelto ? 'Stock devuelto' : '', d.reembolsado ? 'Reembolsado en la pasarela' : ''].filter(Boolean).join(' · ');
    if (typeof showToast === 'function') showToast('Pago anulado' + (extra ? ` · ${extra}` : ''), 'success');
    cargarPagos();
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  }
};

// En un pago ya cobrado solo se corrigen concepto y comprobante (el servidor también lo exige)
function bloquearCamposCobrados(bloquear) {
  ['pago_usuario', 'pago_monto', 'pago_metodo', 'pago_estado'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = bloquear;
  });
  let aviso = document.getElementById('pago_aviso_cobrado');
  if (!aviso) {
    aviso = document.createElement('div');
    aviso.id = 'pago_aviso_cobrado';
    aviso.className = 'alert alert-info small py-2';
    aviso.textContent = 'Pago ya cobrado: solo se pueden corregir el concepto y el comprobante. Si el monto o la clienta están mal, anúlalo y registra uno nuevo.';
    document.getElementById('formPago').prepend(aviso);
  }
  aviso.style.display = bloquear ? 'block' : 'none';
}

window.abrirModalCrearPago = function() {
  document.getElementById('formPago').reset();
  document.getElementById('pago_id').value = '';
  bloquearCamposCobrados(false);
  document.getElementById('modalPagoLabel').textContent = 'Registrar Pago';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPago')).show();
};

window.editarPago = function(id) {
  const p = (window._pagosData || []).find(x => x.id === id);
  if (!p) return;
  document.getElementById('pago_id').value = p.id;
  document.getElementById('pago_usuario').value = p.cliente_id;
  document.getElementById('pago_concepto').value = p.concepto;
  document.getElementById('pago_monto').value = p.monto;
  document.getElementById('pago_metodo').value = p.metodo_pago;
  document.getElementById('pago_estado').value = p.estado;
  document.getElementById('pago_comprobante').value = p.comprobante || '';
  bloquearCamposCobrados(p.estado === 'Pagado');
  document.getElementById('modalPagoLabel').textContent = 'Editar Pago';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPago')).show();
};




window.imprimirComprobante = async function(id) {
    const p = (window._pagosData || []).find(x => x.id === id);
    if (!p) return;
  
    // Obtener config web para logo y datos
    let logoUrl = '/img/logo.png';
    let empresa = 'GIRL FIT';
    let ruc = '';
    let address = '';
    let phone = '';
    let footerText = '¡Gracias por tu preferencia!';
    
    try {
        const res = await fetch('/api/config_web');
        const config = await res.json();
        if(config.gym_name) empresa = config.gym_name;
        if(config.gym_ruc) ruc = config.gym_ruc;
        if(config.gym_address) address = config.gym_address;
        if(config.gym_phone) phone = config.gym_phone;
        if(config.gym_footer) footerText = config.gym_footer;
    } catch(e) {
        console.error("No se pudo cargar la config web", e);
    }
    
    // Si hay RUC o dirección, los agregamos debajo del nombre
    let subtitulos = [];
    if(ruc) subtitulos.push("RUC: " + ruc);
    if(address) subtitulos.push(address);
    if(phone) subtitulos.push("Cel: " + phone);
    
    const divSubtitulos = subtitulos.length > 0 
        ? `<div class="subtitle">${subtitulos.join(' | ')}</div>` 
        : '';
    
    const ventana = window.open('', '_blank', 'width=800,height=600');
  ventana.document.write(`
    <html>
      <head>
        <title>Nota de Venta #${p.id}</title>
        <style>
          body { font-family: 'Arial', sans-serif; padding: 20px; background: #f8f9fa; color: #333; }
          .receipt { max-width: 400px; margin: 0 auto; background: #fff; padding: 30px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); }
          .header { text-align: center; border-bottom: 2px dashed #eee; padding-bottom: 20px; margin-bottom: 20px; }
          .logo { max-width: 150px; margin-bottom: 15px; }
          .title { font-size: 20px; font-weight: bold; margin: 0; color: #ff2a7a; text-transform: uppercase; letter-spacing: 1px; }
          .subtitle { font-size: 14px; color: #777; margin-top: 5px; }
          .row { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 14px; border-bottom: 1px solid #f9f9f9; padding-bottom: 5px; }
          .row:last-child { border-bottom: none; }
          .label { font-weight: bold; color: #555; }
          .value { text-align: right; color: #111; }
          .total-row { display: flex; justify-content: space-between; margin-top: 20px; padding-top: 15px; border-top: 2px solid #ff2a7a; font-size: 18px; font-weight: bold; }
          .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #888; }
          .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 12px; color: #fff; background: #6c757d; }
          .badge-success { background: #198754; }
          .badge-warning { background: #ffc107; color: #000; }
        
          @media print {
            @page { margin: 0; }
            body { margin: 1cm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        <div class="receipt">
          <div class="header">
            <img src="${window.location.origin}${logoUrl}" class="logo" alt="Logo" onerror="this.style.display='none'">
            <p class="title">Nota de Venta</p>
            <p class="subtitle">N° ${p.comprobante ? p.comprobante : 'GF-000' + p.id}</p>
          </div>
          
          <div class="row">
            <span class="label">Fecha y Hora:</span>
            <span class="value">${new Date(p.fecha_pago).toLocaleString('es-PE')}</span>
          </div>
          <div class="row">
            <span class="label">Cliente:</span>
            <span class="value">${(p.Cliente ? p.Cliente.nombre : (p.cliente_nombre || 'Desconocido'))}</span>
          </div>
          <div class="row">
            <span class="label">Concepto:</span>
            <span class="value">${p.concepto}</span>
          </div>
          <div class="row">
            <span class="label">Método:</span>
            <span class="value">${p.metodo_pago}</span>
          </div>
          <div class="row">
            <span class="label">Estado:</span>
            <span class="value">
              <span class="badge ${p.estado === 'Pagado' ? 'badge-success' : 'badge-warning'}">${p.estado}</span>
            </span>
          </div>
          
          <div class="total-row">
            <span>TOTAL</span>
            <span style="color: #ff2a7a;">S/. ${Number(p.monto).toFixed(2)}</span>
          </div>
          
          <div class="footer">
            <p>¡Gracias por tu preferencia!</p>
          </div>
        </div>
        <script>
          setTimeout(() => { window.print(); window.close(); }, 500);
        </script>
      </body>
    </html>
  `);
  ventana.document.close();
};

// =============================================
// RENOVACIÓN DE MEMBRESÍA (pago + membresía en una sola operación en el servidor)
// =============================================
let _renovarClientes = [];
let _renovarPlanes = [];

window.abrirRenovacion = async function(clienteIdPreseleccionado) {
  const selCliente = document.getElementById('renovar_cliente');
  const selPlan = document.getElementById('renovar_plan');
  document.getElementById('renovar_buscar').value = '';
  document.getElementById('renovar_resumen').classList.add('d-none');
  document.getElementById('btn-renovar').disabled = true;

  try {
    const [resC, resP] = await Promise.all([fetch('/api/clientes'), fetch('/api/catalogo')]);
    if (!resC.ok || !resP.ok) throw new Error('No se pudieron cargar clientas o planes');
    _renovarClientes = (await resC.json()).filter(c => c.estado === 'Activo');
    _renovarPlanes = (await resP.json()).filter(p => p.estado === 'Activo');
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
    return;
  }

  pintarClientesRenovar('');
  selPlan.innerHTML = '<option value="">Selecciona un plan...</option>' + _renovarPlanes.map(p =>
    `<option value="${p.id}">${escaparHTML(p.nombre)} — S/ ${parseFloat(p.precio).toFixed(2)} (${p.duracion_dias} días)</option>`
  ).join('');
  if (clienteIdPreseleccionado) selCliente.value = String(clienteIdPreseleccionado);

  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRenovar')).show();
  actualizarResumenRenovar();
};

function pintarClientesRenovar(filtro) {
  const f = filtro.trim().toLowerCase();
  const sel = document.getElementById('renovar_cliente');
  const previo = sel.value;
  const lista = _renovarClientes.filter(c => !f || (c.documento || '').includes(f) || c.nombre.toLowerCase().includes(f));
  sel.innerHTML = lista.map(c => `<option value="${c.id}">${escaparHTML(c.documento || 'S/D')} — ${escaparHTML(c.nombre)}</option>`).join('')
    || '<option value="" disabled>Sin resultados</option>';
  if (lista.some(c => String(c.id) === previo)) sel.value = previo;
}

// Muestra "Inicia / Vence" calculado por el servidor antes de cobrar
async function actualizarResumenRenovar() {
  const clienteId = document.getElementById('renovar_cliente').value;
  const planId = document.getElementById('renovar_plan').value;
  const resumen = document.getElementById('renovar_resumen');
  const btn = document.getElementById('btn-renovar');
  btn.disabled = true;
  if (!clienteId || !planId) { resumen.classList.add('d-none'); return; }

  try {
    const res = await fetch(`/api/membresias/renovar/previsualizar?cliente_id=${encodeURIComponent(clienteId)}&plan_id=${encodeURIComponent(planId)}`);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudo calcular la renovación');
    const fmt = (s) => s.split('-').reverse().join('/');
    resumen.innerHTML = `
      ${d.membresiaActual
        ? `<div class="small text-muted mb-1">Membresía vigente: ${escaparHTML(d.membresiaActual.tipo)} hasta ${fmt(d.membresiaActual.vence)} (la nueva empieza después, no pierde días)</div>`
        : '<div class="small text-muted mb-1">Sin membresía vigente: empieza hoy</div>'}
      <div><b>Inicia:</b> ${fmt(d.inicio)} &nbsp;·&nbsp; <b>Vence:</b> ${fmt(d.vencimiento)}</div>
      <div class="fs-5 fw-bold mt-1" style="color: var(--gf-pink);">Total: S/ ${parseFloat(d.plan.precio).toFixed(2)}</div>`;
    resumen.classList.remove('d-none');
    btn.disabled = false;
  } catch (e) {
    resumen.innerHTML = `<span class="text-danger">${escaparHTML(e.message)}</span>`;
    resumen.classList.remove('d-none');
  }
}

async function confirmarRenovacion(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-renovar');
  btn.disabled = true;
  btn.textContent = 'Procesando...';
  const modal = bootstrap.Modal.getInstance(document.getElementById('modalRenovar'));
  const cliente_id = document.getElementById('renovar_cliente').value;
  const plan_id = document.getElementById('renovar_plan').value;
  const metodo = document.getElementById('renovar_metodo').value;
  try {
    let d;
    if (metodo === 'EnLinea') {
      // Cobro por la pasarela: el modal de Bootstrap se oculta para que el formulario de pago reciba el foco
      const plan = _renovarPlanes.find(p => String(p.id) === String(plan_id));
      const cliente = _renovarClientes.find(c => String(c.id) === String(cliente_id));
      modal.hide();
      const r = await PagoOnline.pagar({
        url: '/api/membresias/renovar-online', cuerpo: { cliente_id, plan_id },
        monto: plan.precio, concepto: `Renovación ${plan.nombre} · ${cliente ? cliente.nombre : ''}`, email: cliente && cliente.correo
      });
      if (!r) { modal.show(); return; }
      if (!r.ok) {
        if (!r.mostrado) await Swal.fire('Error', r.datos.error || 'No se pudo renovar', 'error');
        modal.show();
        return;
      }
      d = r.datos;
    } else {
      const res = await fetch('/api/membresias/renovar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cliente_id, plan_id, metodo_pago: metodo })
      });
      d = await res.json();
      if (!res.ok) throw new Error(d.error || 'No se pudo renovar');
      modal.hide();
    }
    const fmt = (s) => s.split('-').reverse().join('/');
    const r = await Swal.fire({
      icon: 'success', title: 'Membresía renovada',
      html: `Vigente del <b>${fmt(d.inicio)}</b> al <b>${fmt(d.vencimiento)}</b><br>Comprobante: <b>${escaparHTML(d.comprobante)}</b>`
        + (d.referencia ? `<br><small class="text-muted">Pago en línea · ref. ${escaparHTML(d.referencia)}</small>` : ''),
      showCancelButton: true, confirmButtonText: 'Imprimir comprobante', cancelButtonText: 'Cerrar'
    });
    if (r.isConfirmed) imprimirComprobante(d.pago_id);
    cargarPagos();
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Renovar y cobrar';
  }
}


document.addEventListener('DOMContentLoaded', () => {
  const buscar = document.getElementById('renovar_buscar');
  if (!buscar) return;
  buscar.addEventListener('input', (e) => { pintarClientesRenovar(e.target.value); actualizarResumenRenovar(); });
  document.getElementById('renovar_cliente').addEventListener('change', actualizarResumenRenovar);
  document.getElementById('renovar_metodo').addEventListener('change', (e) => {
    document.getElementById('renovar_metodo_ayuda').textContent = e.target.value === 'EnLinea'
      ? 'Se abrirá el formulario de pago; la membresía se crea solo si el cobro se aprueba.'
      : 'Cobro presencial en recepción: el pago queda registrado como pagado.';
  });
  document.getElementById('renovar_plan').addEventListener('change', actualizarResumenRenovar);
  document.getElementById('formRenovar').addEventListener('submit', confirmarRenovacion);

  // pagos?renovar=ID abre el modal con la clienta elegida (enlace desde Membresías)
  const id = new URLSearchParams(window.location.search).get('renovar');
  if (id) {
    window.history.replaceState({}, document.title, window.location.pathname);
    abrirRenovacion(id);
  }
});
