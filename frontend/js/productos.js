
window._presentacionesActuales = {};

window.agregarPresentacionDOM = function() {
    const nameInput = document.getElementById('new_pres_name');
    const priceInput = document.getElementById('new_pres_price');
    const name = nameInput.value.trim();
    const price = parseFloat(priceInput.value);
    
    if(!name || isNaN(price)) {
        alert("Ingresa un nombre de presentación y un precio válido.");
        return;
    }
    
    window._presentacionesActuales[name] = price;
    nameInput.value = '';
    priceInput.value = '';
    window.renderizarPresentacionesDOM();
};

// Recibe la posición (no el nombre): un nombre con comillas rompería el onclick
window.eliminarPresentacionDOM = function(indice) {
    const name = Object.keys(window._presentacionesActuales)[indice];
    if (name !== undefined) delete window._presentacionesActuales[name];
    window.renderizarPresentacionesDOM();
};

window.renderizarPresentacionesDOM = function() {
    const container = document.getElementById('lista_presentaciones');
    const keys = Object.keys(window._presentacionesActuales);
    
    if(keys.length === 0) {
        container.innerHTML = '<span class="text-muted small">No hay presentaciones agregadas</span>';
        return;
    }
    
    container.innerHTML = keys.map((k, i) => `
        <div class="d-flex justify-content-between bg-white border p-2 rounded align-items-center shadow-sm">
            <span class="fw-bold text-dark">${escaparHTML(k)}</span>
            <div>
                <span class="text-gym fw-bold me-3">S/ ${window._presentacionesActuales[k].toFixed(2)}</span>
                <button type="button" class="btn btn-sm btn-outline-danger border-0" onclick="eliminarPresentacionDOM(${i})"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `).join('');
};

// =============================================
// GIRL FIT - Módulo de Productos y Tienda
// =============================================

let carrito = [];
let fotosSeleccionadas = [];

function escapeHtml(unsafe) {
    return (unsafe || '').toString()
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
}



document.addEventListener('DOMContentLoaded', () => {
  // Esperar a que la sesión esté cargada antes de cargar productos
  setTimeout(() => {
    cargarProductos();
  }, 300);
  const form = document.getElementById('formProducto');
  if (form) form.addEventListener('submit', guardarProducto);
  
  // Procesar subida de imagen a Base64
  document.getElementById('prod_imagen_file')?.addEventListener('change', async function(e) {
    const files = Array.from(e.target.files);
    if(files.length === 0) return;
    
    for(let file of files) {
        if (!file.type.startsWith('image/')) continue;
        
        const b64Comprimido = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let width = img.width;
                    let height = img.height;
                    const maxSize = 800; // Calidad HD Optimizada

                    if (width > height) {
                        if (width > maxSize) {
                            height = Math.round((height * maxSize) / width);
                            width = maxSize;
                        }
                    } else {
                        if (height > maxSize) {
                            width = Math.round((width * maxSize) / height);
                            height = maxSize;
                        }
                    }
                    
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    
                    // Comprimir como JPEG al 80% de calidad
                    resolve(canvas.toDataURL('image/jpeg', 0.8));
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        });
        
        fotosSeleccionadas.push(b64Comprimido);
    }
    
    // Limpiar el input para permitir subir la misma u otras
    e.target.value = '';
    renderizarMiniaturas();
  });
});

async function cargarProductos() {
  try {
    const res = await fetch('/api/productos');
    let data = await res.json();
      data = data.filter(p => p.estado !== 'Eliminado');
    
    // Si hay error de sesión, intentar de nuevo en medio segundo
    if (data.error === 'No autorizado') {
      setTimeout(cargarProductos, 500);
      return;
    }
    
    // Asegurar que sea array
    const productosArray = Array.isArray(data) ? data : [];
    window._productosData = productosArray;
    
    // Validar si es cliente o admin
    const esCliente = (window.userSessionProfile === 'Usuario' || window.userSessionProfile === 'Cliente');
    
    if (esCliente) {
      document.getElementById('admin-view').style.display = 'none';
      document.getElementById('btn-nuevo-prod').style.display = 'none';
      document.getElementById('cliente-view').style.display = 'block';
      document.getElementById('titulo-modulo').textContent = 'Tienda de Suplementos';
      renderizarTiendaCliente(productosArray);
    } else {
      renderizarTablaAdmin(productosArray);
    }
  } catch (err) { 
    console.error('Error atrapado en cargarProductos:', err); 
    const tbody = document.getElementById('tabla-productos');
    if(tbody) tbody.innerHTML = '<tr><td colspan="8" class="text-danger text-center">Error al cargar: ' + err.message + '</td></tr>';
  }
}

