/* repartidores.js -> "Trabaja con nosotros": postular como repartidor del delivery (con foto).
   El servidor revisa los nombres con RENIEC, que no se repita y que con moto o auto tenga placa, licencia y SOAT. */
(function () {
  const form = document.getElementById('formRepartidor');
  if (!form) return;
  const $ = (id) => document.getElementById(id);
  const val = (id) => ($(id).value || '').trim();
  const MOTOR = ['Moto', 'Auto'];
  let foto = null; // data URL ya reducida

  // Distritos: los mismos a los que llega el delivery (panel: Delivery -> Configuración)
  const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  fetch('/api/publico/delivery').then(r => r.json()).then(d => {
    const lista = Array.isArray(d.distritos) ? d.distritos : [];
    $('p_distritos').innerHTML = lista.map((x, i) => `<div class="form-check rp-distrito"><input class="form-check-input" type="checkbox" id="p_d${i}" value="${esc(x)}"><label class="form-check-label" for="p_d${i}">${esc(x)}</label></div>`).join('')
      || '<span class="small text-muted">Por ahora no estamos recibiendo repartidores.</span>';
    // Condiciones que escribe el gimnasio (Delivery -> Configuración): un renglón por párrafo
    $('p_condiciones').innerHTML = String(d.condiciones_repartidor || '').split('\n').filter(x => x.trim()).map(x => `<p>${esc(x)}</p>`).join('');
  }).catch(() => { $('p_distritos').innerHTML = '<span class="small text-danger">No se pudieron cargar los distritos. Recarga la página.</span>'; });

  $('p_vehiculo').addEventListener('change', () => {
    const conMotor = MOTOR.includes($('p_vehiculo').value);
    document.querySelectorAll('.p-motor').forEach(el => el.classList.toggle('d-none', !conMotor));
    $('p_placa').placeholder = $('p_vehiculo').value === 'Auto' ? 'Ej.: ABC-123' : 'Ej.: 1234-AB';
  });

  // Placa y licencia en mayúsculas mientras se escriben, solo con letras, números (y el guion de la placa)
  $('p_placa').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); });
  $('p_licencia').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

  // Las mismas reglas que el servidor (backend/src/utils/validar.js: placa y licencia)
  function placaValida(placa, vehiculo) {
    const p = placa.toUpperCase().replace(/[\s-]/g, '');
    if (/^[A-Z]{2}\d{4}$/.test(p)) return true; // antigua: AB-1234
    if (vehiculo === 'Moto') return /^\d{4}[A-Z0-9]{2}$/.test(p) && /[A-Z]/.test(p.slice(4));
    return /^[A-Z][A-Z0-9]{2}\d{3}$/.test(p);
  }

  // La foto se achica en el celular antes de enviarla (menos datos móviles)
  $('p_foto').addEventListener('change', () => {
    const archivo = $('p_foto').files[0];
    foto = null;
    if (!archivo) return $('p_vista').classList.add('d-none');
    if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) { Swal.fire('Foto', 'Elige una imagen JPG, PNG o WEBP.', 'warning'); $('p_foto').value = ''; return; }
    const img = new Image();
    img.onload = () => {
      const lado = 640, escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      foto = c.toDataURL('image/jpeg', 0.85);
      $('p_vista').src = foto; $('p_vista').classList.remove('d-none');
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => Swal.fire('Foto', 'No pudimos leer esa imagen. Prueba con otra.', 'warning');
    img.src = URL.createObjectURL(archivo);
  });

  function revisar(d) {
    if (d.nombres.length < 2 || d.apellidos.length < 2) return 'Escribe tus nombres y apellidos como figuran en tu DNI.';
    if (!/^\d{8}$/.test(d.dni)) return 'El DNI debe tener 8 dígitos.';
    if (!/^9\d{8}$/.test(d.celular)) return 'El celular debe tener 9 dígitos y empezar con 9.';
    if (!d.vehiculo) return 'Elige en qué repartes.';
    if (MOTOR.includes(d.vehiculo)) {
      if (!d.placa) return 'Escribe la placa del vehículo.';
      if (!placaValida(d.placa, d.vehiculo)) {
        return d.vehiculo === 'Moto' ? 'La placa de una moto tiene 4 números y 2 letras o números (por ejemplo, 1234-AB).'
          : 'La placa de un auto tiene 3 letras o números y 3 números (por ejemplo, ABC-123).';
      }
      if (!d.licencia) return 'Escribe el número de tu licencia de conducir.';
      if (!/^[A-Z]\d{8}$/.test(d.licencia.toUpperCase())) return 'El número de licencia es una letra seguida de tu DNI (por ejemplo, Q12345678).';
      if (d.licencia.slice(1) !== d.dni) return 'El número de licencia debe llevar tu DNI después de la letra.';
      if (!d.soat_vigente) return 'Para repartir en moto o auto necesitas el SOAT vigente.';
    }
    if (!d.distritos.length) return 'Marca al menos un distrito donde puedes repartir.';
    if (!d.foto) return 'Sube una foto tuya.';
    if (!$('p_condiciones_ok').checked) return 'Lee y acepta las condiciones para repartidores.';
    if (!$('p_acepto').checked) return 'Acepta el uso de tus datos para revisar tu postulación.';
    return '';
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = {
      nombres: val('p_nombres'), apellidos: val('p_apellidos'), dni: val('p_dni'), celular: val('p_celular'),
      vehiculo: $('p_vehiculo').value, placa: val('p_placa'), licencia: val('p_licencia'), soat_vigente: $('p_soat').checked,
      distritos: [...document.querySelectorAll('#p_distritos input:checked')].map(x => x.value), foto,
      acepta_condiciones: $('p_condiciones_ok').checked
    };
    const error = revisar(d);
    if (error) return Swal.fire('Revisa tus datos', error, 'warning');
    const boton = $('p_enviar');
    boton.disabled = true;
    try {
      const r = await fetch('/api/publico/repartidores/postular', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
      const datos = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(datos.error || 'No se pudo enviar tu postulación.');
      await Swal.fire('¡Gracias!', datos.mensaje || 'Recibimos tu postulación.', 'success');
      form.reset(); foto = null; $('p_vista').classList.add('d-none');
      document.querySelectorAll('.p-motor').forEach(el => el.classList.add('d-none'));
    } catch (err) {
      Swal.fire('No se pudo enviar', err.message, 'error');
    } finally { boton.disabled = false; }
  });
})();
