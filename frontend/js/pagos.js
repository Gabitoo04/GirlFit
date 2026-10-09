// =============================================
// GIRL FIT - Módulo de Pagos
// =============================================

document.addEventListener('DOMContentLoaded', () => {
  if (typeof cargarPagos === 'function') cargarPagos();
  if (typeof cargarUsuariosSelectPago === 'function') cargarUsuariosSelectPago();
  
  const formAdmin = document.getElementById('formPago');
  if (formAdmin) formAdmin.addEventListener('submit', guardarPago);
  
  const formCliente = document.getElementById('formPagoSimulado');
  if (formCliente) formCliente.addEventListener('submit', procesarCheckoutMembresia);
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
    
    const esCliente = window.userSessionProfile === 'Usuario' || window.userSessionProfile === 'Cliente';
    
    if (esCliente) {
      document.getElementById('admin-view').style.display = 'none';
      const btnNuevo = document.querySelector('button[onclick="abrirModalCrearPago()"]');
      if(btnNuevo) btnNuevo.style.display = 'none';
      const buscador = document.querySelector('.input-group');
      if(buscador) buscador.style.display = 'none';
      
      document.getElementById('cliente-view').style.display = 'block';
      cargarPlanesParaCliente();
    } else {
      const tbody = document.getElementById('tabla-pagos');
      if (!tbody) return;
      if (data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center">No hay pagos registrados</td></tr>';
        return;
      }
      
      const metodoColors = { 'Efectivo': '#0dcaf0', 'Yape': '#6f42c1', 'POS': '#fd7e14' };
      tbody.innerHTML = data.map(p => {
        const fecha = new Date(p.fecha_pago).toLocaleDateString('es-PE', { hour: '2-digit', minute: '2-digit' });
        let estadoBadge = 'bg-secondary';
        if (p.estado === 'Pagado') estadoBadge = 'bg-success';
        if (p.estado === 'Cancelado') estadoBadge = 'bg-danger';
        if (p.estado === 'Pendiente') estadoBadge = 'bg-warning text-dark';
        
        const mc = metodoColors[p.metodo_pago] || '#6c757d';

        return `<tr>
          <td>${p.id}</td>
          <td><strong>${(p.Cliente ? p.Cliente.nombre : (p.cliente_nombre || 'Desconocido'))}</strong></td>
          <td>${p.concepto}</td>
          <td class="fw-bold" style="color: var(--gf-pink);">S/. ${Number(p.monto).toFixed(2)}</td>
          <td><span class="badge" style="background-color: ${mc};">${p.metodo_pago}</span></td>
          <td><span class="badge ${estadoBadge}">${p.estado}</span></td>
          <td>${p.comprobante || "-"}</td>
          <td>${fecha}</td>
          <td class="admin-action-col text-end">
              <button class="btn btn-sm btn-outline-info" title="Imprimir Nota de Venta" onclick="imprimirComprobante(${p.id})"><i class="fas fa-file-invoice"></i></button>
              <button class="btn btn-sm btn-outline-primary" title="Editar" onclick="editarPago(${p.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-outline-danger" title="Eliminar" onclick="eliminarPago(${p.id})"><i class="fas fa-trash"></i></button>
            </td>
        </tr>`;
      }).join('');
    }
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

async function eliminarPago(id) {
  const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Eliminar este pago?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;
  try {
    const res = await fetch(`/api/pagos/${id}`, { method: 'DELETE' });
    if (res.ok) {
      cargarPagos();
      if (typeof showToast === 'function') { showToast('Pago eliminado', 'success'); }
    }
  } catch (err) { 
    if (typeof showToast === 'function') { showToast('Error al eliminar', 'error'); } 
  }
}

window.abrirModalCrearPago = function() {
  document.getElementById('formPago').reset();
  document.getElementById('pago_id').value = '';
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
  document.getElementById('modalPagoLabel').textContent = 'Editar Pago';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPago')).show();
};




// =============================================
// LÓGICA DE CHECKOUT (CLIENTES) - PRICING CARDS
// =============================================
let planSeleccionado = '';
let precioSeleccionado = 0;

window.abrirCheckout = function(nombre, precio) {
  planSeleccionado = nombre;
  precioSeleccionado = precio;
  
  document.getElementById('checkout-plan-name').textContent = nombre;
  document.getElementById('checkout-plan-price').textContent = 'S/. ' + Number(precio).toFixed(2);
  document.getElementById('btn-total-txt').textContent = 'S/. ' + Number(precio).toFixed(2);
  
  // Reiniciar formulario a Tarjeta por defecto
  document.getElementById('pay_tarjeta').checked = true;
  togglePayMethod();
  
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCheckout')).show();
};

window.togglePayMethod = function() {
  const method = document.querySelector('input[name="pay_method"]:checked').value;
  
  document.getElementById('form-tarjeta').style.display = 'none';
  document.getElementById('form-yape').style.display = 'none';
  document.getElementById('form-efectivo').style.display = 'none';
  
  // Quitar required si no es tarjeta
  const reqT = document.getElementById('req-tarjeta');
  const reqF = document.getElementById('req-fecha');
  const reqC = document.getElementById('req-cvv');
  reqT.required = reqF.required = reqC.required = false;

  if (method === 'POS') {
    document.getElementById('form-tarjeta').style.display = 'block';
    reqT.required = reqF.required = reqC.required = true;
  } else if (method === 'Yape') {
    document.getElementById('form-yape').style.display = 'block';
  } else if (method === 'Efectivo') {
    document.getElementById('form-efectivo').style.display = 'block';
  }
};

window.procesarCheckoutMembresia = async function(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-procesar-simulacion');
  btn.disabled = true;
  btn.textContent = 'Procesando Tarjeta...';
  
  const metodo = document.querySelector('input[name="pay_method"]:checked').value;
  if(metodo !== 'POS') btn.textContent = 'Procesando Pago...';

  // Simular delay de pasarela
  setTimeout(async () => {
    try {
      // 1. Obtener datos
      const resAuth = await fetch('/api/session');
      const dataAuth = await resAuth.json();
      const user = dataAuth.user;
      
      // 2. Registrar el Pago
      const dataPago = {
        cliente_id: user.id,
        concepto: 'Renovación de Membresía: ' + planSeleccionado,
        monto: precioSeleccionado,
        metodo_pago: metodo,
        estado: metodo === 'Efectivo' ? 'Pendiente' : 'Pagado',
        comprobante: 'WEB-' + Math.floor(Math.random() * 10000)
      };
      
      const resPago = await fetch('/api/pagos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dataPago) });
      
      if (resPago.ok) {
        // 3. Crear Membresía
        const hoy = new Date();
        const fInicio = hoy.toISOString().split('T')[0];
        let mesesSumar = 1;
        if(planSeleccionado.includes('2')) mesesSumar = 2;
        if(planSeleccionado.includes('3')) mesesSumar = 3;
        
        const fVenc = new Date();
        fVenc.setMonth(fVenc.getMonth() + mesesSumar);
        
        const dataMem = {
          cliente_id: user.id,
          tipo: planSeleccionado,
          precio: precioSeleccionado,
          fecha_inicio: fInicio,
          fecha_vencimiento: fVenc.toISOString().split('T')[0],
          estado: 'Activa',
          observaciones: 'Adquirido vía web (' + metodo + ')'
        };
        
        await fetch('/api/membresias', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dataMem) });
        
        if(typeof showToast === 'function') showToast('Membresía comprada con éxito', 'success');
        bootstrap.Modal.getInstance(document.getElementById('modalCheckout')).hide();
        setTimeout(() => window.location.href = "membresias", 1000);
      } else {
        if(typeof showToast === 'function') showToast('Error al procesar pago', 'error');
      }
    } catch (err) {
      if(typeof showToast === 'function') showToast('Error de conexión', 'error');
    }
    btn.disabled = false;
    btn.textContent = 'Pagar S/. ' + Number(precioSeleccionado).toFixed(2);
  }, 1500); // 1.5s delay simulation
};


async function cargarPlanesParaPagos() {
  try {
    const res = await fetch('/api/catalogo');
    if (!res.ok) return;
    const planes = await res.json();
    const contenedor = document.getElementById('contenedor-planes-pago');
    if (!contenedor) return;
    
    const planesActivos = planes.filter(p => p.estado !== 'Inactivo');
    
    contenedor.innerHTML = planesActivos.map((p, index) => `
      <div class="col-md-4 mb-3">
        <input type="radio" name="plan" class="btn-check btn-pay-method" id="plan${p.id}" value="${p.id}" data-price="${p.precio}" data-name="${p.nombre}" ${index === 0 ? 'checked' : ''} onchange="actualizarMontoSimulado()">
        <label class="btn btn-outline-secondary w-100 p-3 h-100 d-flex flex-column align-items-center justify-content-center" for="plan${p.id}" style="border-radius: 12px; border-width: 2px;">
          <h6 class="fw-bold mb-1">${p.nombre}</h6>
          <h5 class="mb-0" style="color: var(--gf-pink);">S/. ${parseFloat(p.precio).toFixed(2)}</h5>
          <small class="text-muted">${p.duracion_dias} Días</small>
        </label>
      </div>
    `).join('');
    
    // Disparar la suma
    if (typeof actualizarMontoSimulado === 'function') {
      actualizarMontoSimulado();
    }
  } catch (err) { console.error('Error cargando planes en pagos:', err); }
}

document.addEventListener('DOMContentLoaded', () => {
  cargarPlanesParaPagos();
});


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


async function cargarPlanesParaCliente() {
    try {
        const res = await fetch('/api/catalogo');
        const planes = await res.json();
        const activos = planes.filter(p => p.estado === 'Activo');
        const grid = document.getElementById('grid-planes-cliente');
        if (!grid) return;
        
        if (activos.length === 0) {
            grid.innerHTML = '<div class="col-12 text-center text-muted">No hay planes disponibles por el momento.</div>';
            return;
        }

        const colors = ['#5b9bd5', 'var(--gf-pink)', '#ddb700', '#28a745'];
        
        grid.innerHTML = activos.map((p, index) => {
            const color = colors[index % colors.length];
            const textClass = color === '#ddb700' ? 'text-dark' : 'text-white';
            const beneficios = (p.beneficios || '').split('\n').map(b => 
                `<li class="mb-3"><i class="fas fa-check me-2" style="color: ${color};"></i> ${b}</li>`
            ).join('');

            return `<div class="col-md-6 col-xl-3">
            <div class="card h-100 border-0" style="background: #2a2a2a; border-radius: 15px; box-shadow: 0 4px 10px rgba(0,0,0,0.3);">
              <div class="card-header border-0 text-center py-4" style="background: ${color}; border-radius: 15px 15px 0 0;">
                <h4 class="fw-bold mb-0 ${textClass}">${p.nombre}</h4>
              </div>
              <div class="card-body text-center py-4 d-flex flex-column">
                <h2 class="fw-bold display-5 mb-1 text-white">S/. ${parseFloat(p.precio).toFixed(2)}</h2>
                <ul class="list-unstyled text-start mx-auto mt-4 mb-4" style="color: #bbb;">
                  ${beneficios}
                </ul>
                <button class="btn w-100 fw-bold mt-auto ${textClass}" style="background: ${color}; border-radius: 8px;" onclick="abrirCheckout('${p.nombre}', ${p.precio})">COMPRAR AHORA</button>
              </div>
            </div>
          </div>`;
        }).join('');
    } catch(e) {
        console.error(e);
    }
}