function renderizarTablaAdmin(data) {
  const tbody = document.getElementById('tabla-productos');
  if (!tbody) return;
  if (!data || data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center">No hay productos registrados</td></tr>';
    return;
  }
  tbody.innerHTML = data.map(p => {
    const urlsStr = encodeURIComponent(JSON.stringify(p.imagenes || (p.imagen ? [p.imagen] : [])));
      const cleanNombre = escapeHtml(p.nombre).replace(/'/g, "\'");
      const imgHtml = p.imagen ? `<div style="width:55px;height:55px;background:#fff;border:1px solid #ddd;border-radius:5px;padding:3px;cursor:pointer;box-sizing:border-box;" onclick="verGaleria(${p.id})">
    <img src="${p.imagen}" style="width:100%;height:100%;object-fit:contain;display:block;">
</div>` : `<div style="width:55px;height:55px;background:#f8f9fa;border:1px solid #ddd;border-radius:5px;display:flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box;" onclick="verGaleria(${p.id})"><i class="fas fa-box text-muted"></i></div>`;
    const precioNormal = `S/. ${Number(p.precio).toFixed(2)}`;
    const precioOferta = p.precio_oferta ? `<br><small class="text-success fw-bold">Oferta: S/. ${Number(p.precio_oferta).toFixed(2)}</small>` : '';
    
    let badgeClass = p.estado === 'Activo' ? 'bg-success' : 'bg-danger';
    return `<tr>
      <td>${imgHtml}</td>
      <td><strong>${escaparHTML(p.nombre)}</strong></td>
      <td>${escaparHTML(p.categoria)}</td>
      <td>${escaparHTML(p.presentacion)}</td>
      <td>${precioNormal}${precioOferta}</td>
      <td>${p.stock}</td>
      <td><span class="badge ${badgeClass}">${p.estado}</span></td>
      <td class="admin-action-col">
        <button class="btn btn-sm btn-outline-primary" onclick="editarProducto(${p.id})"><i class="fas fa-edit"></i></button>
        <button class="btn btn-sm btn-outline-danger" onclick="eliminarProducto(${p.id})"><i class="fas fa-trash"></i></button>
      </td>
    </tr>`;
  }).join('');
}

// Punto de venta para el staff: alterna entre Inventario (tabla) y Tienda (tarjetas + carrito).
// Antes la tienda solo existía para el perfil "Cliente" (ya no se usa), así que no había forma de vender.
let modoVenta = false;
window.alternarModoVenta = function() {
  modoVenta = !modoVenta;
  document.getElementById('admin-view').style.display = modoVenta ? 'none' : '';
  document.getElementById('cliente-view').style.display = modoVenta ? 'block' : 'none';
  const btnNuevo = document.getElementById('btn-nuevo-prod');
  if (btnNuevo) btnNuevo.style.display = modoVenta ? 'none' : '';
  // El historial flotante es de la antigua vista de clientas; el staff usa "Historial Ventas"
  const btnHistorial = document.querySelector('#cliente-view .cart-btn[onclick="abrirHistorialCompras()"]');
  if (btnHistorial) btnHistorial.style.display = 'none';
  document.getElementById('titulo-modulo').textContent = modoVenta ? 'Venta de Productos' : 'Inventario de Productos';
  document.getElementById('btn-modo-venta').innerHTML = modoVenta
    ? '<i class="fas fa-boxes me-2"></i> Ver Inventario'
    : '<i class="fas fa-cash-register me-2"></i> Modo Venta';
  if (modoVenta) renderizarTiendaCliente(window._productosData || [], true);
};

function renderizarTiendaCliente(data, todasLasCategorias = false) {
  const grid = document.getElementById('tienda-grid');
  if (!grid) return;

  // Activos y con stock (en el punto de venta del staff, todas las categorías)
  const disponibles = data.filter(p => p.estado === 'Activo' && p.stock > 0 && (todasLasCategorias || p.categoria === 'Suplementos'));
  
  if (disponibles.length === 0) {
    grid.innerHTML = '<div class="col-12 text-center text-muted py-5"><i class="fas fa-box-open fa-3x mb-3"></i><p>No hay productos disponibles por el momento.</p></div>';
    return;
  }
  
  grid.innerHTML = disponibles.map(p => {
    const imgSrc = p.imagen || 'imagenes/logo.png';
    const precioActivo = p.precio_oferta ? p.precio_oferta : p.precio;
    const tachado = p.precio_oferta ? `<span class="text-muted text-decoration-line-through me-2" style="font-size:0.9em;">S/.${Number(p.precio).toFixed(2)}</span>` : '';
    
    return `
      <div class="col-lg-3 col-md-4 col-sm-6 p-item" data-nombre="${escaparHTML(p.nombre.toLowerCase())}">
        <div class="product-card">
          <img src="${imgSrc}" class="product-img" alt="${escaparHTML(p.nombre)}" style="width:100%; height:200px; object-fit:contain; background-color:#fff; padding:10px; border-bottom:1px solid #eee;">
          <div class="p-3 d-flex flex-column flex-grow-1">
            <span class="badge bg-dark mb-2 align-self-start">${escaparHTML(p.presentacion)}</span>
            <h5 class="fw-bold mb-1">${escaparHTML(p.nombre)}</h5>
              <p class="text-muted mb-0" style="font-size:0.85em;">Stock: ${p.stock} unid.</p>
            <div class="mt-auto pt-3 d-flex justify-content-between align-items-center">
              <div>
                ${tachado}
                <span class="fs-5 fw-bold" style="color: var(--gf-pink);">S/. ${Number(precioActivo).toFixed(2)}</span>
              </div>
              <button class="btn btn-sm btn-dark rounded-circle" style="width:40px;height:40px;flex-shrink:0;" onclick="agregarAlCarrito(${p.id}, ${Number(precioActivo)})" title="Añadir al carrito">
                <i class="fas fa-plus"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

window.filtrarProductos = function() {
  const query = document.getElementById('buscador-productos')?.value.toLowerCase() || '';
  if (modoVenta || (window.userSessionProfile === 'Usuario' || window.userSessionProfile === 'Cliente')) {
    // Filtrar Grid
    document.querySelectorAll('.p-item').forEach(item => {
      item.style.display = item.getAttribute('data-nombre').includes(query) ? '' : 'none';
    });
  } else {
    // Filtrar Tabla Admin
    if(typeof filtrarTabla === 'function') filtrarTabla('buscador-productos', 'tabla-productos');
  }
};

// =============================================
// LÓGICA DE CARRITO (CLIENTES)
// =============================================
// Recibe solo id y precio: el nombre se toma de los datos cargados (pasarlo en onclick permitía inyectar código)
window.agregarAlCarrito = function(id, precio) {
  const producto = (window._productosData || []).find(x => x.id === id);
  const nombre = producto ? producto.nombre : 'Producto';
  const existe = carrito.find(x => x.id === id);
  if (existe) existe.cantidad++;
  else carrito.push({ id, nombre, precio, cantidad: 1 });
  
  actualizarBadgeCarrito();
  if(typeof showToast === 'function') showToast(nombre + ' agregado al carrito', 'success');
};

function actualizarBadgeCarrito() {
  const count = carrito.reduce((acc, el) => acc + el.cantidad, 0);
  const badge = document.getElementById('cart-count');
  if(badge) badge.textContent = count;
}

window.abrirCarrito = function() {
  const cont = document.getElementById('carrito-items');
  const totalEl = document.getElementById('carrito-total');
  
  if (carrito.length === 0) {
    cont.innerHTML = '<p class="text-center text-muted my-4">El carrito está vacío</p>';
    totalEl.textContent = 'S/. 0.00';
    document.getElementById('btn-pagar-carrito').disabled = true;
  } else {
    document.getElementById('btn-pagar-carrito').disabled = false;
    let total = 0;
    cont.innerHTML = carrito.map((item, index) => {
      const sub = item.precio * item.cantidad;
      total += sub;
      return `
        <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
          <div>
            <strong>${escaparHTML(item.nombre)}</strong><br>
            <small class="text-muted">${item.cantidad} x S/. ${item.precio.toFixed(2)}</small>
          </div>
          <div class="d-flex align-items-center gap-3">
            <span>S/. ${sub.toFixed(2)}</span>
            <button class="btn btn-sm btn-outline-danger" onclick="quitarDelCarrito(${index})"><i class="fas fa-times"></i></button>
          </div>
        </div>
      `;
    }).join('');
    totalEl.textContent = 'S/. ' + total.toFixed(2);
  }
  cargarClientesCarrito();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCarrito')).show();
};

async function cargarClientesCarrito() {
  const select = document.getElementById('carrito_cliente');
  if (!select || select.dataset.cargado === 'true') return;
  try {
    const res = await fetch('/api/clientes');
    if (!res.ok) throw new Error('Error cargando clientes');
    const clientes = await res.json();
    select.innerHTML = '<option value="">Seleccione un cliente...</option>';
    window._clientesCarrito = clientes.filter(c => c.estado === 'Activo');
    window._clientesCarrito.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.documento || 'S/D'} - ${c.nombre}`;
      select.appendChild(opt);
    });
    select.dataset.cargado = 'true';
  } catch (e) {
    console.error(e);
    select.innerHTML = '<option value="">Error cargando clientes</option>';
  }
}

