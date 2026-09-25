// ==========================================
// MÓDULO DE CLIENTES (CRUD)
// ==========================================

window._clientesData = [];

document.addEventListener('DOMContentLoaded', () => {
    cargarClientes();

    // Configurar el formulario del modal
    const formCliente = document.getElementById('formCliente');
    if (formCliente) {
        formCliente.addEventListener('submit', guardarCliente);
    }
});

// 1. Cargar Clientes desde la API
async function cargarClientes() {
    const tbody = document.getElementById('tabla-clientes');
    if (!tbody) return;

    try {
        const response = await fetch('/api/clientes');
        if (!response.ok) throw new Error('Error al cargar clientes');
        
        const data = await response.json();
        window._clientesData = data;

        if (window._clientesData.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">No hay clientes registrados</td></tr>';
            return;
        }

        tbody.innerHTML = window._clientesData.map(c => `
            <tr class="align-middle">
                <td>${c.id}</td>
                <td>${c.documento}</td>
                <td>${c.nombre}</td>
                <td>${c.telefono}</td>
                <td>${c.correo}</td>
                <td>
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editarCliente(${c.id})" title="Editar">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="eliminarCliente(${c.id})" title="Eliminar">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `).join('');

    } catch (error) {
        console.error(error);
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-danger">Error cargando los datos</td></tr>';
    }
}

// 2. Abrir Modal para Crear Cliente
function abrirModalCrearCliente() {
    document.getElementById('formCliente').reset();
    document.getElementById('cliente_id').value = '';
    document.getElementById('modalClienteLabel').innerText = 'Nuevo Cliente';
    
    const modal = new bootstrap.Modal(document.getElementById('modalCliente'));
    modal.show();
}

// 3. Abrir Modal para Editar Cliente
function editarCliente(id) {
    const cliente = window._clientesData.find(c => c.id === id);
    if (!cliente) return;

    document.getElementById('formCliente').reset();
    document.getElementById('cliente_id').value = cliente.id;
    document.getElementById('documento').value = cliente.documento;
    document.getElementById('nombre').value = cliente.nombre;
    document.getElementById('telefono').value = cliente.telefono;
    document.getElementById('correo').value = cliente.correo;
    document.getElementById('direccion').value = cliente.direccion;
    
    document.getElementById('modalClienteLabel').innerText = 'Editar Cliente';
    
    const modal = new bootstrap.Modal(document.getElementById('modalCliente'));
    modal.show();
}

// 4. Guardar (Crear o Actualizar)
async function guardarCliente(e) {
    e.preventDefault();
    
    const id = document.getElementById('cliente_id').value;
    const tel = document.getElementById('telefono').value;
    if (tel && !/^\d{9}$/.test(tel)) {
        Swal.fire('Atención', 'El número de teléfono debe tener exactamente 9 dígitos numéricos.', 'warning');
        return;
    }
    const datos = {
        documento: document.getElementById('documento').value,
        nombre: document.getElementById('nombre').value,
        telefono: document.getElementById('telefono').value,
        correo: document.getElementById('correo').value,
        direccion: document.getElementById('direccion').value
    };

    const url = id ? `/api/clientes/${id}` : '/api/clientes';
    const method = id ? 'PUT' : 'POST';

    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos)
        });

        const resultado = await response.json();

        if (response.ok) {
            const modalEl = document.getElementById('modalCliente');
            const modalInstance = bootstrap.Modal.getInstance(modalEl);
            modalInstance.hide();
            
            cargarClientes();
        } else {
            Swal.fire('Atención', 'Error: ' + resultado.error, 'info');
        }
    } catch (error) {
        console.error(error);
        Swal.fire('Atención', 'Hubo un error al guardar el cliente.', 'info');
    }
}

// 5. Eliminar Cliente
async function eliminarCliente(id) {
    const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Estás seguro de que deseas eliminar este cliente de forma permanente?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;

    try {
        const response = await fetch(`/api/clientes/${id}`, {
            method: 'DELETE'
        });

        const resultado = await response.json();

        if (response.ok) {
            cargarClientes();
        } else {
            Swal.fire('Atención', 'Error: ' + resultado.error, 'info');
        }
    } catch (error) {
        console.error(error);
        Swal.fire('Atención', 'Hubo un error al eliminar el cliente.', 'info');
    }
}

// 6. Filtrar Tabla
function filtrarTabla() {
    const input = document.getElementById('searchCliente');
    if(!input) return;
    
    const filtro = input.value.toLowerCase();
    const filas = document.querySelectorAll('#tabla-clientes tr');
    
    filas.forEach(fila => {
        const textoFila = fila.innerText.toLowerCase();
        if (textoFila.includes(filtro)) {
            fila.style.display = '';
        } else {
            fila.style.display = 'none';
        }
    });
}

// ==========================================
// VINCULAR HUELLA (CLIENTE)
// ==========================================
window.vincularHuellaCliente = async function(clienteId) {
    if (!window.PublicKeyCredential) {
        Swal.fire('Atención', 'Tu navegador no soporta WebAuthn/Biometría', 'error');
        return;
    }

    try {
        const resOpciones = await fetch('/api/webauthn/clientes/register-options', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cliente_id: clienteId })
        });
        
        if (!resOpciones.ok) throw new Error('Error al obtener opciones de registro');
        const options = await resOpciones.json();

        // Helpers (from asistencias.js)
        function b64ToBuf(base64url) {
            const padding = '='.repeat((4 - base64url.length % 4) % 4);
            const base64 = (base64url + padding).replace(/\-/g, '+').replace(/_/g, '/');
            const rawData = window.atob(base64);
            const outputArray = new Uint8Array(rawData.length);
            for (let i = 0; i < rawData.length; ++i) {
                outputArray[i] = rawData.charCodeAt(i);
            }
            return outputArray;
        }

        function bufToB64(uint8Array) {
            let str = '';
            for (let i = 0; i < uint8Array.byteLength; i++) {
                str += String.fromCharCode(uint8Array[i]);
            }
            const base64 = window.btoa(str);
            return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
        }

        options.challenge = b64ToBuf(options.challenge);
        options.user.id = b64ToBuf(options.user.id);

        Swal.fire({
            title: 'Lector Activo',
            text: 'Pídele al cliente que coloque su huella en el lector...',
            icon: 'info',
            showConfirmButton: false,
            allowOutsideClick: false
        });

        const credential = await navigator.credentials.create({ publicKey: options });

        const resVerify = await fetch('/api/webauthn/clientes/register-verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cliente_id: clienteId,
                body: {
                    id: credential.id,
                    rawId: bufToB64(new Uint8Array(credential.rawId)),
                    type: credential.type,
                    response: {
                        attestationObject: bufToB64(new Uint8Array(credential.response.attestationObject)),
                        clientDataJSON: bufToB64(new Uint8Array(credential.response.clientDataJSON))
                    }
                }
            })
        });

        const verification = await resVerify.json();
        
        if (verification.success) {
            Swal.fire('¡Éxito!', 'Huella vinculada correctamente al cliente.', 'success');
        } else {
            Swal.fire('Atención', 'Error de verificación: ' + verification.error, 'error');
        }
    } catch (e) {
        console.error(e);
        Swal.fire('Cancelado', 'Registro biométrico cancelado.', 'info');
    }
};
