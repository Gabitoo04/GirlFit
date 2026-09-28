// ==========================================
// MÓDULO DE ASISTENCIAS
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
    cargarClientes();
    cargarAsistenciasHoy();
});

// 1. Cargar Clientes para el select
async function cargarClientes() {
    const select = document.getElementById('asistencia_cliente');
    if (!select) return;

    try {
        const response = await fetch('/api/clientes');
        if (response.ok) {
            const clientes = await response.json();
            if (clientes.length === 0) {
                select.innerHTML = '<option value="" disabled selected>No hay clientes disponibles</option>';
                return;
            }
            select.innerHTML = '<option value="" disabled selected>Seleccione un cliente...</option>' + 
                clientes.filter(c => c.estado === 'Activo').map(c => `<option value="${c.id}">${c.nombre} ${c.correo ? `(${c.correo})` : ''}</option>`).join('');
        } else {
            select.innerHTML = '<option value="" disabled selected>Error al cargar clientes</option>';
        }
    } catch (e) {
        console.error('Error cargando clientes:', e);
        select.innerHTML = '<option value="" disabled selected>Error de conexión</option>';
    }
}

// 2. Marcar Asistencia Manual
async function marcarAsistencia(e) {
    if (e) e.preventDefault();
    
    const clienteId = document.getElementById('asistencia_cliente').value;
    
    if (!clienteId) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Atención', 'Por favor selecciona un cliente.', 'warning');
        } else {
            Swal.fire('Atención', 'Por favor selecciona un cliente.', 'info');
        }
        return;
    }

    const datos = {
        cliente_id: clienteId,
        metodo: 'Manual'
    };

    try {
        const response = await fetch('/api/asistencias/registrar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos)
        });

        const resultado = await response.json();

        if (response.ok) {
            if (typeof Swal !== 'undefined') {
                Swal.fire('Éxito', 'Asistencia registrada correctamente', 'success');
            } else {
                Swal.fire('Atención', 'Asistencia registrada correctamente', 'info');
            }
            // Resetear el select
            document.getElementById('asistencia_cliente').value = '';
            // Recargar la tabla de asistencias
            cargarAsistenciasHoy();
        } else {
            const errorMsg = resultado.error || resultado.message || 'Error al registrar asistencia';
            if (typeof Swal !== 'undefined') {
                Swal.fire('Denegado', errorMsg, 'error');
            } else {
                Swal.fire('Atención', 'Denegado: ' + errorMsg, 'info');
            }
        }
    } catch (error) {
        console.error('Error al registrar asistencia:', error);
        if (typeof Swal !== 'undefined') {
            Swal.fire('Error', 'Hubo un error de conexión al registrar la asistencia.', 'error');
        } else {
            Swal.fire('Atención', 'Hubo un error de conexión al registrar la asistencia.', 'info');
        }
    }
}

// 3. Cargar Asistencias de Hoy
async function cargarAsistenciasHoy() {
    const tbody = document.getElementById('tabla-asistencias');
    if (!tbody) return;

    try {
        const response = await fetch('/api/asistencias/hoy');
        if (!response.ok) throw new Error('Error al cargar asistencias');
        
        const asistencias = await response.json();
          if (!Array.isArray(asistencias)) {
              throw new Error(asistencias.error || 'Respuesta no es un array');
          }

        if (asistencias.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">No hay asistencias registradas hoy</td></tr>';
            return;
        }

        tbody.innerHTML = asistencias.map(a => {
            // Check for success statuses (can be 'Permitido', 'Exitoso', 'Activo', etc.)
            const badgeClase = (a.estado && ['Permitido', 'Exitoso', 'Activo', 'Aceptado'].includes(a.estado)) ? 'bg-success' : 'bg-danger';
            
            // Format date string to local locale
            let fechaFormateada = a.fecha_hora;
            try {
                if (a.fecha_hora) {
                    const dateObj = new Date(a.fecha_hora);
                    if (!isNaN(dateObj)) {
                        fechaFormateada = dateObj.toLocaleString('es-ES');
                    }
                }
            } catch(e) {}

            return `
                <tr class="align-middle">
                    <td>${a.id || '-'}</td>
                    <td>${a.Cliente ? a.Cliente.nombre : (a.nombre || a.cliente || a.nombre_cliente || '-')}</td>
                    <td>${a.metodo_ingreso || a.metodo || 'Facial / Automático'}</td>
                    <td><span class="badge ${badgeClase}">${a.estado || '-'}</span></td>
                    <td>${fechaFormateada || '-'}</td>
                    <td>${a.notas || a.observaciones || ''}</td>
                </tr>
            `;
        }).join('');

    } catch (error) {
        console.error(error);
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-danger">Error: ' + error.message + '</td></tr>';
    }
}