window.quitarDelCarrito = function(index) {
  carrito.splice(index, 1);
  actualizarBadgeCarrito();
  abrirCarrito(); // Re-render
};

window.procesarPagoCarrito = async function() {
  const btn = document.getElementById('btn-pagar-carrito');
  btn.disabled = true;
  btn.textContent = 'Procesando...';
  
  const metodo = document.getElementById('carrito_metodo').value;
  const clienteId = document.getElementById('carrito_cliente').value;

  if (!clienteId) {
    if(typeof showToast === 'function') showToast('Selecciona el cliente de la venta', 'warning');
    btn.disabled = false;
    btn.textContent = 'Comprar Ahora';
    return;
  }

  if (metodo === 'EnLinea') {
    // Cobro por la pasarela: el servidor recalcula el total con los precios de la BD
    const modal = bootstrap.Modal.getInstance(document.getElementById('modalCarrito'));
    const cliente = (window._clientesCarrito || []).find(c => String(c.id) === String(clienteId));
    const total = carrito.reduce((s, x) => s + Number(x.precio) * x.cantidad, 0);
    modal.hide();
    const r = await PagoOnline.pagar({
      url: '/api/ventas/online',
      cuerpo: { cliente_id: clienteId, carrito: carrito.map(x => ({ id: x.id, cantidad: x.cantidad })) },
      monto: total, concepto: `Compra tienda · ${cliente ? cliente.nombre : ''}`, email: cliente && cliente.correo
    });
    btn.disabled = false;
    btn.textContent = 'Comprar Ahora';
    if (!r) { modal.show(); return; }
    if (!r.ok) {
      if (!r.mostrado) await Swal.fire('Error', r.datos.error || 'No se pudo completar la compra', 'error');
      modal.show();
      return;
    }
    carrito = [];
    actualizarBadgeCarrito();
    await Swal.fire({ icon: 'success', title: '¡Compra realizada!', html: `Pago en línea aprobado: <b>S/ ${Number(r.datos.total).toFixed(2)}</b><br><small class="text-muted">Ref. ${escaparHTML(r.datos.referencia || '')}</small>` });
    window.location.reload();
    return;
  }

  try {
    const payloadVenta = {
        cliente_id: clienteId,
        carrito: carrito.map(x => ({ id: x.id, cantidad: x.cantidad })),
        metodo_pago: metodo
      };

      const resPago = await fetch('/api/ventas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadVenta)
    });

    if (resPago.ok) {
      carrito = [];
      actualizarBadgeCarrito();
      bootstrap.Modal.getInstance(document.getElementById('modalCarrito')).hide();
      if(typeof showToast === 'function') showToast('¡Compra realizada con éxito!', 'success');
      setTimeout(() => window.location.reload(), 1500);
    } else {
      const err = await resPago.json().catch(() => ({}));
      if(typeof showToast === 'function') showToast(err.error || 'Error al procesar pago', 'error');
    }
  } catch (err) {
    console.error(err);
    if(typeof showToast === 'function') showToast('Error de conexión', 'error');
  }
  btn.disabled = false;
  btn.textContent = 'Comprar Ahora';
};

