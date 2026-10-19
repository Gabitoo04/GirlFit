// =============================================
// GIRL FIT - Términos, Privacidad y Libro de Reclamaciones (páginas legales de la web)
// =============================================
// Los textos vienen del sistema (/api/publico/legal): los mismos que van en los PDF de cada inscripción.
(function () {
  const esc = function (t) { return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  const $ = function (id) { return document.getElementById(id); };
  const pedir = function () { return fetch('/api/publico/legal').then(function (r) { if (!r.ok) throw new Error(); return r.json(); }); };
  const legal = pedir();

  // ---------- Términos y Privacidad ----------
  const contenido = $('legalContenido');
  const pintarLegal = function (promesa) {
    if (!contenido) return;
    promesa.then(function (d) {
      const secciones = d[contenido.dataset.legal] || [];
      const e = d.empresa;
      contenido.innerHTML =
        `<p class="legal-version">Versión ${esc(d.version)} · actualizada el ${esc(d.actualizado)}</p>` +
        secciones.map(function (s) {
          return `<section class="legal-seccion"><h2>${esc(s.titulo)}</h2>${s.texto.map(function (p) { return `<p>${esc(p)}</p>`; }).join('')}</section>`;
        }).join('') +
        `<p class="legal-pie">${esc(e.razon_social)} · RUC ${esc(e.ruc)} · ${esc(e.direccion)} · ${esc(e.correo)}</p>`;
    }).catch(function () { contenido.innerHTML = '<p class="text-center text-muted">No se pudo cargar el documento. Intenta de nuevo en unos minutos.</p>'; });
  };
  pintarLegal(legal);
  // Tiempo real (script.js): cambiaron los datos del negocio en Configuración
  document.addEventListener('gf:actualizado', function (e) {
    if (((e.detail && e.detail.areas) || []).indexOf('legal') < 0) return;
    const nuevo = pedir();
    pintarLegal(nuevo);
    if ($('reclamoEmpresa')) nuevo.then(function (d) { const x = d.empresa; $('reclamoEmpresa').textContent = `${x.razon_social} · RUC ${x.ruc} · ${x.direccion}`; }).catch(function () {});
  });

  // ---------- Libro de Reclamaciones ----------
  const form = $('formReclamo');
  if (!form) return;
  legal.then(function (d) {
    const e = d.empresa;
    $('reclamoEmpresa').textContent = `${e.razon_social} · RUC ${e.ruc} · ${e.direccion}`;
  }).catch(function () {});

  $('r_menor').addEventListener('change', function () {
    $('r_bloque_apoderado').classList.toggle('d-none', !this.checked);
    $('r_apoderado').required = this.checked;
  });
  $('r_doc_tipo').addEventListener('change', function () {
    const dni = this.value === 'DNI';
    const campo = $('r_documento');
    campo.inputMode = dni ? 'numeric' : 'text';
    campo.maxLength = dni ? 8 : 12;
    campo.dataset.solo = dni ? 'digitos' : 'documento';
    campo.value = (dni ? campo.value.replace(/\D/g, '') : campo.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase()).slice(0, campo.maxLength);
  });

  const error = function (texto) {
    $('r_error').textContent = texto;
    $('r_error').classList.toggle('d-none', !texto);
  };

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    error('');
    const tipo = form.querySelector('input[name="r_tipo"]:checked');
    if (!form.checkValidity() || !tipo) {
      form.classList.add('was-validated');
      return error(!tipo ? 'Elige si es un reclamo o una queja.' : 'Completa los campos marcados.');
    }
    const boton = $('r_enviar');
    boton.disabled = true;
    boton.textContent = 'Enviando...';
    fetch('/api/publico/reclamaciones', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: tipo.value, nombre: `${$('r_nombres').value.trim()} ${$('r_apellidos').value.trim()}`.trim(), documento_tipo: $('r_doc_tipo').value, documento: $('r_documento').value,
        domicilio: $('r_domicilio').value, telefono: $('r_telefono').value, correo: $('r_correo').value,
        menor: $('r_menor').checked, apoderado: $('r_apoderado').value,
        bien_tipo: $('r_bien').value, monto: $('r_monto').value.trim(), bien_descripcion: $('r_bien_desc').value,
        detalle: $('r_detalle').value, pedido: $('r_pedido').value, acepta: $('r_acepta').checked
      })
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error(res.d.error || 'No se pudo registrar la hoja.');
        $('r_codigo').textContent = res.d.codigo;
        $('r_plazo').textContent = res.d.fecha_limite.split('-').reverse().join('/');
        form.classList.add('d-none');
        $('r_listo').classList.remove('d-none');
        $('r_listo').scrollIntoView({ block: 'center' });
      })
      .catch(function (e) { error(e.message || 'No se pudo registrar la hoja.'); })
      .finally(function () { boton.disabled = false; boton.textContent = 'Enviar hoja'; });
  });
})();
