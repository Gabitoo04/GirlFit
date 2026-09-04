document.addEventListener('DOMContentLoaded', () => {
  cargarProductos();
  const form = document.getElementById('formProducto');
  if (form) form.addEventListener('submit', guardarProducto);
});

async function cargarProductos() {
  try {
    const res = await fetch('/api/productos');
    const data = await res.json();
    const tbody = document.getElementById('tabla-productos');
    if (!tbody) return;
    
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center">No hay productos</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.map(item => `
      <tr>
        <td>${item.id}</td>
        <td><strong>${item.nombre}</strong><br><small class="text-muted">${item.presentacion || ''}</small></td>
        <td>${item.categoria}</td>
        <td>$${Number(item.precio).toFixed(2)}</td>
        <td><span class="badge bg-${item.stock > 10 ? 'success' : (item.stock > 0 ? 'warning' : 'danger')}">${item.stock}</span></td>
        <td><span class="badge bg-${item.estado === 'Activo' ? 'primary' : 'secondary'}">${item.estado}</span></td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="editarProducto(${item.id})"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="eliminarProducto(${item.id})"><i class="fas fa-trash"></i></button>
        </td>
      </tr>
    `).join('');
    
    // Guardar datos para editar
    window._productosData = data;
  } catch (err) { console.error(err); }
}

async function guardarProducto(e) {
  e.preventDefault();
  const id = document.getElementById('producto_id').value;
  const data = {
    nombre: document.getElementById('nombreProd').value,
    presentacion: document.getElementById('presentacionProd').value,
    categoria: document.getElementById('categoriaProd').value,
    precio: document.getElementById('precioProd').value,
    stock: document.getElementById('stockProd').value,
    estado: document.getElementById('estadoProd').value
  };

  try {
    const res = await fetch(id ? `/api/productos/${id}` : '/api/productos', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalProducto')).hide();
      cargarProductos();
      showToast('Operación exitosa', 'success');
    } else {
      const err = await res.json();
      alert(err.error || 'Error al guardar');
    }
  } catch (err) { console.error(err); }
}

async function eliminarProducto(id) {
  if (!confirm('¿Seguro que deseas eliminar este producto?')) return;
  try {
    await fetch(`/api/productos/${id}`, { method: 'DELETE' });
    cargarProductos();
  } catch (err) { console.error(err); }
}

window.abrirModalCrearProducto = function() {
  document.getElementById('formProducto').reset();
  document.getElementById('producto_id').value = '';
  new bootstrap.Modal(document.getElementById('modalProducto')).show();
};

window.editarProducto = function(id) {
  const item = (window._productosData || []).find(p => p.id === id);
  if (!item) return;
  document.getElementById('producto_id').value = item.id;
  document.getElementById('nombreProd').value = item.nombre;
  document.getElementById('presentacionProd').value = item.presentacion || '';
  document.getElementById('categoriaProd').value = item.categoria;
  document.getElementById('precioProd').value = item.precio;
  document.getElementById('stockProd').value = item.stock;
  document.getElementById('estadoProd').value = item.estado;
  new bootstrap.Modal(document.getElementById('modalProducto')).show();
};