// =============================================
// LÓGICA DE CRUD (ADMIN)
// =============================================
async function guardarProducto(e) {
  e.preventDefault();
  const id = document.getElementById('prod_id').value;
  const data = {
    nombre: document.getElementById('prod_nombre').value,
    categoria: document.getElementById('prod_categoria').value,
    descripcion: document.getElementById('prod_descripcion') ? document.getElementById('prod_descripcion').value : null,
      precios_presentacion: window._presentacionesActuales,
      presentacion: Object.keys(window._presentacionesActuales).join(', '),
    precio: document.getElementById('prod_precio').value,
    precio_oferta: document.getElementById('prod_precio_oferta').value || null,
    stock: document.getElementById('prod_stock').value,
    estado: document.getElementById('prod_estado').value,
      imagen: fotosSeleccionadas.length > 0 ? fotosSeleccionadas[0] : null,
      imagenes: fotosSeleccionadas
  };

  try {
    const res = await fetch(id ? `/api/productos/${id}` : '/api/productos', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getOrCreateInstance(document.getElementById('modalProducto')).hide();
      cargarProductos();
      if(typeof showToast === 'function') {
        showToast(id ? 'Producto actualizado' : 'Producto creado', 'success');
      }
    } else {
      let errMsj = 'Error al guardar (Archivo muy grande)';
      try {
        const err = await res.json();
        errMsj = err.error || errMsj;
      } catch(e) {
        // La respuesta fue HTML (probablemente Payload Too Large de Express)
      }
      if(typeof showToast === 'function') showToast(errMsj, 'error');
    }
  } catch (err) { 
    console.error('CRASH DE GUARDADO:', err);
    if(typeof showToast === 'function') showToast('CATCH: ' + err.message, 'error');
  }
}

