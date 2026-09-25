document.addEventListener('DOMContentLoaded', () => {
    cargarPlanesInscripcion(); // NUEVO
    const formInscripcion = document.getElementById('formInscripcion');
    if (formInscripcion) {
        formInscripcion.addEventListener('submit', procesarInscripcion);
    }
});

async function procesarInscripcion(e) {
    e.preventDefault();

    const tel = document.getElementById('telefono').value;
    if (tel && !/^\d{9}$/.test(tel)) {
        Swal.fire('Atención', 'El número de teléfono debe tener exactamente 9 dígitos numéricos.', 'warning');
        return;
    }
    const correoInput = document.getElementById('correo').value;
    const correoRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (correoInput && !correoRegex.test(correoInput)) {
        Swal.fire('Atención', 'Por favor, ingresa un correo electrónico válido.', 'warning');
        return;
    }

    const datos = {
        documento: document.getElementById('documento').value,
        nombre: document.getElementById('nombre').value,
        telefono: document.getElementById('telefono').value,
        correo: document.getElementById('correo').value,
        direccion: document.getElementById('direccion').value,
        membresia_tipo: document.getElementById('membresia_tipo').value,
        monto_pago: parseFloat(document.getElementById('monto_pago').value),
        metodo_pago: document.getElementById('metodo_pago').value
    };

    try {
        const response = await fetch('/api/inscripcion', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(datos)
        });

        const res = await response.json();

        if (response.ok) {
            Swal.fire('Registro exitoso', 'Inscripción exitosa. Se ha enviado un correo de bienvenida a la nueva chica Fit.', 'success');
            document.getElementById('formInscripcion').reset();
        } else {
            Swal.fire('Atención', 'Error al procesar inscripción: ' + (res.error || 'Desconocido'), 'error');
        }
    } catch (error) {
        console.error('Error:', error);
        Swal.fire('Atención', 'Hubo un error de red o de servidor al procesar la inscripción.', 'info');
    }
}

// ==========================================
// CONSULTA AUTOMÁTICA DE DNI
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    const docInput = document.getElementById('documento');
    if (docInput) {
        docInput.addEventListener('input', async function() {
            const numero = this.value.trim();
            // Si tiene exactamente 8 dígitos, consultar
            if (numero.length === 8 && /^\d{8}$/.test(numero)) {
                
                // Mostrar un pequeño indicador de carga en el input
                const nombreInput = document.getElementById('nombre');
                if (nombreInput) {
                    nombreInput.placeholder = 'Consultando RENIEC...';
                }

                try {
                    const res = await fetch(`/api/consultas/dni/${numero}`);
                    if (res.ok) {
                        const data = await res.json();
                        // Decolecta devuelve: first_name, first_last_name, second_last_name
                        if (data && data.first_name) {
                            const nombreCompleto = `${data.first_name} ${data.first_last_name || ''} ${data.second_last_name || ''}`.trim();
                            if (nombreInput) {
                                nombreInput.value = nombreCompleto;
                                nombreInput.placeholder = '';
                            }
                            Swal.fire({
                                toast: true,
                                position: 'top-end',
                                icon: 'success',
                                title: 'DNI validado',
                                showConfirmButton: false,
                                timer: 1500
                            });
                        } else {
                            if (nombreInput) nombreInput.placeholder = '';
                            Swal.fire('Atención', 'No se encontraron datos para este DNI', 'info');
                        }
                    } else {
                        if (nombreInput) nombreInput.placeholder = '';
                        Swal.fire('Error', 'No se pudo conectar con la API de RENIEC', 'error');
                    }
                } catch(e) {
                    console.error('Error al consultar DNI:', e);
                    if (nombreInput) nombreInput.placeholder = '';
                }
            }
        });
    }
});


async function cargarPlanesInscripcion() {
    try {
        const res = await fetch('/api/catalogo');
        const planes = await res.json();
        const select = document.getElementById('membresia_tipo');
        if (!select) return;
        
        // Filtrar solo activos
        const activos = planes.filter(p => p.estado === 'Activo');
        
        let opts = '<option value="" disabled selected>Seleccione...</option>';
        activos.forEach(p => {
            opts += `<option value="${p.nombre}" data-precio="${p.precio}">${p.nombre} (S/. ${p.precio})</option>`;
        });
        select.innerHTML = opts;
        
        // Evento para autocompletar el monto
        select.addEventListener('change', function() {
            const selectedOpt = this.options[this.selectedIndex];
            const precio = selectedOpt.getAttribute('data-precio');
            const montoInput = document.getElementById('monto_pago');
            if (precio && montoInput) {
                montoInput.value = parseFloat(precio).toFixed(2);
            }
        });
    } catch(e) {
        console.error("Error cargando planes", e);
    }
}