// ==========================================
// ASISTENCIA BIOMÉTRICA (WEBAUTHN)
// ==========================================
// Utility: Convert base64url to ArrayBuffer
function base64urlToUint8Array(base64url) {
    const padding = '='.repeat((4 - base64url.length % 4) % 4);
    const base64 = (base64url + padding).replace(/\-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

// Utility: Convert ArrayBuffer to base64url
function uint8ArrayToBase64url(uint8Array) {
    let str = '';
    for (let i = 0; i < uint8Array.byteLength; i++) {
        str += String.fromCharCode(uint8Array[i]);
    }
    const base64 = window.btoa(str);
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

window.marcarAsistenciaBiometrica = async function() {
    if (!window.PublicKeyCredential) {
        Swal.fire('Atención', 'Tu navegador no soporta biometría', 'error');
        return;
    }

    try {
        Swal.fire({
            title: 'Coloca tu huella',
            text: 'Esperando al lector biométrico...',
            icon: 'info',
            showConfirmButton: false,
            allowOutsideClick: false
        });

        // Pide las opciones al backend (sin especificar usuario para Discoverable Credential)
        const resOpciones = await fetch('/api/webauthn/clientes/login-options', { method: 'POST' });
        if (!resOpciones.ok) throw new Error('Error al obtener opciones');
        const options = await resOpciones.json();

        // Convertir strings a Uint8Array
        options.challenge = base64urlToUint8Array(options.challenge);

        // Llamar al hardware (esto abre el prompt de huella nativo)
        const credential = await navigator.credentials.get({ publicKey: options });

        // Enviar respuesta al backend para verificar
        const resVerify = await fetch('/api/webauthn/clientes/login-verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: credential.id,
                rawId: uint8ArrayToBase64url(new Uint8Array(credential.rawId)),
                type: credential.type,
                response: {
                    authenticatorData: uint8ArrayToBase64url(new Uint8Array(credential.response.authenticatorData)),
                    clientDataJSON: uint8ArrayToBase64url(new Uint8Array(credential.response.clientDataJSON)),
                    signature: uint8ArrayToBase64url(new Uint8Array(credential.response.signature)),
                    userHandle: credential.response.userHandle ? uint8ArrayToBase64url(new Uint8Array(credential.response.userHandle)) : null
                }
            })
        });

        const verification = await resVerify.json();
        
        if (verification.success && verification.cliente_id) {
            // Ya verificó quién es. Ahora registrar la asistencia
            const datos = { cliente_id: verification.cliente_id, metodo: 'Biométrico' };
            const regRes = await fetch('/api/asistencias/registrar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(datos)
            });
            const regData = await regRes.json();
            
            if (regRes.ok) {
                Swal.fire('¡Éxito!', 'Asistencia biométrica registrada para ' + (verification.nombre || 'el cliente'), 'success');
                cargarAsistenciasHoy();
            } else {
                Swal.fire('Atención', 'Verificado, pero denegado: ' + regData.error, 'warning');
            }
        } else {
            Swal.fire('Error', verification.error || 'Huella no reconocida', 'error');
        }
    } catch (e) {
        console.error(e);
        Swal.fire('Cancelado', 'Registro biométrico cancelado', 'info');
    }
};

window.simularEscaneoHuella = function() {
    const btn = document.getElementById('btn-huella');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin fa-4x mb-3 d-block"></i><h3 class="fw-bold m-0">LEYENDO...</h3>';
    
    // Simular que el lector encuentra un DNI (en una app real WebAuthn devuelve el ID del usuario)
    setTimeout(() => {
        // Restaurar botón
        btn.innerHTML = '<i class="fas fa-fingerprint fa-4x mb-3 d-block"></i><h3 class="fw-bold m-0">ESCANEAR HUELLA</h3>';
        
        // Simular éxito visual (Verde)
        Swal.fire({
            icon: 'success',
            title: '¡INGRESO EXITOSO!',
            text: 'Huella reconocida correctamente.',
            confirmButtonColor: '#28a745',
            timer: 3000
        });
        
        // Recargar la tabla
        cargarAsistencias();
    }, 1500);
}