async function eliminarProducto(id) {
  const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Eliminar este producto?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;
  try {
    const res = await fetch(`/api/productos/${id}`, { method: 'DELETE' });
    if (res.ok) {
      cargarProductos();
      if(typeof showToast === 'function') showToast('Producto eliminado', 'success');
    }
  } catch (err) { 
    if(typeof showToast === 'function') showToast('Error al eliminar', 'error');
  }
}

window.abrirModalCrearProducto = function() {
  document.getElementById('formProducto').reset();
    if(document.getElementById('prod_descripcion')) document.getElementById('prod_descripcion').value = '';
    window._presentacionesActuales = {};
    if (typeof window.renderizarPresentacionesDOM === 'function') {
        window.renderizarPresentacionesDOM();
    }
  document.getElementById('prod_id').value = '';
  
  document.getElementById('prod_imagen_file').value = '';
  fotosSeleccionadas = [];
  renderizarMiniaturas();
  document.getElementById('modalProductoLabel').textContent = 'Nuevo Producto';
  
  // Asegurarnos de usar getOrCreateInstance para evitar nulos
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalProducto')).show();
};

window.editarProducto = function(id) {
  const p = (window._productosData || []).find(x => x.id === id);
  if (!p) return;
  document.getElementById('prod_id').value = p.id;
  document.getElementById('prod_nombre').value = p.nombre;
  document.getElementById('prod_categoria').value = p.categoria;
  if (document.getElementById('prod_descripcion')) {
        document.getElementById('prod_descripcion').value = p.descripcion || '';
    }
    let pres = p.precios_presentacion || {};
    if (typeof pres === 'string') {
        try { pres = JSON.parse(pres); } catch(e) { pres = {}; }
    }
    // Convert string prices to numbers if needed
    for (let k in pres) {
        pres[k] = Number(pres[k]) || 0;
    }
    window._presentacionesActuales = pres;
    if (typeof window.renderizarPresentacionesDOM === 'function') {
        window.renderizarPresentacionesDOM();
    }
  document.getElementById('prod_precio').value = p.precio;
  document.getElementById('prod_precio_oferta').value = p.precio_oferta || '';
  document.getElementById('prod_stock').value = p.stock;
  document.getElementById('prod_estado').value = p.estado;
  
  document.getElementById('prod_imagen_file').value = '';
  // Parsear correctamente: puede llegar como string JSON o como array
  let imagenesArr = p.imagenes || [];
  if (typeof imagenesArr === 'string') {
    try { imagenesArr = JSON.parse(imagenesArr); } catch(e) { imagenesArr = []; }
  }
  if (!Array.isArray(imagenesArr)) imagenesArr = [];
    
    if (imagenesArr.length === 0 && p.imagen) {
        imagenesArr.push(p.imagen);
    }
    // Set evita duplicados exactos si los hubiera
    fotosSeleccionadas = [...new Set(imagenesArr)];
  renderizarMiniaturas();
  document.getElementById('modalProductoLabel').textContent = 'Editar Producto';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalProducto')).show();
};


