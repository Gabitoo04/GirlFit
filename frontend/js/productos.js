// =============================================
// GIRL FIT - Módulo de Productos y Tienda
// =============================================

let carrito = [];
let fotosSeleccionadas = [];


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
    const urlsStr = encodeURIComponent(JSON.stringify([p.imagen, ...(p.imagenes_extra||[])].filter(Boolean)));
    const imgHtml = p.imagen ? `<img src="${p.imagen}" style="width:40px;height:40px;object-fit:cover;border-radius:5px;cursor:pointer;" onclick="verGaleria('${p.nombre}', '${p.categoria}', '${p.precio}', '${p.presentacion}', '${urlsStr}')">` : '<div style="width:40px;height:40px;background:#ddd;border-radius:5px;display:flex;align-items:center;justify-content:center;"><i class="fas fa-box text-muted"></i></div>';
    const precioNormal = `S/. ${Number(p.precio).toFixed(2)}`;
    const precioOferta = p.precio_oferta ? `<br><small class="text-success fw-bold">Oferta: S/. ${Number(p.precio_oferta).toFixed(2)}</small>` : '';
    
    let badgeClass = p.estado === 'Activo' ? 'bg-success' : 'bg-danger';
    return `<tr>
      <td>${imgHtml}</td>
      <td><strong>${p.nombre}</strong></td>
      <td>${p.categoria}</td>
      <td>${p.presentacion}</td>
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

function renderizarTiendaCliente(data) {
  const grid = document.getElementById('tienda-grid');
  if (!grid) return;
  
  // Clientes solo ven Suplementos activos y con stock
  const disponibles = data.filter(p => p.estado === 'Activo' && p.stock > 0 && p.categoria === 'Suplementos');
  
  if (disponibles.length === 0) {
    grid.innerHTML = '<div class="col-12 text-center text-muted py-5"><i class="fas fa-box-open fa-3x mb-3"></i><p>No hay productos disponibles por el momento.</p></div>';
    return;
  }
  
  grid.innerHTML = disponibles.map(p => {
    const imgSrc = p.imagen || 'imagenes/logo.png';
    const precioActivo = p.precio_oferta ? p.precio_oferta : p.precio;
    const tachado = p.precio_oferta ? `<span class="text-muted text-decoration-line-through me-2" style="font-size:0.9em;">S/.${Number(p.precio).toFixed(2)}</span>` : '';
    
    return `
      <div class="col-lg-3 col-md-4 col-sm-6 p-item" data-nombre="${p.nombre.toLowerCase()}">
        <div class="product-card">
          <img src="${imgSrc}" class="product-img" alt="${p.nombre}">
          <div class="p-3 d-flex flex-column flex-grow-1">
            <span class="badge bg-dark mb-2 align-self-start">${p.presentacion}</span>
            <h5 class="fw-bold mb-1">${p.nombre}</h5>
              <p class="text-muted mb-0" style="font-size:0.85em;">Stock: ${p.stock} unid.</p>
            <div class="mt-auto pt-3 d-flex justify-content-between align-items-center">
              <div>
                ${tachado}
                <span class="fs-5 fw-bold" style="color: var(--gf-pink);">S/. ${Number(precioActivo).toFixed(2)}</span>
              </div>
              <button class="btn btn-sm btn-dark rounded-circle" style="width:40px;height:40px;flex-shrink:0;" onclick="agregarAlCarrito(${p.id}, '${p.nombre}', ${precioActivo})" title="Añadir al carrito">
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
  if ((window.userSessionProfile === 'Usuario' || window.userSessionProfile === 'Cliente')) {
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
window.agregarAlCarrito = function(id, nombre, precio) {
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
            <strong>${item.nombre}</strong><br>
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
  new bootstrap.Modal(document.getElementById('modalCarrito')).show();
};

window.quitarDelCarrito = function(index) {
  carrito.splice(index, 1);
  actualizarBadgeCarrito();
  abrirCarrito(); // Re-render
};

window.procesarPagoCarrito = async function() {
  const btn = document.getElementById('btn-pagar-carrito');
  btn.disabled = true;
  btn.textContent = 'Procesando...';
  
  const total = carrito.reduce((acc, el) => acc + (el.precio * el.cantidad), 0);
  const metodo = document.getElementById('carrito_metodo').value;
  const detalle = carrito.map(x => `${x.cantidad}x ${x.nombre}`).join(', ');
  
  try {
    const resAuth = await fetch('/api/session');
    const sessionData = await resAuth.json();
    const user = sessionData.user;
    
    const payloadVenta = {
        usuario_id: user.id,
        carrito: carrito,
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
      if(typeof showToast === 'function') showToast('Error al procesar pago', 'error');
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
    presentacion: document.getElementById('prod_presentacion').value,
    precio: document.getElementById('prod_precio').value,
    precio_oferta: document.getElementById('prod_precio_oferta').value || null,
    stock: document.getElementById('prod_stock').value,
    estado: document.getElementById('prod_estado').value,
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
  document.getElementById('prod_presentacion').value = p.presentacion;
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
  fotosSeleccionadas = [...imagenesArr];
  renderizarMiniaturas();
  document.getElementById('modalProductoLabel').textContent = 'Editar Producto';
  new bootstrap.Modal(document.getElementById('modalProducto')).show();
};


window.renderizarMiniaturas = function() {
    const container = document.getElementById('prod_img_gallery');
    if(fotosSeleccionadas.length === 0) {
        container.style.display = 'none';
        container.innerHTML = '';
        return;
    }
    container.style.display = 'flex';
    container.innerHTML = fotosSeleccionadas.map((foto, i) => `
        <div style="position:relative; display:inline-block;">
            <img src="${foto}" style="height:80px; width:80px; object-fit:cover; border-radius:8px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);">
            <button type="button" class="btn btn-danger btn-sm p-0" style="position:absolute; top:-5px; right:-5px; width:20px; height:20px; border-radius:50%; font-size:10px; line-height:1;" onclick="eliminarMiniatura(${i})">X</button>
        </div>
    `).join('');
};

window.eliminarMiniatura = function(index) {
    fotosSeleccionadas.splice(index, 1);
    renderizarMiniaturas();
};

window.abrirGaleria = function(id) {
    const p = (window._productosData || []).find(x => x.id === id);
    if(!p || !p.imagenes || p.imagenes.length === 0) {
       if(typeof showToast === 'function') showToast('Este producto no tiene fotos', 'info');
       return;
    }
    
    document.getElementById('tituloGaleria').textContent = 'Galería: ' + p.nombre;
    const cont = document.getElementById('galeriaContenido');
    
    cont.innerHTML = p.imagenes.map((img, idx) => `
        <div class="carousel-item ${idx === 0 ? 'active' : ''}">
           <img src="${img}" style="max-width:100%; max-height:400px; border-radius:8px; object-fit:contain;">
        </div>
    `).join('');
    
    new bootstrap.Modal(document.getElementById('modalGaleria')).show();
};


window.abrirHistorialCompras = async function() {
  try {
    const res = await fetch('/api/mis-compras');
    if (res.ok) {
      const compras = await res.json();
      const tbody = document.getElementById('historial-tbody');
      if (compras.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4">Aún no has realizado ninguna compra en la tienda.</td></tr>';
      } else {
        tbody.innerHTML = compras.map(c => `
          <tr>
            <td>${new Date(c.fecha_pago).toLocaleDateString()}</td>
            <td>${c.concepto.replace('Compra Tienda: ', '')}</td>
            <td><span class="badge bg-secondary">${c.metodo_pago}</span></td>
            <td class="fw-bold text-gym">S/. ${parseFloat(c.monto).toFixed(2)}</td>
            <td><small class="text-muted">${c.comprobante}</small></td>
          </tr>
        `).join('');
      }
      new bootstrap.Modal(document.getElementById('modalHistorial')).show();
    } else {
      if (typeof showToast === 'function') showToast('Error al cargar historial', 'error');
    }
  } catch (err) {
    console.error(err);
    if (typeof showToast === 'function') showToast('Error de conexión', 'error');
  }
};

window.verGaleria = function(nombre, categoria, precio, presentacion, urlsEncoded) {
    const urls = JSON.parse(decodeURIComponent(urlsEncoded));
    
    document.getElementById('galeriaNombre').innerText = nombre;
    document.getElementById('galeriaCategoria').innerText = categoria;
    document.getElementById('galeriaPrecio').innerText = 'S/. ' + parseFloat(precio).toFixed(2);
    document.getElementById('galeriaPresentacion').innerText = 'Por: ' + presentacion;
    
    const inner = document.getElementById('galeriaImagenes');
    if (urls.length === 0) {
        inner.innerHTML = '<div class="carousel-item active p-5"><i class="fas fa-box fa-4x text-muted"></i><p>Sin imagen</p></div>';
    } else {
        inner.innerHTML = urls.map((url, i) => `
            <div class="carousel-item ${i === 0 ? 'active' : ''}">
                <img src="${url}" class="d-block w-100" style="height:250px; object-fit:cover;" alt="...">
            </div>
        `).join('');
    }
    
    new bootstrap.Modal(document.getElementById('modalGaleriaProducto')).show();
};