window.renderizarMiniaturas = function() {
    const container = document.getElementById('prod_img_gallery');
    if (!container) return;
    
    if (fotosSeleccionadas.length === 0) {
        container.style.display = 'none';
        container.innerHTML = '';
        return;
    }
    
    container.style.display = 'flex';
    container.innerHTML = ''; // Limpiar el contenedor
    
    fotosSeleccionadas.forEach((foto, i) => {
        const div = document.createElement('div');
        div.style.position = 'relative';
        div.style.display = 'inline-block';
        
        const img = document.createElement('img');
        img.src = foto;
        
        div.style.height = '80px';
        div.style.width = '80px';
        div.style.backgroundColor = '#fff';
        div.style.border = '1px solid #ddd';
        div.style.borderRadius = '8px';
        div.style.display = 'flex';
        div.style.alignItems = 'center';
        div.style.justifyContent = 'center';
        div.style.padding = '2px';
        div.style.overflow = 'hidden';
        
        img.style.maxWidth = '100%';
        img.style.maxHeight = '100%';
        img.style.objectFit = 'contain';

        img.style.borderRadius = '8px';
        img.style.boxShadow = '0 2px 4px rgba(0,0,0,0.2)';
        
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-danger btn-sm p-0';
        btn.style.cssText = 'position:absolute; top:-5px; right:-5px; width:22px; height:22px; border-radius:50%; font-size:11px; font-weight:bold; line-height:1; z-index:100; cursor:pointer;';
        btn.textContent = 'X';
        
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            fotosSeleccionadas.splice(i, 1);
            renderizarMiniaturas();
        });
        
        div.appendChild(img);
        div.appendChild(btn);
        container.appendChild(div);
    });
};

window.eliminarMiniatura = function(index) {
    // Keep it for backward compatibility if called elsewhere
    fotosSeleccionadas.splice(index, 1);
    renderizarMiniaturas();
};



window.verGaleria = function(id) {
    const p = (window._productosData || []).find(x => x.id === id);
    if (!p) return;
    
    let urls = p.imagenes || [];
    if (typeof urls === 'string') { try { urls = JSON.parse(urls); } catch(e) { urls = []; } }
    if (!Array.isArray(urls)) urls = [];
    if (urls.length === 0 && p.imagen) urls = [p.imagen];
    
    document.getElementById('galeriaNombre').innerText = p.nombre;
    document.getElementById('galeriaCategoria').innerText = p.categoria;
    
    // Configurar Descripcion como bullet points
    const descEl = document.getElementById('galeriaDescripcion');
    descEl.innerHTML = '';
    if (p.descripcion) {
        const lineas = p.descripcion.split('\n').filter(l => l.trim().length > 0);
        descEl.innerHTML = lineas.map(l => `<li>${l}</li>`).join('');
    } else {
        descEl.innerHTML = '<li>Sin descripción</li>';
    }
    
    // Configurar Precios Dinamicos
    let preciosObj = p.precios_presentacion || {};
    if (typeof preciosObj === 'string') {
        try { preciosObj = JSON.parse(preciosObj); } catch(e) { preciosObj = {}; }
    }
    const opcionesContainer = document.getElementById('galeriaOpcionesContainer');
    const opcionesBotones = document.getElementById('galeriaOpcionesBotones');
    const precioBase = parseFloat(p.precio_oferta || p.precio).toFixed(2);
    
    const llavesPrecios = Object.keys(preciosObj);
    
    if (llavesPrecios.length > 0) {
        opcionesContainer.style.display = 'block';
        opcionesBotones.innerHTML = llavesPrecios.map((k, idx) => `
            <input type="radio" class="btn-check" name="galeriaPresOptions" id="gpo_${idx}" value="${k}" autocomplete="off" ${idx === 0 ? 'checked' : ''} onchange="document.getElementById('galeriaPrecio').innerText = 'S/ ' + parseFloat(${preciosObj[k]}).toFixed(2)">
            <label class="btn btn-outline-primary rounded-pill px-4" for="gpo_${idx}">${k}</label>
        `).join('');
        // Marcar el primer precio
        document.getElementById('galeriaPrecio').innerText = 'S/ ' + parseFloat(preciosObj[llavesPrecios[0]]).toFixed(2);
    } else {
        opcionesContainer.style.display = 'none';
        document.getElementById('galeriaPrecio').innerText = 'S/ ' + precioBase;
    }
    
    const inner = document.getElementById('galeriaImagenes');
    
    // Resetear las clases de contenedor para quitar el scroll de la columna anterior
    inner.className = "";
    inner.style.maxHeight = "none";
    inner.style.overflowY = "visible";
    
    if (urls.length === 0) {
        inner.innerHTML = '<div class="p-5 text-center w-100" style="border:1px solid #ddd; border-radius:8px;"><i class="fas fa-box fa-4x text-muted"></i><p class="mt-2">Sin imagen</p></div>';
    } else {
        window._urlsModalActuales = urls; // Guardar temporalmente para los botones
        
        let thumbsHtml = '';
        if (urls.length > 1) {
            thumbsHtml = '<div class="d-flex gap-2 mt-3 overflow-auto justify-content-center">';
            urls.forEach((url, i) => {
                thumbsHtml += `
                    <div onclick="document.getElementById('imgPrincipalModal').src=window._urlsModalActuales[${i}]" 
                         style="width:70px; height:70px; border:2px solid #ddd; border-radius:6px; overflow:hidden; cursor:pointer; background:#fff; flex-shrink:0; transition: 0.2s;"
                         onmouseover="this.style.borderColor='var(--gf-pink)'" onmouseout="this.style.borderColor='#ddd'">
                        <img src="${url}" style="width:100%; height:100%; object-fit:contain; padding:2px;">
                    </div>
                `;
            });
            thumbsHtml += '</div>';
        }

        inner.innerHTML = `
            <div style="width:100%; border:1px solid #ddd; border-radius:8px; overflow:hidden; background:#fff; text-align:center;">
                <img id="imgPrincipalModal" src="${urls[0]}" style="width:100%; height:auto; max-height:350px; object-fit:contain; padding:10px;" alt="Principal">
            </div>
            ${thumbsHtml}
        `;
    }
    
    const modalEl = document.getElementById('modalGaleriaProducto');
    if(modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
};
